"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  DownloadIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { ListingDialog } from "@/components/marketplaces/listing-dialog";
import { SyncStatusBadge } from "@/components/marketplaces/sync-status-badge";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative, titleCase } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import {
  SYNC_STATUSES,
  type Listing,
  type MarketplaceOverview,
  type Paged,
  type SyncRun,
  type SyncStatus,
} from "@/lib/types";
import { useLiveStatus } from "@/lib/live-events";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { ErrorState } from "@/components/states";
import { FilterBar, SearchInput } from "@/components/filter-bar";

const BUSY_REFRESH_MS = 3_000;

// useSearchParams() needs a Suspense boundary.
export default function MarketplacesPage() {
  return (
    <Suspense>
      <MarketplacesView />
    </Suspense>
  );
}

function MarketplacesView() {
  const { can } = useAuth();
  const canManage = can("marketplaces:manage");
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  // Live updates refresh this page as syncs finish; polling is only a fallback when they're down.
  const isLive = useLiveStatus() === "live";

  const [page, setPage] = useState(1);
  const [marketplaceId, setMarketplaceId] = useState("");
  // A "sync failed" notification links here with ?status=FAILED.
  const [status, setStatus] = useState<SyncStatus | "">(
    (searchParams.get("status") as SyncStatus) ?? ""
  );
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);

  const overview = useQuery({
    queryKey: ["marketplaces"],
    queryFn: () => api<{ data: MarketplaceOverview[] }>("/api/v1/marketplaces"),
    select: (r) => r.data,
  });
  const filters = {
    page,
    pageSize: 20,
    marketplaceId,
    status,
    search: debouncedSearch,
  };
  const listings = useQuery({
    queryKey: ["listings", filters],
    queryFn: () =>
      api<Paged<Listing>>("/api/v1/marketplaces/listings", { query: filters }),
    placeholderData: keepPreviousData,
    // While syncs are running in the background, refresh every few seconds.
    refetchInterval: (query) =>
      query.state.data?.data.some(
        (l) => l.syncStatus === "PENDING" || l.syncStatus === "SYNCING"
      ) && !isLive
        ? BUSY_REFRESH_MS
        : false,
  });
  const runs = useQuery({
    queryKey: ["sync-runs"],
    queryFn: () => api<{ data: SyncRun[] }>("/api/v1/marketplaces/runs"),
    select: (r) => r.data,
    refetchInterval: (query) =>
      query.state.data?.data.some((run) => run.status === "RUNNING") && !isLive
        ? BUSY_REFRESH_MS
        : false,
  });

  const refreshAll = () => {
    for (const key of ["marketplaces", "listings", "sync-runs"]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
  const action = useMutation({
    mutationFn: (path: string) => api(path, { method: "POST" }),
    onSuccess: () => {
      toast.success("Started in the background");
      refreshAll();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <>
      <PageHeader
        title="Marketplaces"
        description="What we offer on each marketplace, and whether it's in sync. Syncs and order imports run in the background with automatic retries."
        actions={
          canManage &&
          overview.data && (
            <ListingDialog
              marketplaces={overview.data}
              trigger={
                <Button>
                  <PlusIcon /> List a product
                </Button>
              }
            />
          )
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {overview.isPending &&
          Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        {overview.isError && (
          <ErrorState
            className="col-span-full"
            error={overview.error}
            onRetry={() => overview.refetch()}
          />
        )}
        {overview.data?.map((m) => (
          <Card key={m.id} size="sm">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                {m.name}
                {m.listings.FAILED > 0 && (
                  <Badge variant="destructive">
                    {m.listings.FAILED} failed
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <div className="flex gap-3 text-muted-foreground">
                <span>
                  <span className="font-medium text-foreground">
                    {m.listings.SYNCED}
                  </span>{" "}
                  synced
                </span>
                <span>
                  <span className="font-medium text-foreground">
                    {m.listings.PENDING + m.listings.SYNCING}
                  </span>{" "}
                  waiting
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Last sync {formatRelative(m.lastSyncedAt)}
              </p>
              {canManage && (
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate(`/api/v1/marketplaces/${m.id}/sync`)
                    }
                  >
                    <RefreshCwIcon /> Sync all
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate(
                        `/api/v1/marketplaces/${m.id}/import-orders`
                      )
                    }
                  >
                    <DownloadIcon /> Import orders
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <FilterBar>
        <SearchInput
          aria-label="Search listings"
          placeholder="SKU or product"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <NativeSelect
          aria-label="Filter by marketplace"
          value={marketplaceId}
          onChange={(e) => {
            setMarketplaceId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All marketplaces</option>
          {overview.data?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by sync status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as SyncStatus | "");
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {SYNC_STATUSES.map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </NativeSelect>
      </FilterBar>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Marketplace</TableHead>
              <TableHead className="text-right">Price shown</TableHead>
              <TableHead className="text-right">Qty shown</TableHead>
              <TableHead>Sync</TableHead>
              {canManage && <TableHead className="w-24" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {listings.isPending &&
              Array.from({ length: 8 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={6}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {listings.isError && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-destructive"
                >
                  Couldn&apos;t load listings: {listings.error.message}
                </TableCell>
              </TableRow>
            )}
            {listings.data?.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-muted-foreground"
                >
                  No listings match these filters.
                </TableCell>
              </TableRow>
            )}
            {listings.data?.data.map((l) => (
              <TableRow
                key={l.id}
                className={l.isActive ? undefined : "opacity-60"}
              >
                <TableCell>
                  <Link
                    href={`/products/${l.variant.product.id}`}
                    className="hover:underline"
                  >
                    {l.variant.product.name}
                  </Link>
                  <div className="font-mono text-xs text-muted-foreground">
                    {l.variant.sku}
                    {l.externalId && ` · ${l.externalId}`}
                  </div>
                </TableCell>
                <TableCell>
                  {l.marketplace.name}
                  {!l.isActive && (
                    <div className="text-xs text-muted-foreground">Paused</div>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(l.effectivePriceCents)}
                  {l.priceOverrideCents !== null && (
                    <div className="text-xs text-muted-foreground">
                      own price
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {l.effectiveQuantity}
                  {l.stockOverride !== null ? (
                    <div className="text-xs text-muted-foreground">fixed</div>
                  ) : (
                    l.stockBuffer > 0 && (
                      <div className="text-xs text-muted-foreground">
                        −{l.stockBuffer} held back
                      </div>
                    )
                  )}
                </TableCell>
                <TableCell className="max-w-72">
                  <SyncStatusBadge status={l.syncStatus} />
                  {l.lastError && l.syncStatus !== "SYNCED" && (
                    <p className="mt-1 text-xs text-destructive">
                      {l.lastError}
                    </p>
                  )}
                  {l.syncStatus === "SYNCED" && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatRelative(l.lastSyncedAt)}
                    </p>
                  )}
                </TableCell>
                {canManage && (
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Sync ${l.variant.sku} on ${l.marketplace.name} now`}
                        disabled={action.isPending}
                        onClick={() =>
                          action.mutate(
                            `/api/v1/marketplaces/listings/${l.id}/sync`
                          )
                        }
                      >
                        <RefreshCwIcon />
                      </Button>
                      {overview.data && (
                        <ListingDialog
                          listing={l}
                          marketplaces={overview.data}
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Edit ${l.variant.sku} on ${l.marketplace.name}`}
                            >
                              <PencilIcon />
                            </Button>
                          }
                        />
                      )}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {listings.data && (
        <Pagination meta={listings.data.meta} onPageChange={setPage} />
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent sync runs</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Started</TableHead>
                <TableHead>Marketplace</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="text-right">Items</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.isError && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-6 text-center text-destructive"
                  >
                    Couldn&apos;t load sync runs: {runs.error.message}
                  </TableCell>
                </TableRow>
              )}
              {runs.data?.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-6 text-center text-muted-foreground"
                  >
                    No sync runs yet.
                  </TableCell>
                </TableRow>
              )}
              {runs.data?.map((run) => (
                <TableRow key={run.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(run.startedAt)}
                  </TableCell>
                  <TableCell>{run.marketplace.name}</TableCell>
                  <TableCell>
                    {run.type === "ORDER_IMPORT"
                      ? "Order import"
                      : "Listing sync"}
                  </TableCell>
                  <TableCell className="max-w-72">
                    <Badge
                      variant={
                        run.status === "FAILED"
                          ? "destructive"
                          : run.status === "RUNNING"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {titleCase(run.status)}
                    </Badge>
                    {run.error && (
                      <p className="mt-1 truncate text-xs text-destructive">
                        {run.error}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {run.itemsSucceeded}/{run.itemsTotal}
                    {run.itemsFailed > 0 && (
                      <span className="text-destructive">
                        {" "}
                        ({run.itemsFailed} failed)
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
