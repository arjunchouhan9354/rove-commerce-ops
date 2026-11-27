import type {
  TicketPriority,
  TicketStatus,
} from "../../generated/prisma/client.js";

/** How long the team has to resolve a ticket, by priority. */
export const SLA_HOURS: Record<TicketPriority, number> = {
  URGENT: 4,
  HIGH: 8,
  MEDIUM: 24,
  LOW: 72,
};

const HOUR_MS = 60 * 60 * 1000;

/** The deadline, counted from when the ticket was opened. */
export function slaDueAt(priority: TicketPriority, openedAt: Date): Date {
  return new Date(openedAt.getTime() + SLA_HOURS[priority] * HOUR_MS);
}

/** Statuses where the team still owes the customer something. */
export const OPEN_STATUSES: TicketStatus[] = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_ON_CUSTOMER",
];

export const isOpen = (status: TicketStatus) => OPEN_STATUSES.includes(status);

/** Resolved late, or still open past the deadline. */
export function isBreached(
  ticket: { status: TicketStatus; slaDueAt: Date; resolvedAt: Date | null },
  now = new Date()
) {
  if (ticket.resolvedAt) return ticket.resolvedAt > ticket.slaDueAt;
  return isOpen(ticket.status) && now > ticket.slaDueAt;
}
