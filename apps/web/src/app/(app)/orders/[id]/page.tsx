"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  OrderStatusBadge,
  STATUS_LABELS,
} from "@/components/order-status-badge";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import type { OrderDetail } from "@/lib/types";
import { StatusActions } from "./status-actions";

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<{ data: OrderDetail }>(`/api/v1/orders/${id}`),
    select: (response) => response.data,
  });

  const back = (
    <Link
      href="/orders"
      className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeftIcon className="size-4" /> Orders
    </Link>
  );

  if (order.isPending) return <Skeleton className="h-96 w-full" />;
  if (order.isError) {
    const missing =
      order.error instanceof ApiError && order.error.status === 404;
    return (
      <>
        {back}
        <PageHeader
          title={missing ? "Order not found" : "Couldn't load this order"}
          description={order.error.message}
        />
      </>
    );
  }
  const o = order.data;

  return (
    <>
      {back}
      <PageHeader
        title={o.orderNumber}
        description={`${o.marketplace ? `${o.marketplace.name} order ${o.externalOrderId ?? ""}` : "Manual order"} · placed ${formatDateTime(o.placedAt)}`}
        actions={<StatusActions order={o} />}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid content-start gap-4 xl:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Items</CardTitle>
              <OrderStatusBadge status={o.status} />
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {o.items.map((item) => (
                    <TableRow key={item.id}>
                      {/* Long product names wrap, so the money columns stay on screen on a phone. */}
                      <TableCell className="min-w-36 whitespace-normal">
                        <Link
                          href={`/products/${item.productId}`}
                          className="hover:underline"
                        >
                          {item.name}
                        </Link>
                        <div className="font-mono text-xs text-muted-foreground">
                          {item.sku}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {item.quantity}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(item.unitPriceCents)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(item.lineTotalCents)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="text-right text-muted-foreground"
                    >
                      Subtotal
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(o.subtotalCents)}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="text-right text-muted-foreground"
                    >
                      Shipping
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(o.shippingCents)}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell colSpan={3} className="text-right font-medium">
                      Total
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatMoney(o.totalCents)}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Customer</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-1 text-sm">
                <p className="font-medium">{o.customer.name}</p>
                <p className="text-muted-foreground">{o.customer.email}</p>
                {o.customer.phone && (
                  <p className="text-muted-foreground">{o.customer.phone}</p>
                )}
                {o.customer.city && (
                  <p className="text-muted-foreground">{o.customer.city}</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Fulfilment</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-1 text-sm">
                <p>
                  <span className="text-muted-foreground">Warehouse:</span>{" "}
                  {o.warehouse.code} · {o.warehouse.name}
                </p>
                <p>
                  <span className="text-muted-foreground">Tracking:</span>{" "}
                  {o.trackingNumber ?? "—"}
                </p>
                {o.cancelReason && (
                  <p>
                    <span className="text-muted-foreground">
                      Cancelled because:
                    </span>{" "}
                    {o.cancelReason}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <Card className="content-start">
          <CardHeader>
            <CardTitle>Status history</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="relative grid gap-4 border-l pl-4">
              {o.statusHistory.map((entry) => (
                <li key={entry.id} className="relative">
                  <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-primary" />
                  <p className="text-sm font-medium">
                    {STATUS_LABELS[entry.toStatus]}
                  </p>
                  {entry.note && (
                    <p className="text-sm text-muted-foreground">
                      {entry.note}
                    </p>
                  )}
                  <p
                    className="text-xs text-muted-foreground"
                    title={formatDateTime(entry.createdAt)}
                  >
                    {entry.actorName} · {formatRelative(entry.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
