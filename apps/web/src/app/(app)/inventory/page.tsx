"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRightIcon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AdjustDialog } from "@/components/inventory/adjust-dialog";
import { StockBadge } from "@/components/inventory/stock-badge";
import { TransferDialog } from "@/components/inventory/transfer-dialog";
import { useWarehouses } from "@/components/inventory/use-inventory";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import type { InventorySummary, Paged, StockRow } from "@/lib/types";
import { useDebouncedValue } from "@/lib/use-debounced-value";

// useSearchParams() needs a Suspense boundary in the App Router.
export default function InventoryPage() {
  return (
    <Suspense>
      <InventoryView />
    </Suspense>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | undefined;
  tone?: string;
}) {
  return (
    <Card size="sm">
      <CardContent>
        <p className="text-xs text-muted-foreground">{label}</p>
        {value === undefined ? (
          <Skeleton className="mt-1 h-7 w-16" />
        ) : (
          <p
            className={`mt-1 text-2xl font-semibold tabular-nums ${tone ?? ""}`}
          >
            {value.toLocaleString()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function InventoryView() {
  const { can } = useAuth();
  const canWrite = can("inventory:write");
  const warehouses = useWarehouses();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // "Low stock only" starts from the URL (?lowStock=true), so notification links can open it
  // directly, and is copied back to the URL so the view can be shared or reloaded.
  const [lowStock, setLowStockState] = useState(
    searchParams.get("lowStock") === "true"
  );
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const debouncedSearch = useDebouncedValue(search);

  const filters = {
    page,
    pageSize: 25,
    search: debouncedSearch,
    warehouseId,
    lowStock: lowStock ? "true" : undefined,
  };
  const stock = useQuery({
    queryKey: ["inventory", filters],
    queryFn: () =>
      api<Paged<StockRow>>("/api/v1/inventory", { query: filters }),
    placeholderData: keepPreviousData,
  });
  const summary = useQuery({
    queryKey: ["inventory-summary", warehouseId],
    queryFn: () =>
      api<{ data: InventorySummary }>("/api/v1/inventory/summary", {
        query: { warehouseId },
      }),
    select: (response) => response.data,
  });

  const setLowStock = (on: boolean) => {
    setLowStockState(on); // the checkbox updates immediately...
    setPage(1);
    router.replace(on ? `${pathname}?lowStock=true` : pathname); // ...and the URL follows
  };

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Stock per SKU and warehouse. Available = on hand − reserved for orders."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard label="Units on hand" value={summary.data?.unitsOnHand} />
        <SummaryCard
          label="Reserved for orders"
          value={summary.data?.unitsReserved}
        />
        <SummaryCard
          label="Low stock rows"
          value={summary.data?.lowStock}
          tone="text-amber-600"
        />
        <SummaryCard
          label="Out of stock rows"
          value={summary.data?.outOfStock}
          tone="text-destructive"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <SearchIcon className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Search stock"
            placeholder="Search SKU or product"
            className="pl-8"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <NativeSelect
          aria-label="Filter by warehouse"
          value={warehouseId}
          onChange={(e) => {
            setWarehouseId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All warehouses</option>
          {warehouses.data?.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} · {w.name}
            </option>
          ))}
        </NativeSelect>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={lowStock}
            onChange={(e) => setLowStock(e.target.checked)}
          />
          Low stock only
        </label>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU</TableHead>
              <TableHead>Warehouse</TableHead>
              <TableHead className="text-right">On hand</TableHead>
              <TableHead className="hidden text-right sm:table-cell">
                Reserved
              </TableHead>
              <TableHead className="text-right">Available</TableHead>
              <TableHead className="hidden text-right md:table-cell">
                Alert below
              </TableHead>
              <TableHead />
              {canWrite && <TableHead className="w-24" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {stock.isPending &&
              Array.from({ length: 10 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={8}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {stock.isError && (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="py-8 text-center text-destructive"
                >
                  Couldn&apos;t load stock: {stock.error.message}
                </TableCell>
              </TableRow>
            )}
            {stock.data?.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="py-8 text-center text-muted-foreground"
                >
                  {lowStock
                    ? "Nothing is low on stock. 🎉"
                    : "No stock matches these filters."}
                </TableCell>
              </TableRow>
            )}
            {stock.data?.data.map((row) => {
              const target = { ...row };
              return (
                <TableRow key={row.id}>
                  <TableCell>
                    <Link
                      href={`/inventory/${row.variantId}`}
                      className="font-mono text-xs font-medium hover:underline"
                    >
                      {row.sku}
                    </Link>
                    <div className="max-w-56 truncate text-xs text-muted-foreground">
                      {row.productName} · {row.variantName}
                    </div>
                  </TableCell>
                  <TableCell>{row.warehouseCode}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.onHand}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {row.reserved}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {row.available}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                    {row.lowStockThreshold}
                  </TableCell>
                  <TableCell>
                    <StockBadge
                      available={row.available}
                      threshold={row.lowStockThreshold}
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
                              aria-label={`Adjust ${row.sku} at ${row.warehouseCode}`}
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
                              aria-label={`Transfer ${row.sku} from ${row.warehouseCode}`}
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
      </div>
      {stock.data && (
        <Pagination meta={stock.data.meta} onPageChange={setPage} />
      )}
    </>
  );
}
