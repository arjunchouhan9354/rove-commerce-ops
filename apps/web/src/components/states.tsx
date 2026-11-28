import { AlertTriangleIcon, InboxIcon, RotateCwIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The two "nothing to show" states every page needs, so they look the same everywhere.
 */

/** Loading failed. Shows the API's message and a retry button. */
export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: Error | null;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center",
        className
      )}
    >
      <AlertTriangleIcon className="size-6 text-destructive" aria-hidden />
      <div>
        <p className="font-medium">Couldn&apos;t load this</p>
        <p className="text-sm text-muted-foreground">
          {error?.message ?? "Something went wrong."}
        </p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCwIcon /> Try again
        </Button>
      )}
    </div>
  );
}

/** Loaded fine, but there's nothing here yet. */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center",
        className
      )}
    >
      <InboxIcon className="size-6 text-muted-foreground" aria-hidden />
      <div>
        <p className="font-medium">{title}</p>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
