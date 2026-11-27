import { randomUUID } from "node:crypto";
import path from "node:path";
import type { z } from "zod";
import { AppError, notFound } from "../../errors/AppError.js";
import type {
  Prisma,
  Role,
  TicketStatus,
} from "../../generated/prisma/client.js";
import { writeAudit } from "../../lib/audit.js";
import type { EventBus } from "../../lib/events.js";
import { detectAttachmentType } from "../../lib/fileType.js";
import type { AccessTokenClaims } from "../../lib/jwt.js";
import { pageArgs, pageMeta } from "../../lib/pagination.js";
import type { PrismaClient } from "../../lib/prisma.js";
import { createSignedPath, isValidSignature } from "../../lib/signedLink.js";
import { PRIVATE_LINK_SECONDS, type FileStorage } from "../../lib/storage.js";
import { PERMISSIONS } from "../auth/permissions.js";
import { OPEN_STATUSES, isBreached, isOpen, slaDueAt } from "./sla.js";
import type {
  createTicketBody,
  listTicketsQuery,
  messageBody,
  updateTicketBody,
} from "./support.schemas.js";

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
}

/** Roles that work on tickets, and so can be assigned one. */
const AGENT_ROLES = PERMISSIONS["support:write"] as readonly Role[];

/** "../../evil\n.pdf" → "evil.pdf". Only shown to users and used as the download name. */
function cleanFileName(name: string) {
  const base = [...path.basename(name)]
    // Drop invisible control characters (newlines etc.) and quotes/slashes.
    .filter((char) => char.charCodeAt(0) >= 32 && !'"\\/'.includes(char))
    .join("")
    .trim();
  return (base || "file").slice(-120);
}

export function createSupportService({
  prisma,
  storage,
  signingSecret,
  events,
}: {
  prisma: PrismaClient;
  storage: FileStorage;
  signingSecret: string;
  events: EventBus;
}) {
  /** After a commit: this ticket (and maybe someone's notifications) changed. */
  function announce(ticketId: string) {
    events.publish({ type: "ticket.updated", ticketId });
    events.publish({ type: "notifications.changed" });
  }

  async function requireTicket(id: string) {
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) throw notFound("Ticket");
    return ticket;
  }

  async function getTicket(id: string) {
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: {
        customer: true,
        order: { select: { id: true, orderNumber: true, status: true } },
        assignee: { select: { id: true, name: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          include: {
            author: { select: { name: true } },
            attachments: {
              select: {
                id: true,
                fileName: true,
                mimeType: true,
                sizeBytes: true,
              },
            },
          },
        },
      },
    });
    if (!ticket) throw notFound("Ticket");
    const { messages, ...rest } = ticket;
    return {
      ...rest,
      // Computed live: the SLA job flags breaches every few minutes, this is never late.
      slaBreached: isBreached(ticket),
      messages: messages.map(({ author, ...m }) => ({
        ...m,
        from: m.authorId ? "staff" : "customer",
        authorName: author?.name ?? rest.customer.name,
      })),
    };
  }

  return {
    get: getTicket,

    /** Staff who can be assigned tickets. */
    agents() {
      return prisma.user.findMany({
        where: { role: { in: [...AGENT_ROLES] }, isActive: true },
        select: { id: true, name: true, role: true },
        orderBy: { name: "asc" },
      });
    },

    async list(
      caller: AccessTokenClaims,
      query: z.output<typeof listTicketsQuery>
    ) {
      const now = new Date();
      const conditions: Prisma.TicketWhereInput[] = [];
      if (query.status) conditions.push({ status: query.status });
      if (query.state === "open")
        conditions.push({ status: { in: OPEN_STATUSES } });
      if (query.priority) conditions.push({ priority: query.priority });
      if (query.customerId) conditions.push({ customerId: query.customerId });
      if (query.assignee === "me")
        conditions.push({ assigneeId: caller.userId });
      else if (query.assignee === "unassigned")
        conditions.push({ assigneeId: null });
      else if (query.assignee) conditions.push({ assigneeId: query.assignee });

      // Breached = flagged by the job, OR open and already past the deadline (not flagged yet).
      const overdue: Prisma.TicketWhereInput = {
        OR: [
          { slaBreached: true },
          { status: { in: OPEN_STATUSES }, slaDueAt: { lt: now } },
        ],
      };
      if (query.breached === true) conditions.push(overdue);
      if (query.breached === false) conditions.push({ NOT: overdue });

      if (query.search) {
        const number = Number(query.search.replace(/^#/, ""));
        conditions.push({
          OR: [
            ...(Number.isInteger(number) && number > 0 ? [{ number }] : []),
            { subject: { contains: query.search, mode: "insensitive" } },
            {
              customer: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              customer: {
                email: { contains: query.search, mode: "insensitive" },
              },
            },
          ],
        });
      }
      const where: Prisma.TicketWhereInput = { AND: conditions };

      const [tickets, total] = await Promise.all([
        prisma.ticket.findMany({
          where,
          // Open tickets with the nearest deadline first: what to work on next.
          orderBy: [
            { resolvedAt: { sort: "desc", nulls: "first" } },
            { slaDueAt: "asc" },
          ],
          ...pageArgs(query.page, query.pageSize),
          include: {
            customer: { select: { id: true, name: true } },
            assignee: { select: { id: true, name: true } },
            _count: { select: { messages: true } },
          },
        }),
        prisma.ticket.count({ where }),
      ]);
      return {
        data: tickets.map(({ _count, ...t }) => ({
          ...t,
          slaBreached: isBreached(t, now),
          messageCount: _count.messages,
        })),
        meta: pageMeta(query.page, query.pageSize, total),
      };
    },

    async create(
      caller: AccessTokenClaims,
      body: z.output<typeof createTicketBody>
    ) {
      const customer = await prisma.customer.findUnique({
        where: { id: body.customerId },
      });
      if (!customer) throw notFound("Customer");
      if (body.orderId) {
        const order = await prisma.order.findUnique({
          where: { id: body.orderId },
        });
        if (!order || order.customerId !== body.customerId) {
          throw new AppError(
            400,
            "ORDER_NOT_FOR_CUSTOMER",
            "That order doesn't belong to this customer"
          );
        }
      }
      const openedAt = new Date();
      const ticket = await prisma.$transaction(async (tx) => {
        const created = await tx.ticket.create({
          data: {
            customerId: body.customerId,
            orderId: body.orderId,
            subject: body.subject,
            priority: body.priority,
            slaDueAt: slaDueAt(body.priority, openedAt),
            createdAt: openedAt,
            // The first message is the customer's own words.
            messages: {
              create: {
                authorId: null,
                body: body.message,
                createdAt: openedAt,
              },
            },
          },
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "ticket.created",
          entityType: "ticket",
          entityId: created.id,
          summary: `Opened ticket #${created.number}: ${created.subject}`,
        });
        return created;
      });
      announce(ticket.id);
      return getTicket(ticket.id);
    },

    /** Change status, priority or assignee. The SLA follows: a new priority moves the deadline. */
    async update(
      caller: AccessTokenClaims,
      id: string,
      body: z.output<typeof updateTicketBody>
    ) {
      const before = await requireTicket(id);

      if (body.assigneeId) {
        const agent = await prisma.user.findUnique({
          where: { id: body.assigneeId },
        });
        if (!agent || !agent.isActive || !AGENT_ROLES.includes(agent.role)) {
          throw new AppError(
            400,
            "NOT_AN_AGENT",
            "Tickets can only be assigned to active support staff"
          );
        }
      }

      const status: TicketStatus = body.status ?? before.status;
      const priority = body.priority ?? before.priority;
      const dueAt = slaDueAt(priority, before.createdAt);
      // Resolving stamps the time; reopening clears it.
      const resolvedAt = isOpen(status)
        ? null
        : (before.resolvedAt ?? new Date());

      const changes: string[] = [];
      if (body.status && body.status !== before.status)
        changes.push(`status ${before.status} → ${body.status}`);
      if (body.priority && body.priority !== before.priority)
        changes.push(`priority ${before.priority} → ${body.priority}`);
      if (
        body.assigneeId !== undefined &&
        body.assigneeId !== before.assigneeId
      ) {
        changes.push(body.assigneeId ? "assigned" : "unassigned");
      }

      await prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.update({
          where: { id },
          data: {
            status,
            priority,
            slaDueAt: dueAt,
            resolvedAt,
            slaBreached: isBreached({ status, slaDueAt: dueAt, resolvedAt }),
            assigneeId: body.assigneeId,
          },
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "ticket.updated",
          entityType: "ticket",
          entityId: id,
          summary: `Ticket #${ticket.number}: ${changes.join(", ") || "no changes"}`,
          before: {
            status: before.status,
            priority: before.priority,
            assigneeId: before.assigneeId,
          },
          after: {
            status: ticket.status,
            priority: ticket.priority,
            assigneeId: ticket.assigneeId,
          },
        });
        // Tell the new assignee (unless they assigned it to themselves).
        if (
          body.assigneeId &&
          body.assigneeId !== before.assigneeId &&
          body.assigneeId !== caller.userId
        ) {
          await tx.notification.create({
            data: {
              userId: body.assigneeId,
              type: "TICKET_ASSIGNED",
              title: `Ticket #${ticket.number} was assigned to you`,
              body: ticket.subject,
              link: `/support/${ticket.id}`,
            },
          });
        }
      });
      announce(id);
      return getTicket(id);
    },

    /**
     * Adds a reply, an internal note, or a customer message, with up to 3 attachments.
     * Every file's real type is checked BEFORE anything is saved, so one bad file rejects the
     * whole message instead of leaving half of it behind.
     */
    async addMessage(
      caller: AccessTokenClaims,
      ticketId: string,
      body: z.output<typeof messageBody>,
      files: UploadedFile[]
    ) {
      const ticket = await requireTicket(ticketId);

      const prepared = files.map((file) => {
        const kind = detectAttachmentType(file.buffer);
        if (!kind) {
          throw new AppError(
            400,
            "UNSUPPORTED_FILE_TYPE",
            `${cleanFileName(file.originalname)}: only images (JPEG, PNG, WebP), PDF and plain text are allowed`
          );
        }
        return {
          buffer: file.buffer,
          kind,
          fileName: cleanFileName(file.originalname),
          storageKey: `attachments/${ticketId}/${randomUUID()}.${kind.extension}`,
        };
      });

      for (const file of prepared)
        await storage.savePrivate(
          file.storageKey,
          file.buffer,
          file.kind.mimeType
        );

      const fromStaff = !body.fromCustomer;
      try {
        await prisma.$transaction(async (tx) => {
          await tx.ticketMessage.create({
            data: {
              ticketId,
              authorId: fromStaff ? caller.userId : null,
              body: body.body,
              isInternal: body.isInternal,
              attachments: {
                create: prepared.map((f) => ({
                  storageKey: f.storageKey,
                  fileName: f.fileName,
                  mimeType: f.kind.mimeType,
                  sizeBytes: f.buffer.length,
                })),
              },
            },
          });

          const updates: Prisma.TicketUpdateInput = {};
          // The first reply the customer can see starts the "first response" clock.
          if (fromStaff && !body.isInternal && !ticket.firstResponseAt)
            updates.firstResponseAt = new Date();
          if (fromStaff && !body.isInternal && ticket.status === "OPEN")
            updates.status = "IN_PROGRESS";
          // The customer answered: back on our side.
          if (body.fromCustomer && ticket.status === "WAITING_ON_CUSTOMER")
            updates.status = "OPEN";
          await tx.ticket.update({ where: { id: ticketId }, data: updates });

          await writeAudit(tx, {
            actorId: caller.userId,
            action: body.isInternal
              ? "ticket.note_added"
              : "ticket.reply_added",
            entityType: "ticket",
            entityId: ticketId,
            summary: `${body.isInternal ? "Internal note" : body.fromCustomer ? "Customer message" : "Reply"} on ticket #${ticket.number}${prepared.length ? ` with ${prepared.length} file(s)` : ""}`,
          });
        });
      } catch (error) {
        // The message wasn't saved, so its files mustn't linger in storage either.
        await Promise.all(
          prepared.map((f) =>
            storage.deletePrivate(f.storageKey).catch(() => undefined)
          )
        );
        throw error;
      }
      announce(ticketId);
      return getTicket(ticketId);
    },

    /** A download link valid for a few minutes. Permission is checked before this is called. */
    async attachmentLink(attachmentId: string) {
      const attachment = await prisma.attachment.findUnique({
        where: { id: attachmentId },
      });
      if (!attachment) throw notFound("Attachment");
      const url =
        (await storage.privateDownloadUrl(
          attachment.storageKey,
          attachment.fileName
        )) ??
        createSignedPath(
          `/api/v1/support/attachments/${attachment.id}/file`,
          attachment.id,
          signingSecret,
          PRIVATE_LINK_SECONDS
        );
      return { url, expiresInSeconds: PRIVATE_LINK_SECONDS };
    },

    /** Local storage only: serves the file behind a signed link (no login header needed). */
    async signedFile(attachmentId: string, expires: number, signature: string) {
      if (!isValidSignature(attachmentId, expires, signature, signingSecret)) {
        throw new AppError(
          403,
          "LINK_EXPIRED",
          "This download link is invalid or has expired"
        );
      }
      const attachment = await prisma.attachment.findUnique({
        where: { id: attachmentId },
      });
      if (!attachment) throw notFound("Attachment");
      return {
        attachment,
        buffer: await storage.readPrivate(attachment.storageKey),
      };
    },
  };
}

export type SupportService = ReturnType<typeof createSupportService>;
