"use client";

import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  ArrowLeftRightIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AdjustDialog } from "@/components/inventory/adjust-dialog";
import { StockBadge } from "@/components/inventory/stock-badge";
import { TransferDialog } from "@/components/inventory/transfer-dialog";
import { useRefreshStock } from "@/components/inventory/use-inventory";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatDateTime, titleCase } from "@/lib/format";
import type { StockMovement, VariantStock, WarehouseLevel } from "@/lib/types";

const MOVEMENT_LABELS: Record<StockMovement["type"], string> = {
  ADJUSTMENT: "Adjustment",
  TRANSFER_OUT: "Transfer out",
  TRANSFER_IN: "Transfer in",
  RESERVE: "Reserved for order",
  RELEASE: "Released (order cancelled)",
  SHIP: "Shipped",
};

/** Inline editor for the low-stock alert threshold of one warehouse row. */
function ThresholdInput({
  variantId,
  level,
}: {
  variantId: string;
  level: WarehouseLevel;
}) {
  const refresh = useRefreshStock();
  const [value, setValue] = useState(String(level.lowStockThreshold));
  const save = useMutation({
    mutationFn: () =>
      api("/api/v1/inventory/thresholds", {
        method: "PUT",
        body: {
          variantId,
          warehouseId: level.warehouseId,
          lowStockThreshold: Number(value),
        },
      }),
    onSuccess: () => {
      toast.success(
        `Alert threshold for ${level.warehouseCode} set to ${value}`
      );
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const changed = value !== String(level.lowStockThreshold);
  return (
    <form
      className="flex justify-end gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) save.mutate();
      }}
    >
      <Input
        aria-label={`Alert threshold at ${level.warehouseCode}`}
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
        className="h-7 w-16 text-right"
      />
      {changed && (
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={save.isPending}
        >
          Save
        </Button>
      )}
    </form>
  );
}

export default function VariantStockPage() {
  const { variantId } = useParams<{ variantId: string }>();
  const { can } = useAuth();
  const canWrite = can("inventory:write");

  const stock = useQuery({
    queryKey: ["variant-stock", variantId],
    queryFn: () =>
      api<{ data: VariantStock }>(`/api/v1/inventory/variants/${variantId}`),
    select: (response) => response.data,
  });

  // The ledger: newest first, "Load more" fetches the next page using the last id as a cursor.
  const movements = useInfiniteQuery({
    queryKey: ["movements", variantId],
    queryFn: ({ pageParam }) =>
      api<{ data: StockMovement[]; nextCursor: string | null }>(
        "/api/v1/inventory/movements",
        {
          query: { variantId, limit: 20, cursor: pageParam },
        }
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  if (stock.isPending) return <Skeleton className="h-64 w-full" />;
  if (stock.isError)
    return (
      <PageHeader
        title="Couldn't load this stock"
        description={stock.error.message}
      />
    );
  const variant = stock.data;

  return (
    <>
      <Link
        href="/inventory"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" /> Inventory
      </Link>
      <PageHeader
        title={variant.sku}
        description={`${variant.product.name} · ${variant.name}`}
        actions={
          <Link
            href={`/products/${variant.product.id}`}
            className="text-sm underline-offset-4 hover:underline"
          >
            Open product
          </Link>
        }
      />

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Stock by warehouse</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Warehouse</TableHead>
                  <TableHead className="text-right">On hand</TableHead>
                  <TableHead className="text-right">Reserved</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead className="text-right">Alert below</TableHead>
                  <TableHead />
                  {canWrite && <TableHead className="w-24" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {variant.levels.map((level) => {
                  const target = {
                    variantId: variant.id,
                    sku: variant.sku,
                    ...level,
                  };
                  return (
                    <TableRow key={level.warehouseId}>
                      <TableCell>
                        <span className="font-medium">
                          {level.warehouseCode}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          {level.warehouseName}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {level.onHand}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {level.reserved}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {level.available}
                      </TableCell>
                      <TableCell className="text-right">
                        {canWrite ? (
                          <ThresholdInput
                            key={level.lowStockThreshold}
                            variantId={variant.id}
                            level={level}
                          />
                        ) : (
                          level.lowStockThreshold
                        )}
                      </TableCell>
                      <TableCell>
                        <StockBadge
                          available={level.available}
                          threshold={level.lowStockThreshold}
                        />
                      </TableCell>
                      {canWrite && (
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <AdjustDialog
                              target={target}
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Adjust at ${level.warehouseCode}`}
                                >
                                  <SlidersHorizontalIcon />
                                </Button>
                              }
                            />
                            <TransferDialog
                              target={target}
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Transfer from ${level.warehouseCode}`}
                                >
                                  <ArrowLeftRightIcon />
                                </Button>
                              }
                            />
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Stock history (ledger)</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>What</TableHead>
                  <TableHead>Warehouse</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                  <TableHead className="hidden md:table-cell">Reason</TableHead>
                  <TableHead className="hidden sm:table-cell">By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.data?.pages
                  .flatMap((page) => page.data)
                  .map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(m.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {MOVEMENT_LABELS[m.type] ?? titleCase(m.type)}
                        </Badge>
                      </TableCell>
                      <TableCell>{m.warehouseCode}</TableCell>
                      <TableCell
                        className={`text-right font-medium tabular-nums ${m.quantity < 0 ? "text-destructive" : "text-success"}`}
                      >
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </TableCell>
                      <TableCell className="hidden max-w-48 truncate text-muted-foreground md:table-cell">
                        {m.reason ?? (m.refType === "ORDER" ? "Order" : "—")}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">
                        {m.actorName}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
            {movements.hasNextPage && (
              <div className="pt-3 text-center">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={movements.isFetchingNextPage}
                  onClick={() => movements.fetchNextPage()}
                >
                  Load more
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
