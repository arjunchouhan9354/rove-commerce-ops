import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Kpi } from "@/lib/types";

/**
 * A headline number with its change vs the previous period.
 * The change is shown with an arrow AND words, in normal text colour: "up" isn't always good
 * (e.g. cancellations), so we don't paint it green or red.
 */
export function KpiTile({
  label,
  kpi,
  format,
  periodDays,
}: {
  label: string;
  kpi: Kpi;
  format: (value: number) => string;
  periodDays: number;
}) {
  const { change } = kpi;
  const Icon =
    change === null || change === 0
      ? MinusIcon
      : change > 0
        ? ArrowUpRightIcon
        : ArrowDownRightIcon;
  const text =
    change === null
      ? `No orders in the ${periodDays} days before`
      : `${change > 0 ? "Up" : change < 0 ? "Down" : "No change"}${change !== 0 ? ` ${Math.abs(change)}%` : ""} vs previous ${periodDays} days`;

  return (
    <Card className="gap-1 px-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tracking-tight tabular-nums">
        {format(kpi.value)}
      </p>
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        {text}
      </p>
    </Card>
  );
}

/** A "needs attention" count that links to the filtered list behind it. */
export function WorkloadTile({
  label,
  count,
  detail,
  href,
}: {
  label: string;
  count: number;
  detail?: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col gap-0.5 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10 transition-colors hover:bg-muted/60",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      )}
    >
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tabular-nums">{count}</span>
      {detail && (
        <span className="text-xs text-muted-foreground">{detail}</span>
      )}
    </Link>
  );
}
