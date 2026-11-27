"use client";

import { useLiveStatus } from "@/lib/live-events";
import { cn } from "@/lib/utils";

const LOOK = {
  live: {
    label: "Live",
    dot: "bg-success",
    title: "Changes appear as they happen",
  },
  connecting: {
    label: "Connecting",
    dot: "bg-amber-500",
    title: "Connecting to live updates",
  },
  offline: {
    label: "Offline",
    dot: "bg-destructive",
    title: "Live updates paused, reconnecting…",
  },
};

/** A small dot in the header showing whether live updates are flowing. */
export function LiveIndicator() {
  const look = LOOK[useLiveStatus()];
  return (
    <span
      className="flex items-center gap-1.5 text-xs text-muted-foreground"
      title={look.title}
      role="status"
    >
      <span className={cn("size-2 rounded-full", look.dot)} />
      {look.label}
    </span>
  );
}
