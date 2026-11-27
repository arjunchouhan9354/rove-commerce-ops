"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PlusIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import {
  PriorityBadge,
  SlaLabel,
  STATUS_LABEL,
  TicketStatusBadge,
} from "@/components/support/ticket-badges";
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
import { formatRelative } from "@/lib/format";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type Paged,
  type TicketListItem,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/types";
import { useDebouncedValue } from "@/lib/use-debounced-value";

// useSearchParams() needs a Suspense boundary.
export default function SupportPage() {
  return (
    <Suspense>
      <SupportView />
    </Suspense>
  );
}

function SupportView() {
  const { can } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  // "Open" by default: the work still to do. Status picks one exact status instead.
  const [status, setStatus] = useState<TicketStatus | "open" | "">("open");
  const [priority, setPriority] = useState<TicketPriority | "">("");
  const [assignee, setAssignee] = useState("");
  // An "SLA breached" notification links here with ?breached=true.
  const [breached, setBreachedState] = useState(
    searchParams.get("breached") === "true"
  );
  const debouncedSearch = useDebouncedValue(search);

  const filters = {
    page,
    pageSize: 25,
    search: debouncedSearch,
    state: status === "open" ? "open" : "all",
    status: status === "open" ? "" : status,
    priority,
    assignee,
    breached: breached ? "true" : undefined,
  };
  const tickets = useQuery({
    queryKey: ["tickets", filters],
    queryFn: () =>
      api<Paged<TicketListItem>>("/api/v1/support/tickets", { query: filters }),
    placeholderData: keepPreviousData,
  });

  const reset =
    <T,>(setter: (v: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };
  const setBreached = (on: boolean) => {
    setBreachedState(on);
    setPage(1);
    router.replace(on ? `${pathname}?breached=true` : pathname);
  };

  return (
    <>
      <PageHeader
        title="Support"
        description="Customer tickets. The nearest deadline is at the top."
        actions={
          can("support:write") && (
            <Link href="/support/new" className={buttonVariants()}>
              <PlusIcon /> New ticket
            </Link>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <SearchIcon className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Search tickets"
            placeholder="#number, subject or customer"
            className="pl-8"
            value={search}
            onChange={(e) => reset(setSearch)(e.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="Filter by status"
          value={status}
          onChange={(e) =>
            reset(setStatus)(e.target.value as TicketStatus | "open" | "")
          }
        >
          <option value="open">All open</option>
          <option value="">All statuses</option>
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by priority"
          value={priority}
          onChange={(e) =>
            reset(setPriority)(e.target.value as TicketPriority | "")
          }
        >
          <option value="">All priorities</option>
          {TICKET_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p.charAt(0) + p.slice(1).toLowerCase()}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by assignee"
          value={assignee}
          onChange={(e) => reset(setAssignee)(e.target.value)}
        >
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
        </NativeSelect>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={breached}
            onChange={(e) => setBreached(e.target.checked)}
          />
          SLA breached only
        </label>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ticket</TableHead>
              <TableHead className="hidden md:table-cell">Customer</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>SLA</TableHead>
              <TableHead className="hidden lg:table-cell">Assignee</TableHead>
              <TableHead className="hidden lg:table-cell">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tickets.isPending &&
              Array.from({ length: 8 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {tickets.isError && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-destructive"
                >
                  Couldn&apos;t load tickets: {tickets.error.message}
                </TableCell>
              </TableRow>
            )}
            {tickets.data?.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-muted-foreground"
                >
                  No tickets match these filters.
                </TableCell>
              </TableRow>
            )}
            {tickets.data?.data.map((t) => (
              <TableRow key={t.id} className="relative">
                <TableCell className="max-w-80">
                  <Link
                    href={`/support/${t.id}`}
                    className="font-medium hover:underline after:absolute after:inset-0"
                  >
                    #{t.number} {t.subject}
                  </Link>
                  <div className="text-xs text-muted-foreground md:hidden">
                    {t.customer.name}
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {t.customer.name}
                </TableCell>
                <TableCell>
                  <PriorityBadge priority={t.priority} />
                </TableCell>
                <TableCell>
                  <TicketStatusBadge status={t.status} />
                </TableCell>
                <TableCell>
                  <SlaLabel
                    slaDueAt={t.slaDueAt}
                    slaBreached={t.slaBreached}
                    resolvedAt={t.resolvedAt}
                  />
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  {t.assignee?.name ?? (
                    <span className="text-muted-foreground">Unassigned</span>
                  )}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatRelative(t.updatedAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {tickets.data && (
        <Pagination meta={tickets.data.meta} onPageChange={setPage} />
      )}
    </>
  );
}
