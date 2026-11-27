import type { OrderStatus, Role } from "../../generated/prisma/client.js";
import { can, type Permission } from "../auth/permissions.js";

/**
 * THE ORDER WORKFLOW, in one table.
 *
 *   PENDING ──► CONFIRMED ──► PACKED ──► SHIPPED ──► DELIVERED
 *      │            │            │
 *      └────────────┴────────────┴──► CANCELLED
 *
 * Once shipped, an order can't be cancelled here (that would be a return, out of scope).
 */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

/** Who may move an order INTO each status: managers decide, the warehouse fulfils. */
export const PERMISSION_FOR: Record<
  Exclude<OrderStatus, "PENDING">,
  Permission
> = {
  CONFIRMED: "orders:manage",
  CANCELLED: "orders:manage",
  PACKED: "orders:fulfil",
  SHIPPED: "orders:fulfil",
  DELIVERED: "orders:fulfil",
};

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return NEXT_STATUSES[from].includes(to);
}

/** The status changes this role may make from `status` right now (the UI shows these as buttons). */
export function nextActionsFor(status: OrderStatus, role: Role): OrderStatus[] {
  return NEXT_STATUSES[status].filter(
    (to) =>
      to !== "PENDING" &&
      can(role, PERMISSION_FOR[to as Exclude<OrderStatus, "PENDING">])
  );
}

/** Stock still "promised" (reserved) while the order is in one of these statuses. */
export const HOLDS_RESERVATION: OrderStatus[] = ["CONFIRMED", "PACKED"];
