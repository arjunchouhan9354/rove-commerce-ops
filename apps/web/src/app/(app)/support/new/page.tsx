"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { SearchPicker } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessages } from "@/lib/field-errors";
import {
  TICKET_PRIORITIES,
  type Customer,
  type OrderListItem,
  type Paged,
  type TicketDetail,
  type TicketPriority,
} from "@/lib/types";

const SLA_TEXT: Record<TicketPriority, string> = {
  URGENT: "resolve within 4 hours",
  HIGH: "resolve within 8 hours",
  MEDIUM: "resolve within 24 hours",
  LOW: "resolve within 3 days",
};

export default function NewTicketPage() {
  const { can } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [orderId, setOrderId] = useState("");
  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("MEDIUM");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  // The customer's recent orders, to link the ticket to one.
  const orders = useQuery({
    queryKey: ["orders", { customerId: customer?.id }],
    queryFn: () =>
      api<Paged<OrderListItem>>("/api/v1/orders", {
        query: { customerId: customer!.id, pageSize: 20 },
      }),
    enabled: Boolean(customer),
  });

  const create = useMutation({
    mutationFn: (body: unknown) =>
      api<{ data: TicketDetail }>("/api/v1/support/tickets", {
        method: "POST",
        body,
      }),
    onSuccess: ({ data }) => {
      toast.success(`Opened ticket #${data.number}`);
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      router.push(`/support/${data.id}`);
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  if (!can("support:write"))
    return (
      <PageHeader
        title="New ticket"
        description="Your role can't open tickets."
      />
    );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!customer) return setErrors(["Pick the customer"]);
    setErrors([]);
    create.mutate({
      customerId: customer.id,
      orderId: orderId || null,
      subject,
      priority,
      message,
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <PageHeader
        title="New ticket"
        description="Log a customer's request, e.g. from a call or an email."
        actions={
          <Button type="submit" disabled={create.isPending}>
            {create.isPending && <Loader2Icon className="animate-spin" />}
            Open ticket
          </Button>
        }
      />
      <Card className="max-w-3xl">
        <CardContent className="grid gap-4">
          <FormErrors messages={errors} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="ticket-customer">Customer</Label>
              {customer ? (
                <div className="flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-sm">
                  <span>
                    {customer.name}{" "}
                    <span className="text-muted-foreground">
                      · {customer.email}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Change customer"
                    onClick={() => {
                      setCustomer(null);
                      setOrderId("");
                    }}
                  >
                    <XIcon />
                  </Button>
                </div>
              ) : (
                <SearchPicker<Customer>
                  id="ticket-customer"
                  label="Search customers"
                  placeholder="Name or email"
                  queryKey="customer-search"
                  search={async (text) =>
                    (
                      await api<Paged<Customer>>("/api/v1/customers", {
                        query: { search: text, pageSize: 8 },
                      })
                    ).data
                  }
                  renderItem={(c) => (
                    <>
                      {c.name}{" "}
                      <span className="text-muted-foreground">· {c.email}</span>
                    </>
                  )}
                  onPick={setCustomer}
                />
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ticket-order">About an order (optional)</Label>
              <NativeSelect
                id="ticket-order"
                value={orderId}
                disabled={!customer}
                onChange={(e) => setOrderId(e.target.value)}
              >
                <option value="">No order</option>
                {orders.data?.data.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} · {o.status.toLowerCase()}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-subject">Subject</Label>
            <Input
              id="ticket-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-priority">Priority</Label>
            <NativeSelect
              id="ticket-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TicketPriority)}
            >
              {TICKET_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0) + p.slice(1).toLowerCase()}: {SLA_TEXT[p]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-message">What the customer said</Label>
            <textarea
              id="ticket-message"
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
