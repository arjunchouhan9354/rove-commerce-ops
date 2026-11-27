"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, FileIcon, LockIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import {
  PriorityBadge,
  SlaLabel,
  STATUS_LABEL,
} from "@/components/support/ticket-badges";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type Agent,
  type TicketAttachment,
  type TicketDetail,
} from "@/lib/types";
import { ReplyBox } from "./reply-box";

const formatSize = (bytes: number) =>
  bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;

/**
 * Asks the API for a 5-minute link (after checking permission), then downloads it.
 * The file is served with "Content-Disposition: attachment", so pointing this tab at it starts
 * a download and the page stays where it is. (window.open after an await is often blocked as
 * a pop-up, because the click is no longer "fresh".)
 */
async function openAttachment(attachment: TicketAttachment) {
  try {
    const { data } = await api<{ data: { url: string } }>(
      `/api/v1/support/attachments/${attachment.id}/link`
    );
    window.location.assign(data.url);
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : "Couldn't open the file"
    );
  }
}

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const canWrite = can("support:write");
  const queryClient = useQueryClient();

  const ticket = useQuery({
    queryKey: ["ticket", id],
    queryFn: () => api<{ data: TicketDetail }>(`/api/v1/support/tickets/${id}`),
    select: (r) => r.data,
  });
  const agents = useQuery({
    queryKey: ["agents"],
    queryFn: () => api<{ data: Agent[] }>("/api/v1/support/agents"),
    select: (r) => r.data,
    staleTime: 5 * 60_000,
  });

  const update = useMutation({
    mutationFn: (changes: Record<string, unknown>) =>
      api<{ data: TicketDetail }>(`/api/v1/support/tickets/${id}`, {
        method: "PATCH",
        body: changes,
      }),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(["ticket", id], { data });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      toast.success("Ticket updated");
    },
    onError: (error) => toast.error(error.message),
  });

  if (ticket.isPending) return <Skeleton className="h-96 w-full" />;
  if (ticket.isError)
    return (
      <PageHeader
        title="Couldn't load this ticket"
        description={ticket.error.message}
      />
    );
  const t = ticket.data;

  return (
    <>
      <Link
        href="/support"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" /> Support
      </Link>
      <PageHeader
        title={`#${t.number} ${t.subject}`}
        description={`Opened ${formatDateTime(t.createdAt)} by ${t.customer.name}`}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid content-start gap-3 xl:col-span-2">
          <ol className="grid gap-3" aria-label="Conversation">
            {t.messages.map((m) => (
              <li
                key={m.id}
                className={cn(
                  "max-w-[85%] rounded-lg border p-3 text-sm",
                  m.from === "staff" ? "ml-auto bg-primary/5" : "bg-card",
                  m.isInternal &&
                    "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30"
                )}
              >
                <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {m.authorName}
                  </span>
                  {m.isInternal && (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                      <LockIcon className="size-3" /> Internal note
                    </span>
                  )}
                  <span title={formatDateTime(m.createdAt)}>
                    {formatRelative(m.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-line">{m.body}</p>
                {m.attachments.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {m.attachments.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          onClick={() => openAttachment(a)}
                          className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-accent"
                        >
                          <FileIcon className="size-3" /> {a.fileName}
                          <span className="text-muted-foreground">
                            ({formatSize(a.sizeBytes)})
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          {canWrite && <ReplyBox ticketId={t.id} />}
        </div>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Ticket</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <div className="flex items-center justify-between">
                <PriorityBadge priority={t.priority} />
                <SlaLabel
                  slaDueAt={t.slaDueAt}
                  slaBreached={t.slaBreached}
                  resolvedAt={t.resolvedAt}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-status">Status</Label>
                <NativeSelect
                  id="ticket-status"
                  value={t.status}
                  disabled={!canWrite || update.isPending}
                  onChange={(e) => update.mutate({ status: e.target.value })}
                >
                  {TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-priority">Priority</Label>
                <NativeSelect
                  id="ticket-priority"
                  value={t.priority}
                  disabled={!canWrite || update.isPending}
                  onChange={(e) => update.mutate({ priority: e.target.value })}
                >
                  {TICKET_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p.charAt(0) + p.slice(1).toLowerCase()}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ticket-assignee">Assignee</Label>
                <NativeSelect
                  id="ticket-assignee"
                  value={t.assignee?.id ?? ""}
                  disabled={!canWrite || update.isPending}
                  onChange={(e) =>
                    update.mutate({ assigneeId: e.target.value || null })
                  }
                >
                  <option value="">Unassigned</option>
                  {agents.data?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <dl className="grid gap-1 text-xs text-muted-foreground">
                <div>Due {formatDateTime(t.slaDueAt)}</div>
                <div>
                  First response:{" "}
                  {t.firstResponseAt
                    ? formatRelative(t.firstResponseAt)
                    : "not yet"}
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Customer</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm">
              <p className="font-medium">{t.customer.name}</p>
              <p className="text-muted-foreground">{t.customer.email}</p>
              {t.customer.phone && (
                <p className="text-muted-foreground">{t.customer.phone}</p>
              )}
              {t.order && (
                <p className="pt-2">
                  Order{" "}
                  <Link
                    href={`/orders/${t.order.id}`}
                    className="font-medium hover:underline"
                  >
                    {t.order.orderNumber}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    ({t.order.status.toLowerCase()})
                  </span>
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
