import { z } from "zod";
import { TicketPriority, TicketStatus } from "../../generated/prisma/enums.js";
import { pageQuery } from "../../lib/pagination.js";

export const listTicketsQuery = z.object({
  ...pageQuery,
  status: z.enum(TicketStatus).optional(),
  /** "open" = everything not resolved or closed */
  state: z.enum(["open", "all"]).default("all"),
  priority: z.enum(TicketPriority).optional(),
  /** "me", "unassigned", or a user id */
  assignee: z
    .union([z.literal("me"), z.literal("unassigned"), z.uuid()])
    .optional(),
  breached: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  customerId: z.uuid().optional(),
  /** Ticket number, subject, customer name or email */
  search: z.string().trim().max(100).optional(),
});

export const createTicketBody = z
  .object({
    customerId: z.uuid(),
    orderId: z.uuid().nullable().default(null),
    subject: z.string().trim().min(3, "must be at least 3 characters").max(200),
    priority: z.enum(TicketPriority).default("MEDIUM"),
    /** What the customer wrote (the first message of the conversation). */
    message: z.string().trim().min(1, "is required").max(5000),
  })
  .strict();

export const updateTicketBody = z
  .object({
    status: z.enum(TicketStatus).optional(),
    priority: z.enum(TicketPriority).optional(),
    assigneeId: z.uuid().nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "Send at least one field to change",
  });

/** Sent as multipart/form-data (it can carry files), so every field arrives as a string. */
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

export const messageBody = z
  .object({
    body: z.string().trim().min(1, "Write a message").max(5000),
    /** A note only staff can see. */
    isInternal: flag,
    /** Staff pasting in something the customer said (e.g. from an email). */
    fromCustomer: flag,
  })
  .strict()
  .refine((b) => !(b.isInternal && b.fromCustomer), {
    message: "A customer message can't be an internal note",
    path: ["isInternal"],
  });

export const idParams = z.object({ id: z.uuid() });

export const fileQuery = z.object({
  expires: z.coerce.number().int(),
  signature: z.string().min(10).max(200),
});
