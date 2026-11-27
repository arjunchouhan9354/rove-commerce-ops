import type { PrismaClient } from "../../lib/prisma.js";
import type { EventBus } from "../../lib/events.js";
import { notifyRoles } from "../../lib/notifications.js";
import type { JobHandlers } from "../../jobs/queue.js";
import { OPEN_STATUSES } from "./sla.js";

/**
 * Every few minutes: flag open tickets that just went past their deadline, and tell the
 * assignee and the managers. Each ticket is flagged (and announced) exactly once.
 */
export function createSupportJobs({
  prisma,
  events,
}: {
  prisma: PrismaClient;
  events: EventBus;
}): Pick<JobHandlers, "sla-check"> {
  return {
    async "sla-check"() {
      const overdue = await prisma.ticket.findMany({
        where: {
          status: { in: OPEN_STATUSES },
          slaBreached: false,
          slaDueAt: { lt: new Date() },
        },
        select: { id: true, number: true, subject: true, assigneeId: true },
        take: 200,
      });

      for (const ticket of overdue) {
        // Conditional update: if two workers run this at once, only one flips the flag,
        // so only one sends the notifications.
        const flagged = await prisma.ticket.updateMany({
          where: { id: ticket.id, slaBreached: false },
          data: { slaBreached: true },
        });
        if (flagged.count === 0) continue;

        const message = {
          type: "SLA_BREACH" as const,
          title: `SLA breached: ticket #${ticket.number}`,
          body: ticket.subject,
          link: `/support/${ticket.id}`,
        };
        await notifyRoles(prisma, ["MANAGER"], message);
        if (ticket.assigneeId) {
          await prisma.notification.create({
            data: { userId: ticket.assigneeId, ...message },
          });
        }
        events.publish({ type: "ticket.updated", ticketId: ticket.id });
        events.publish({ type: "notifications.changed" });
      }
    },
  };
}
