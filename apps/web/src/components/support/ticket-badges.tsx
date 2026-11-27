"use client";

import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import type { TicketPriority, TicketStatus } from "@/lib/types";

const PRIORITY_STYLE: Record<TicketPriority, string> = {
  URGENT: "bg-destructive/15 text-destructive",
  HIGH: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  MEDIUM: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  LOW: "bg-muted text-muted-foreground",
};

export const STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING_ON_CUSTOMER: "Waiting on customer",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return (
    <Badge className={PRIORITY_STYLE[priority]}>
      {priority.charAt(0) + priority.slice(1).toLowerCase()}
    </Badge>
  );
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const done = status === "RESOLVED" || status === "CLOSED";
  return (
    <Badge variant={done ? "outline" : "secondary"}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/** "Due in 3 h", "Overdue by 2 h", "Met" / "Missed" once resolved. */
export function SlaLabel({
  slaDueAt,
  slaBreached,
  resolvedAt,
}: {
  slaDueAt: string;
  slaBreached: boolean;
  resolvedAt: string | null;
}) {
  const now = useNow(); // re-renders every minute, so the countdown stays current
  if (resolvedAt) {
    return (
      <span
        className={cn(
          "text-xs",
          slaBreached ? "text-destructive" : "text-success"
        )}
      >
        {slaBreached ? "SLA missed" : "SLA met"}
      </span>
    );
  }
  const minutes = Math.round((new Date(slaDueAt).getTime() - now) / 60_000);
  const span =
    Math.abs(minutes) >= 60
      ? `${Math.round(Math.abs(minutes) / 60)} h`
      : `${Math.abs(minutes)} min`;
  return (
    <span
      title={`Due ${formatDateTime(slaDueAt)}`}
      className={cn(
        "text-xs font-medium",
        minutes < 0
          ? "text-destructive"
          : minutes < 120
            ? "text-amber-600"
            : "text-muted-foreground"
      )}
    >
      {minutes < 0 ? `Overdue by ${span}` : `Due in ${span}`}
    </span>
  );
}
