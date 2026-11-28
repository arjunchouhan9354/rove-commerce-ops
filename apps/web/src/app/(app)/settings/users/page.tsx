"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { useAuth, useCurrentUser } from "@/lib/auth";
import { formatRelative, titleCase } from "@/lib/format";
import { ROLES, type Paged, type Role, type User } from "@/lib/types";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { CreateUserDialog } from "./create-user-dialog";
import { useConfirm } from "@/components/confirm-dialog";
import { FilterBar, SearchInput } from "@/components/filter-bar";

type StatusFilter = "all" | "active" | "inactive";

export default function UsersPage() {
  const { can } = useAuth();
  const me = useCurrentUser();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const debouncedSearch = useDebouncedValue(search);

  const filters = { page, pageSize: 20, search: debouncedSearch, role, status };
  const users = useQuery({
    queryKey: ["users", filters],
    queryFn: () => api<Paged<User>>("/api/v1/users", { query: filters }),
    placeholderData: keepPreviousData, // keep the old page visible while the next one loads
    enabled: can("users:manage"),
  });

  const confirm = useConfirm();
  const updateUser = useMutation({
    mutationFn: ({
      id,
      changes,
    }: {
      id: string;
      changes: Partial<Pick<User, "role" | "isActive">>;
    }) => api(`/api/v1/users/${id}`, { method: "PATCH", body: changes }),
    onSuccess: () => {
      toast.success("User updated");
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error) => toast.error(error.message),
  });

  // Any filter change starts again from page 1.
  const changeFilter =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        title="Users"
        description="Who can log in, and what their role lets them do."
        actions={<CreateUserDialog />}
      />

      <FilterBar>
        <SearchInput
          aria-label="Search users"
          placeholder="Search name or email"
          value={search}
          onChange={(e) => changeFilter(setSearch)(e.target.value)}
        />
        <NativeSelect
          aria-label="Filter by role"
          value={role}
          onChange={(e) => changeFilter(setRole)(e.target.value as Role | "")}
        >
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {titleCase(r)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by status"
          value={status}
          onChange={(e) =>
            changeFilter(setStatus)(e.target.value as StatusFilter)
          }
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </NativeSelect>
      </FilterBar>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last login</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.isPending &&
              Array.from({ length: 5 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}

            {users.isError && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-8 text-center text-destructive"
                >
                  Couldn&apos;t load users: {users.error.message}
                </TableCell>
              </TableRow>
            )}

            {users.data?.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-8 text-center text-muted-foreground"
                >
                  No users match these filters.
                </TableCell>
              </TableRow>
            )}

            {users.data?.data.map((user) => {
              const isMe = user.id === me.id; // you can't change your own role or deactivate yourself
              return (
                <TableRow key={user.id}>
                  <TableCell>
                    <div className="font-medium">
                      {user.name}{" "}
                      {isMe && (
                        <span className="text-muted-foreground">(you)</span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {user.email}
                    </div>
                  </TableCell>
                  <TableCell>
                    <NativeSelect
                      aria-label={`Role for ${user.name}`}
                      value={user.role}
                      disabled={isMe || updateUser.isPending}
                      onChange={(e) =>
                        updateUser.mutate({
                          id: user.id,
                          changes: { role: e.target.value as Role },
                        })
                      }
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {titleCase(r)}
                        </option>
                      ))}
                    </NativeSelect>
                  </TableCell>
                  <TableCell>
                    {user.isActive ? (
                      <Badge variant="secondary">Active</Badge>
                    ) : (
                      <Badge variant="destructive">Deactivated</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatRelative(user.lastLoginAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant={user.isActive ? "outline" : "secondary"}
                      size="sm"
                      disabled={isMe || updateUser.isPending}
                      onClick={async () => {
                        const ok = await confirm(
                          user.isActive
                            ? {
                                title: `Deactivate ${user.name}?`,
                                description:
                                  "They're logged out on every device and can't log in until reactivated.",
                                confirmLabel: "Deactivate",
                                destructive: true,
                              }
                            : {
                                title: `Reactivate ${user.name}?`,
                                description: "They can log in again.",
                                confirmLabel: "Reactivate",
                              }
                        );
                        if (ok) {
                          updateUser.mutate({
                            id: user.id,
                            changes: { isActive: !user.isActive },
                          });
                        }
                      }}
                    >
                      {user.isActive ? "Deactivate" : "Reactivate"}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {users.data && (
        <Pagination meta={users.data.meta} onPageChange={setPage} />
      )}
    </>
  );
}
