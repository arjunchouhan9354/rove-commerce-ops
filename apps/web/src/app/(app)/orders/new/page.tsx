"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, Trash2Icon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
import { useWarehouses } from "@/components/inventory/use-inventory";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { SearchPicker } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessages } from "@/lib/field-errors";
import { formatMoney, parseMoney } from "@/lib/money";
import type {
  Customer,
  OrderDetail,
  Paged,
  VariantSearchResult,
} from "@/lib/types";

interface Line {
  variant: VariantSearchResult;
  quantity: number;
}

export default function NewOrderPage() {
  const { can } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const warehouses = useWarehouses();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [shipping, setShipping] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const create = useMutation({
    mutationFn: (body: unknown) =>
      api<{ data: OrderDetail }>("/api/v1/orders", { method: "POST", body }),
    onSuccess: ({ data }) => {
      toast.success(`Created ${data.orderNumber}`);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      router.push(`/orders/${data.id}`);
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  if (!can("orders:manage")) {
    return (
      <PageHeader
        title="New order"
        description="Your role can't create orders."
      />
    );
  }

  // The preview uses catalog prices; the server recalculates everything when the order is saved.
  const subtotal = lines.reduce(
    (sum, l) => sum + l.variant.priceCents * l.quantity,
    0
  );
  const shippingCents = parseMoney(shipping) ?? 0;

  function addLine(variant: VariantSearchResult) {
    const existing = lines.find((l) => l.variant.id === variant.id);
    setLines(
      existing
        ? lines.map((l) =>
            l === existing ? { ...l, quantity: l.quantity + 1 } : l
          )
        : [...lines, { variant, quantity: 1 }]
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const problems: string[] = [];
    if (!customer) problems.push("Pick a customer");
    if (!warehouseId) problems.push("Pick the warehouse that will ship it");
    if (lines.length === 0) problems.push("Add at least one item");
    if (parseMoney(shipping) === undefined)
      problems.push("Shipping must look like 5.99");
    setErrors(problems);
    if (problems.length > 0) return;
    create.mutate({
      customerId: customer!.id,
      warehouseId,
      shippingCents,
      items: lines.map((l) => ({
        variantId: l.variant.id,
        quantity: l.quantity,
      })),
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <PageHeader
        title="New order"
        description="A manual order, e.g. by phone. It starts as Pending; confirming it reserves the stock."
        actions={
          <Button type="submit" disabled={create.isPending}>
            {create.isPending && <Loader2Icon className="animate-spin" />}
            Create order
          </Button>
        }
      />
      <div className="grid max-w-4xl gap-4">
        <FormErrors messages={errors} />

        <Card>
          <CardHeader>
            <CardTitle>Customer and warehouse</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="customer-search">Customer</Label>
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
                    onClick={() => setCustomer(null)}
                  >
                    <XIcon />
                  </Button>
                </div>
              ) : (
                <SearchPicker<Customer>
                  id="customer-search"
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
              <Label htmlFor="warehouse">Ship from</Label>
              <NativeSelect
                id="warehouse"
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
              >
                <option value="">Choose a warehouse</option>
                {warehouses.data?.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} · {w.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Items</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <SearchPicker<VariantSearchResult>
              id="product-search"
              label="Add a product"
              placeholder="Add a product: SKU or name"
              queryKey="variant-search"
              search={async (text) =>
                (
                  await api<{ data: VariantSearchResult[] }>(
                    "/api/v1/products/variants/search",
                    { query: { q: text } }
                  )
                ).data
              }
              renderItem={(v) => (
                <div className="flex justify-between gap-2">
                  <span>
                    <span className="font-mono text-xs">{v.sku}</span>{" "}
                    {v.product.name} · {v.name}
                  </span>
                  <span className="whitespace-nowrap text-muted-foreground">
                    {formatMoney(v.priceCents)} · {v.available} available
                  </span>
                </div>
              )}
              onPick={addLine}
            />
            {lines.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No items yet. Search above to add one.
              </p>
            ) : (
              <ul className="grid gap-2">
                {lines.map((line) => (
                  <li
                    key={line.variant.id}
                    className="flex flex-wrap items-center gap-3 rounded-lg border p-2 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">
                        {line.variant.product.name} · {line.variant.name}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {line.variant.sku} ·{" "}
                        {formatMoney(line.variant.priceCents)} each
                      </div>
                    </div>
                    <Input
                      aria-label={`Quantity of ${line.variant.sku}`}
                      inputMode="numeric"
                      className="h-8 w-16 text-right"
                      value={line.quantity}
                      onChange={(e) => {
                        const quantity = Math.max(
                          1,
                          Number(e.target.value.replace(/\D/g, "")) || 1
                        );
                        setLines(
                          lines.map((l) =>
                            l === line ? { ...l, quantity } : l
                          )
                        );
                      }}
                    />
                    <span className="w-24 text-right tabular-nums">
                      {formatMoney(line.variant.priceCents * line.quantity)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${line.variant.sku}`}
                      onClick={() => setLines(lines.filter((l) => l !== line))}
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="ml-auto grid w-64 gap-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">{formatMoney(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="shipping"
                  className="font-normal text-muted-foreground"
                >
                  Shipping ($)
                </Label>
                <Input
                  id="shipping"
                  inputMode="decimal"
                  className="h-7 w-24 text-right"
                  placeholder="0.00"
                  value={shipping}
                  onChange={(e) => setShipping(e.target.value)}
                />
              </div>
              <div className="flex justify-between font-medium">
                <span>Total</span>
                <span className="tabular-nums">
                  {formatMoney(subtotal + shippingCents)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
