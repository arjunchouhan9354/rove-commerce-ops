"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MonitorSmartphoneIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, setAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { describeDevice, formatDateTime, formatRelative } from "@/lib/format";
import type { DeviceSession } from "@/lib/types";
import { useConfirm } from "@/components/confirm-dialog";

export default function SessionsPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { logout } = useAuth();

  const sessions = useQuery({
    queryKey: ["sessions"],
    queryFn: () => api<{ data: DeviceSession[] }>("/api/v1/auth/sessions"),
  });

  const confirm = useConfirm();
  const revoke = useMutation({
    mutationFn: (id: string) =>
      api(`/api/v1/auth/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("That device has been logged out");
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const logoutEverywhere = useMutation({
    mutationFn: () => api("/api/v1/auth/logout-all", { method: "POST" }),
    onSuccess: async () => {
      setAccessToken(null);
      await logout();
      router.replace("/login");
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <>
      <PageHeader
        title="My sessions"
        description="Devices where you're logged in. Log out any you don't recognise."
        actions={
          <Button
            variant="destructive"
            disabled={logoutEverywhere.isPending}
            onClick={async () => {
              const ok = await confirm({
                title: "Log out everywhere?",
                description:
                  "Every device, including this one, will need to log in again.",
                confirmLabel: "Log out everywhere",
                destructive: true,
              });
              if (ok) logoutEverywhere.mutate();
            }}
          >
            Log out everywhere
          </Button>
        }
      />

      <div className="grid gap-3">
        {sessions.isPending &&
          Array.from({ length: 2 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        {sessions.isError && (
          <p className="text-destructive">
            Couldn&apos;t load sessions: {sessions.error.message}
          </p>
        )}

        {sessions.data?.data.map((session) => (
          <Card key={session.id}>
            <CardContent className="flex flex-wrap items-center gap-4">
              <MonitorSmartphoneIcon className="size-5 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {describeDevice(session.userAgent)}
                  {session.isCurrent && <Badge>This device</Badge>}
                </div>
                <div className="text-xs text-muted-foreground">
                  {session.ip ?? "Unknown IP"} · last active{" "}
                  {formatRelative(session.lastUsedAt)} · signed in{" "}
                  {formatDateTime(session.createdAt)}
                </div>
              </div>
              {!session.isCurrent && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(session.id)}
                >
                  Log out
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
