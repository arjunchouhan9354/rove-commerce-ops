import { formatDateTime, formatRelative } from "@/lib/format";
import type { ActivityEntry } from "@/lib/types";

/** A simple timeline: who did what, and when. */
export function ActivityList({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  }
  return (
    <ol className="relative grid gap-4 border-l pl-4">
      {entries.map((entry) => (
        <li key={entry.id} className="relative">
          <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-muted-foreground" />
          <p className="text-sm">{entry.summary}</p>
          <p
            className="text-xs text-muted-foreground"
            title={formatDateTime(entry.createdAt)}
          >
            {entry.actorName} · {formatRelative(entry.createdAt)}
          </p>
        </li>
      ))}
    </ol>
  );
}
