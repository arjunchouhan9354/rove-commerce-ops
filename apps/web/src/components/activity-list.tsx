import Link from "next/link";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { ActivityEntry } from "@/lib/types";

/** A simple timeline: who did what, and when. `linkFor` turns an entry into a link (optional). */
export function ActivityList<T extends ActivityEntry>({
  entries,
  linkFor,
}: {
  entries: T[];
  linkFor?: (entry: T) => string | undefined;
}) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  }
  return (
    <ol className="relative grid gap-4 border-l pl-4">
      {entries.map((entry) => {
        const href = linkFor?.(entry);
        return (
          <li key={entry.id} className="relative">
            <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-muted-foreground" />
            <p className="text-sm">
              {href ? (
                <Link href={href} className="hover:underline">
                  {entry.summary}
                </Link>
              ) : (
                entry.summary
              )}
            </p>
            <p
              className="text-xs text-muted-foreground"
              title={formatDateTime(entry.createdAt)}
            >
              {entry.actorName} · {formatRelative(entry.createdAt)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
