"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityList } from "@/components/activity-list";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { FeedEntry } from "@/lib/types";

const TYPES = [
  { value: "", label: "Everything" },
  { value: "order", label: "Orders" },
  { value: "product", label: "Products" },
  { value: "variant", label: "Stock and variants" },
  { value: "ticket", label: "Support tickets" },
  { value: "user", label: "Users" },
];

/** Where each kind of entry lives in the app, so the feed can link to it. */
const LINKS: Record<string, (id: string) => string> = {
  order: (id) => `/orders/${id}`,
  product: (id) => `/products/${id}`,
  variant: (id) => `/inventory/${id}`,
  ticket: (id) => `/support/${id}`,
};

export default function ActivityPage() {
  const { can } = useAuth();
  const [entityType, setEntityType] = useState("");

  const feed = useInfiniteQuery({
    queryKey: ["activity", entityType],
    queryFn: ({ pageParam }) =>
      api<{ data: FeedEntry[]; nextCursor: string | null }>(
        "/api/v1/activity",
        {
          query: { entityType, cursor: pageParam },
        }
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: can("activity:read"),
  });

  if (!can("activity:read")) {
    return (
      <PageHeader
        title="Activity"
        description="Only admins and managers can see the activity feed."
      />
    );
  }
  const entries = feed.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader
        title="Activity"
        description="Everything that changed, who did it and when (the audit log)."
      />
      <NativeSelect
        aria-label="Show"
        className="mb-4"
        value={entityType}
        onChange={(e) => setEntityType(e.target.value)}
      >
        {TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </NativeSelect>
      <Card className="max-w-3xl">
        <CardContent>
          {feed.isPending ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <ActivityList
              entries={entries}
              linkFor={(e) => LINKS[e.entityType]?.(e.entityId)}
            />
          )}
          {feed.hasNextPage && (
            <div className="pt-4 text-center">
              <Button
                variant="outline"
                size="sm"
                disabled={feed.isFetchingNextPage}
                onClick={() => feed.fetchNextPage()}
              >
                Load more
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
