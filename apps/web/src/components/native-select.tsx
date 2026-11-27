import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A styled browser <select>. Used for filters and simple choices: it's accessible,
 * works with the keyboard and on phones, and needs no extra JavaScript.
 */
export function NativeSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30",
        className
      )}
      {...props}
    />
  );
}
