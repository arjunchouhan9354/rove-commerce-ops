"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NotificationPage } from "@/lib/types";
import { ErrorState } from "@/components/states";

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const list = useInfiniteQuery({
    queryKey: ["notifications", "page", unreadOnly],
    queryFn: ({ pageParam }) =>
      api<NotificationPage>("/api/v1/notifications", {
        query: {
          cursor: pageParam,
          unreadOnly: unreadOnly ? "true" : undefined,
        },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const markRead = useMutation({
    mutationFn: (id: string) =>
      api(`/api/v1/notifications/${id}/read`, { method: "POST" }),
    onSuccess: refresh,
  });
  const markAll = useMutation({
    mutationFn: () => api("/api/v1/notifications/read-all", { method: "POST" }),
    onSuccess: refresh,
  });

  const unread = list.data?.pages[0]?.unreadCount ?? 0;
  const items = list.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Low stock, failed syncs, SLA breaches and tickets assigned to you."
        actions={
          <Button
            variant="outline"
            disabled={unread === 0 || markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            Mark all read ({unread})
          </Button>
        }
      />
      <label className="mb-4 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={unreadOnly}
          onChange={(e) => setUnreadOnly(e.target.checked)}
        />
        Unread only
      </label>
      <Card>
        <CardContent className="grid gap-1 p-2">
          {list.isPending &&
            Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          {list.isError && (
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          )}
          {list.isSuccess && items.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {unreadOnly
                ? "No unread notifications."
                : "No notifications yet."}
            </p>
          )}
          {items.map((n) => (
            <div
              key={n.id}
              className={cn(
                "flex items-start gap-3 rounded-md p-3",
                !n.readAt && "bg-primary/5"
              )}
            >
              <Badge variant="outline" className="mt-0.5 shrink-0">
                {titleCase(n.type)}
              </Badge>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm", !n.readAt && "font-medium")}>
                  {n.link ? (
                    <Link
                      href={n.link}
                      className="hover:underline"
                      onClick={() => !n.readAt && markRead.mutate(n.id)}
                    >
                      {n.title}
                    </Link>
                  ) : (
                    n.title
                  )}
                </p>
                {n.body && (
                  <p className="text-sm text-muted-foreground">{n.body}</p>
                )}
                <p
                  className="text-xs text-muted-foreground"
                  title={formatDateTime(n.createdAt)}
                >
                  {formatRelative(n.createdAt)}
                </p>
              </div>
              {!n.readAt && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => markRead.mutate(n.id)}
                >
                  Mark read
                </Button>
              )}
            </div>
          ))}
          {list.hasNextPage && (
            <div className="p-2 text-center">
              <Button
                variant="outline"
                size="sm"
                disabled={list.isFetchingNextPage}
                onClick={() => list.fetchNextPage()}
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
