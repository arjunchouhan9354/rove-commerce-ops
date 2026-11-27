"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PlusIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { NativeSelect } from "@/components/native-select";
import {
  OrderStatusBadge,
  STATUS_LABELS,
} from "@/components/order-status-badge";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import {
  ORDER_STATUSES,
  type MarketplaceOverview,
  type OrderListItem,
  type OrderStatus,
  type Paged,
} from "@/lib/types";
import { useDebouncedValue } from "@/lib/use-debounced-value";

// useSearchParams() needs a Suspense boundary.
export default function OrdersPage() {
  return (
    <Suspense>
      <OrdersFromUrl />
    </Suspense>
  );
}

/**
 * ?search= pre-fills the search box (the header search links here for a customer's orders).
 * The key restarts the list when that link is followed while already on this page.
 */
function OrdersFromUrl() {
  const initialSearch = useSearchParams().get("search") ?? "";
  return <OrdersList key={initialSearch} initialSearch={initialSearch} />;
}

function OrdersList({ initialSearch }: { initialSearch: string }) {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [marketplaceId, setMarketplaceId] = useState("");
  const debouncedSearch = useDebouncedValue(search);

  // The channel filter needs the marketplace list, which only some roles may read.
  const canSeeMarketplaces = can("marketplaces:read");
  const marketplaces = useQuery({
    queryKey: ["marketplaces"],
    queryFn: () => api<{ data: MarketplaceOverview[] }>("/api/v1/marketplaces"),
    select: (r) => r.data,
    enabled: canSeeMarketplaces,
  });

  const filters = {
    page,
    pageSize: 25,
    search: debouncedSearch,
    status,
    marketplaceId,
    from,
    to,
  };
  const orders = useQuery({
    queryKey: ["orders", filters],
    queryFn: () =>
      api<Paged<OrderListItem>>("/api/v1/orders", { query: filters }),
    placeholderData: keepPreviousData,
  });

  const filter =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        title="Orders"
        description="Orders from every marketplace and manual orders, newest first."
        actions={
          can("orders:manage") && (
            <Link href="/orders/new" className={buttonVariants()}>
              <PlusIcon /> New order
            </Link>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <SearchIcon className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Search orders"
            placeholder="Order number or customer"
            className="pl-8"
            value={search}
            onChange={(e) => filter(setSearch)(e.target.value)}
          />
        </div>
        {canSeeMarketplaces && (
          <NativeSelect
            aria-label="Filter by channel"
            value={marketplaceId}
            onChange={(e) => filter(setMarketplaceId)(e.target.value)}
          >
            <option value="">All channels</option>
            <option value="manual">Manual orders</option>
            {marketplaces.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        )}
        <NativeSelect
          aria-label="Filter by status"
          value={status}
          onChange={(e) =>
            filter(setStatus)(e.target.value as OrderStatus | "")
          }
        >
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          From
          <Input
            type="date"
            aria-label="Placed from"
            className="h-8 w-36"
            value={from}
            onChange={(e) => filter(setFrom)(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          To
          <Input
            type="date"
            aria-label="Placed to"
            className="h-8 w-36"
            value={to}
            onChange={(e) => filter(setTo)(e.target.value)}
          />
        </label>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="hidden md:table-cell">Channel</TableHead>
              <TableHead className="hidden sm:table-cell text-right">
                Items
              </TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Placed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.isPending &&
              Array.from({ length: 10 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {orders.isError && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-destructive"
                >
                  Couldn&apos;t load orders: {orders.error.message}
                </TableCell>
              </TableRow>
            )}
            {orders.data?.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-muted-foreground"
                >
                  No orders match these filters.
                </TableCell>
              </TableRow>
            )}
            {orders.data?.data.map((order) => (
              <TableRow key={order.id} className="relative">
                <TableCell>
                  <Link
                    href={`/orders/${order.id}`}
                    className="font-medium hover:underline after:absolute after:inset-0"
                  >
                    {order.orderNumber}
                  </Link>
                  {order.externalOrderId && (
                    <div className="font-mono text-xs text-muted-foreground">
                      {order.externalOrderId}
                    </div>
                  )}
                </TableCell>
                <TableCell>{order.customer.name}</TableCell>
                <TableCell className="hidden md:table-cell">
                  {order.marketplace?.name ?? "Manual"} · {order.warehouse.code}
                </TableCell>
                <TableCell className="hidden text-right sm:table-cell">
                  {order.itemCount}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(order.totalCents)}
                </TableCell>
                <TableCell>
                  <OrderStatusBadge status={order.status} />
                </TableCell>
                <TableCell
                  className="hidden text-muted-foreground lg:table-cell"
                  title={formatDateTime(order.placedAt)}
                >
                  {formatRelative(order.placedAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {orders.data && (
        <Pagination meta={orders.data.meta} onPageChange={setPage} />
      )}
    </>
  );
}
