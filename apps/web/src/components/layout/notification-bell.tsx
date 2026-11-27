"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AppNotification, NotificationPage } from "@/lib/types";

/** The bell: unread count + the latest few. Live updates refresh it (no polling). */
export function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const latest = useQuery({
    queryKey: ["notifications", "bell"],
    queryFn: () =>
      api<NotificationPage>("/api/v1/notifications", { query: { limit: 8 } }),
  });
  const markRead = useMutation({
    mutationFn: (id: string) =>
      api(`/api/v1/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const markAll = useMutation({
    mutationFn: () => api("/api/v1/notifications/read-all", { method: "POST" }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const unread = latest.data?.unreadCount ?? 0;

  function open(notification: AppNotification) {
    if (!notification.readAt) markRead.mutate(notification.id);
    if (notification.link) router.push(notification.link);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative"
            aria-label={
              unread ? `Notifications, ${unread} unread` : "Notifications"
            }
          />
        }
      >
        <BellIcon />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between">
            <span className="font-medium text-foreground">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                className="text-xs underline-offset-4 hover:underline"
                onClick={() => markAll.mutate()}
              >
                Mark all read
              </button>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {latest.data?.data.length === 0 && (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">
            You&apos;re all caught up.
          </p>
        )}
        {latest.data?.data.map((n) => (
          <DropdownMenuItem
            key={n.id}
            onClick={() => open(n)}
            className="flex-col items-start gap-0.5"
          >
            <span
              className={cn(
                "flex items-center gap-2 text-sm",
                !n.readAt && "font-medium"
              )}
            >
              {!n.readAt && (
                <span
                  className="size-1.5 shrink-0 rounded-full bg-primary"
                  aria-label="Unread"
                />
              )}
              {n.title}
            </span>
            {n.body && (
              <span className="line-clamp-1 text-xs text-muted-foreground">
                {n.body}
              </span>
            )}
            <span className="text-xs text-muted-foreground">
              {formatRelative(n.createdAt)}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => router.push("/notifications")}
          className="justify-center text-sm"
        >
          See all notifications
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
