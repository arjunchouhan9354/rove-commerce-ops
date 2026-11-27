import { Loader2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SyncStatus } from "@/lib/types";

const LOOK: Record<SyncStatus, { label: string; className: string }> = {
  SYNCED: { label: "Synced", className: "bg-success/15 text-success" },
  PENDING: {
    label: "Waiting",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  SYNCING: {
    label: "Syncing",
    className: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
  FAILED: { label: "Failed", className: "bg-destructive/10 text-destructive" },
};

export function SyncStatusBadge({ status }: { status: SyncStatus }) {
  const look = LOOK[status];
  return (
    <Badge className={look.className}>
      {status === "SYNCING" && <Loader2Icon className="animate-spin" />}
      {look.label}
    </Badge>
  );
}
