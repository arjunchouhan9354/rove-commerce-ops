"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, XIcon } from "lucide-react";
import { useState, type FormEvent, type ReactElement } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
import { NativeSelect } from "@/components/native-select";
import { SearchPicker } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { errorMessages } from "@/lib/field-errors";
import { centsToInput, formatMoney, parseMoney } from "@/lib/money";
import type {
  Listing,
  MarketplaceOverview,
  VariantSearchResult,
} from "@/lib/types";

/**
 * Creates a listing (no `listing` given) or edits one's overrides.
 * Empty fields mean "no override": the marketplace gets the normal price / real stock.
 */
export function ListingDialog({
  listing,
  marketplaces,
  trigger,
}: {
  listing?: Listing;
  marketplaces: MarketplaceOverview[];
  trigger: ReactElement;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [variant, setVariant] = useState<VariantSearchResult | null>(null);
  const [marketplaceId, setMarketplaceId] = useState("");
  const [price, setPrice] = useState("");
  const [buffer, setBuffer] = useState("0");
  const [fixedStock, setFixedStock] = useState("");
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  function reset() {
    setVariant(null);
    setMarketplaceId(marketplaces[0]?.id ?? "");
    setPrice(centsToInput(listing?.priceOverrideCents));
    setBuffer(String(listing?.stockBuffer ?? 0));
    setFixedStock(
      listing?.stockOverride === null || !listing
        ? ""
        : String(listing.stockOverride)
    );
    setActive(listing?.isActive ?? true);
    setErrors([]);
  }

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      listing
        ? api(`/api/v1/marketplaces/listings/${listing.id}`, {
            method: "PATCH",
            body,
          })
        : api("/api/v1/marketplaces/listings", { method: "POST", body }),
    onSuccess: () => {
      toast.success(
        listing ? "Listing saved, syncing now" : "Listed, syncing now"
      );
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["marketplaces"] });
      setOpen(false);
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const priceOverrideCents = parseMoney(price);
    const stockBuffer = Number(buffer);
    const stockOverride = fixedStock.trim() === "" ? null : Number(fixedStock);
    const problems: string[] = [];
    if (!listing && !variant) problems.push("Pick a product");
    if (priceOverrideCents === undefined)
      problems.push("Price must look like 19.99 (or leave it empty)");
    if (!Number.isInteger(stockBuffer) || stockBuffer < 0)
      problems.push("Buffer must be 0 or more");
    if (
      stockOverride !== null &&
      (!Number.isInteger(stockOverride) || stockOverride < 0)
    ) {
      problems.push("Fixed stock must be 0 or more (or empty)");
    }
    setErrors(problems);
    if (problems.length > 0) return;

    const overrides = { priceOverrideCents, stockBuffer, stockOverride };
    save.mutate(
      listing
        ? { ...overrides, isActive: active }
        : { ...overrides, variantId: variant!.id, marketplaceId }
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) reset();
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {listing
                ? `${listing.variant.sku} on ${listing.marketplace.name}`
                : "List a product on a marketplace"}
            </DialogTitle>
            <DialogDescription>
              Leave the price empty to use the product&apos;s normal price
              {listing ? ` (${formatMoney(listing.variant.priceCents)})` : ""}.
            </DialogDescription>
          </DialogHeader>
          <FormErrors messages={errors} />

          {!listing && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="listing-product">Product</Label>
                {variant ? (
                  <div className="flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-sm">
                    <span>
                      <span className="font-mono text-xs">{variant.sku}</span>{" "}
                      {variant.product.name}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Change product"
                      onClick={() => setVariant(null)}
                    >
                      <XIcon />
                    </Button>
                  </div>
                ) : (
                  <SearchPicker<VariantSearchResult>
                    id="listing-product"
                    label="Search products"
                    placeholder="SKU or product name"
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
                      <>
                        <span className="font-mono text-xs">{v.sku}</span>{" "}
                        {v.product.name} · {v.name}
                      </>
                    )}
                    onPick={setVariant}
                  />
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="listing-marketplace">Marketplace</Label>
                <NativeSelect
                  id="listing-marketplace"
                  value={marketplaceId}
                  onChange={(e) => setMarketplaceId(e.target.value)}
                >
                  {marketplaces.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="listing-price">Own price ($)</Label>
              <Input
                id="listing-price"
                inputMode="decimal"
                placeholder="Normal price"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="listing-buffer">Hold back units</Label>
              <Input
                id="listing-buffer"
                inputMode="numeric"
                value={buffer}
                onChange={(e) => setBuffer(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="listing-fixed">Fixed stock</Label>
              <Input
                id="listing-fixed"
                inputMode="numeric"
                placeholder="Real stock"
                value={fixedStock}
                onChange={(e) => setFixedStock(e.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            &quot;Hold back&quot; keeps a few units unsold on this marketplace,
            in case another channel sells them before the next sync. &quot;Fixed
            stock&quot; replaces the real number (0 pauses sales here).
          </p>
          {listing && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />
              Active on {listing.marketplace.name}
            </label>
          )}
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2Icon className="animate-spin" />}
              {listing ? "Save and sync" : "List and sync"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
