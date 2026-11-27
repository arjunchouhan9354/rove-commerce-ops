import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { OrderStatus } from "@/lib/types";

const STYLES: Record<OrderStatus, string> = {
  PENDING: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  CONFIRMED: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  PACKED: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-400",
  SHIPPED: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
  DELIVERED: "bg-success/15 text-success",
  CANCELLED: "bg-muted text-muted-foreground line-through",
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  PACKED: "Packed",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge className={cn(STYLES[status])}>{STATUS_LABELS[status]}</Badge>;
}
