"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { KpiTile, WorkloadTile } from "@/components/dashboard/kpi-tile";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { useCurrentUser } from "@/lib/auth";
import { formatRelative } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DashboardSummary } from "@/lib/types";

// The charting library is big: load it only here, in the browser, after the numbers.
const chartPlaceholder = () => <Skeleton className="h-[220px] w-full" />;
const RevenueChart = dynamic(
  () => import("@/components/dashboard/charts").then((m) => m.RevenueChart),
  { ssr: false, loading: chartPlaceholder }
);
const ChannelChart = dynamic(
  () => import("@/components/dashboard/charts").then((m) => m.ChannelChart),
  { ssr: false, loading: chartPlaceholder }
);
const StatusChart = dynamic(
  () => import("@/components/dashboard/charts").then((m) => m.StatusChart),
  { ssr: false, loading: chartPlaceholder }
);

const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];

const count = (n: number) => n.toLocaleString("en-US");

// useSearchParams() needs a Suspense boundary.
export default function DashboardPage() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const user = useCurrentUser();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const asked = Number(searchParams.get("days"));
  const days: Period = PERIODS.includes(asked as Period)
    ? (asked as Period)
    : 30;

  // Live updates mark ["dashboard"] stale when an order, stock level, listing or ticket
  // changes, so the numbers refresh by themselves (see lib/live-events.tsx).
  const summary = useQuery({
    queryKey: ["dashboard", days],
    queryFn: () =>
      api<{ data: DashboardSummary }>("/api/v1/dashboard/summary", {
        query: { days },
      }).then((res) => res.data),
    placeholderData: keepPreviousData, // switching period keeps the old numbers until the new ones land
  });
  const data = summary.data;

  function choosePeriod(next: Period) {
    const params = new URLSearchParams(searchParams);
    params.set("days", String(next));
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  return (
    <>
      <PageHeader
        title={`Welcome, ${user.name.split(" ")[0]}`}
        description={
          data
            ? `Last ${days} days · updated ${formatRelative(data.generatedAt)}`
            : `Last ${days} days`
        }
        actions={
          <div
            role="group"
            aria-label="Period"
            className="flex rounded-lg bg-muted p-0.5"
          >
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={p === days}
                onClick={() => choosePeriod(p)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm text-muted-foreground transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  p === days &&
                    "bg-background font-medium text-foreground shadow-sm"
                )}
              >
                {p} days
              </button>
            ))}
          </div>
        }
      />

      {summary.isError && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          Couldn&apos;t load the dashboard. {summary.error.message}
        </p>
      )}

      {!data ? (
        <DashboardSkeleton />
      ) : (
        <div
          className={cn(
            "space-y-6 transition-opacity",
            summary.isPlaceholderData && "opacity-60"
          )}
          aria-busy={summary.isFetching}
        >
          {/* Period totals */}
          <section
            aria-label="Totals"
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            <KpiTile
              label="Revenue"
              kpi={data.kpis.revenueCents}
              format={formatMoney}
              periodDays={days}
            />
            <KpiTile
              label="Orders"
              kpi={data.kpis.orders}
              format={count}
              periodDays={days}
            />
            <KpiTile
              label="Average order"
              kpi={data.kpis.averageOrderCents}
              format={formatMoney}
              periodDays={days}
            />
            <KpiTile
              label="Units sold"
              kpi={data.kpis.unitsSold}
              format={count}
              periodDays={days}
            />
          </section>

          {/* What needs attention right now */}
          <section
            aria-label="Needs attention"
            className="grid grid-cols-2 gap-4 lg:grid-cols-4"
          >
            <WorkloadTile
              label="Orders to fulfil"
              count={data.kpis.openOrders}
              detail="Pending, confirmed or packed"
              href="/orders"
            />
            <WorkloadTile
              label="Low stock"
              count={data.kpis.lowStock}
              detail={`${data.kpis.outOfStock} out of stock`}
              href="/inventory?lowStock=true"
            />
            <WorkloadTile
              label="Open tickets"
              count={data.kpis.openTickets}
              detail={`${data.kpis.breachedTickets} past SLA`}
              href={
                data.kpis.breachedTickets
                  ? "/support?breached=true"
                  : "/support"
              }
            />
            <WorkloadTile
              label="Failed listings"
              count={data.kpis.failedListings}
              detail="Marketplace sync errors"
              href="/marketplaces?status=FAILED"
            />
          </section>

          <Card>
            <CardHeader>
              <CardTitle>Revenue per day</CardTitle>
            </CardHeader>
            <CardContent>
              <RevenueChart data={data.revenueByDay} />
              {/* The same numbers as a table, for screen readers. */}
              <table className="sr-only">
                <caption>Revenue per day</caption>
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Revenue</th>
                    <th>Orders</th>
                  </tr>
                </thead>
                <tbody>
                  {data.revenueByDay.map((d) => (
                    <tr key={d.day}>
                      <td>{d.day}</td>
                      <td>{formatMoney(d.revenueCents)}</td>
                      <td>{d.orders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Revenue by channel</CardTitle>
              </CardHeader>
              <CardContent>
                {data.revenueByChannel.length === 0 ? (
                  <Empty />
                ) : (
                  <ChannelChart data={data.revenueByChannel} />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Orders by status</CardTitle>
              </CardHeader>
              <CardContent>
                <StatusChart data={data.ordersByStatus} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Top products</CardTitle>
            </CardHeader>
            <CardContent>
              {data.topProducts.length === 0 ? (
                <Empty />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead className="text-right">Units sold</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.topProducts.map((p) => (
                      <TableRow key={p.productId}>
                        <TableCell>
                          <Link
                            href={`/products/${p.productId}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {p.name}
                          </Link>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {count(p.unitsSold)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoney(p.revenueCents)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

function Empty() {
  return (
    <p className="py-8 text-center text-sm text-muted-foreground">
      No orders in this period.
    </p>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}
