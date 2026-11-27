"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { STATUS_LABELS } from "@/components/order-status-badge";
import { formatMoney } from "@/lib/money";
import type { DashboardSummary } from "@/lib/types";

/**
 * The dashboard's three charts. Loaded with next/dynamic (see the dashboard page), so the
 * charting library only downloads on this page.
 *
 * One look for all of them: one series colour (--chart-series), thin marks with rounded ends,
 * faint horizontal grid lines, muted axis text, and a tooltip on hover. Each chart shows a
 * single measure, so there's no legend (the card title names it).
 */

const SERIES = "var(--chart-series)";
const AXIS = {
  tick: { fill: "var(--muted-foreground)", fontSize: 12 },
  tickLine: false,
  axisLine: false,
} as const;

/** $12,345 → "$12.3k" for axis ticks (the tooltip shows the exact amount). */
function compactMoney(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    // "$12.3K", but whole dollars below $1,000 ("$663", not "$662.9").
    maximumFractionDigits: cents >= 100_000 ? 1 : 0,
  }).format(cents / 100);
}

const shortDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** The hover box: title + one or two lines, in text colours (never the series colour). */
function TooltipBox({
  title,
  lines,
}: {
  title: string;
  lines: [label: string, value: string][];
}) {
  return (
    <div className="rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10">
      <p className="mb-1 font-medium">{title}</p>
      {lines.map(([label, value]) => (
        <p key={label} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{label}</span>
          <span className="font-medium tabular-nums">{value}</span>
        </p>
      ))}
    </div>
  );
}

type Day = DashboardSummary["revenueByDay"][number];

export function RevenueChart({ data }: { data: Day[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="day"
          tickFormatter={shortDate}
          minTickGap={24}
          {...AXIS}
        />
        <YAxis
          tickFormatter={compactMoney}
          width={56}
          allowDecimals={false}
          {...AXIS}
        />
        <Tooltip
          // Crosshair: a thin vertical line follows the pointer across the whole plot.
          cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
          content={({ active, payload }) => {
            const day = payload?.[0]?.payload as Day | undefined;
            if (!active || !day) return null;
            return (
              <TooltipBox
                title={shortDate(day.day)}
                lines={[
                  ["Revenue", formatMoney(day.revenueCents)],
                  ["Orders", String(day.orders)],
                ]}
              />
            );
          }}
        />
        <Area
          type="monotone"
          dataKey="revenueCents"
          stroke={SERIES}
          strokeWidth={2}
          fill={SERIES}
          fillOpacity={0.1}
          dot={false}
          // The hovered point gets a ring in the card colour so it stands off the line.
          activeDot={{
            r: 5,
            fill: SERIES,
            stroke: "var(--card)",
            strokeWidth: 2,
          }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

type Channel = DashboardSummary["revenueByChannel"][number];

/** Horizontal bars, largest first (the API sorts them), each labelled with its amount. */
export function ChannelChart({ data }: { data: Channel[] }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 44)}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 0, right: 72, bottom: 0, left: 0 }}
        barCategoryGap={8}
      >
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="channel" width={84} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--muted)" }}
          content={({ active, payload }) => {
            const row = payload?.[0]?.payload as Channel | undefined;
            if (!active || !row) return null;
            return (
              <TooltipBox
                title={row.channel}
                lines={[
                  ["Revenue", formatMoney(row.revenueCents)],
                  ["Orders", String(row.orders)],
                ]}
              />
            );
          }}
        />
        <Bar
          dataKey="revenueCents"
          fill={SERIES}
          radius={[0, 4, 4, 0]}
          maxBarSize={20}
          isAnimationActive={false}
        >
          <LabelList
            dataKey="revenueCents"
            position="right"
            formatter={(value) => compactMoney(Number(value))}
            className="fill-foreground text-xs tabular-nums"
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

type StatusRow = DashboardSummary["ordersByStatus"][number];

/** Columns in workflow order (Pending → Delivered, then Cancelled), not sorted by size. */
export function StatusChart({ data }: { data: StatusRow[] }) {
  const rows = data.map((r) => ({ ...r, label: STATUS_LABELS[r.status] }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" interval={0} {...AXIS} />
        <YAxis width={32} allowDecimals={false} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--muted)" }}
          content={({ active, payload }) => {
            const row = payload?.[0]?.payload as
              (typeof rows)[number] | undefined;
            if (!active || !row) return null;
            return (
              <TooltipBox
                title={row.label}
                lines={[["Orders", String(row.orders)]]}
              />
            );
          }}
        />
        <Bar
          dataKey="orders"
          fill={SERIES}
          radius={[4, 4, 0, 0]}
          maxBarSize={40}
          isAnimationActive={false}
        >
          <LabelList
            dataKey="orders"
            position="top"
            className="fill-foreground text-xs tabular-nums"
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
