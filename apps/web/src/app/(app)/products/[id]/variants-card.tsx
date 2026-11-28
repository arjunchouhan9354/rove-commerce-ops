"use client";

import { useMutation } from "@tanstack/react-query";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import type { ProductDetail } from "@/lib/types";
import { useRefreshProduct } from "./use-product";
import { VariantDialog } from "./variant-dialog";
import { useConfirm } from "@/components/confirm-dialog";

export function VariantsCard({
  product,
  canEdit,
}: {
  product: ProductDetail;
  canEdit: boolean;
}) {
  const refresh = useRefreshProduct(product.id);

  const confirm = useConfirm();
  const remove = useMutation({
    mutationFn: (variantId: string) =>
      api(`/api/v1/products/${product.id}/variants/${variantId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Variant deleted");
      refresh();
    },
    // e.g. "This variant has orders, so it can't be deleted. Archive the product instead."
    onError: (error) => toast.error(error.message),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Variants ({product.variants.length})</CardTitle>
        {canEdit && (
          <VariantDialog
            productId={product.id}
            trigger={
              <Button variant="outline" size="sm">
                <PlusIcon /> Add variant
              </Button>
            }
          />
        )}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Variant</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Available</TableHead>
              <TableHead className="hidden text-right sm:table-cell">
                On hand
              </TableHead>
              <TableHead className="hidden text-right md:table-cell">
                Listings
              </TableHead>
              {canEdit && <TableHead className="w-20" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {product.variants.map((variant) => (
              <TableRow key={variant.id}>
                <TableCell>
                  <div className="font-medium">{variant.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {Object.entries(variant.attributes)
                      .map(([key, value]) => `${key}: ${value}`)
                      .join(" · ") || "No options"}
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {variant.sku}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(variant.priceCents)}
                  {variant.compareAtCents && (
                    <div className="text-xs text-muted-foreground line-through">
                      {formatMoney(variant.compareAtCents)}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Link
                    href={`/inventory/${variant.id}`}
                    className="underline-offset-4 hover:underline"
                    title="Stock by warehouse"
                  >
                    {variant.stock.available}
                  </Link>
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {variant.stock.onHand}
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  {variant.listingCount}
                </TableCell>
                {canEdit && (
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <VariantDialog
                        productId={product.id}
                        variant={variant}
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${variant.sku}`}
                          >
                            <PencilIcon />
                          </Button>
                        }
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${variant.sku}`}
                        disabled={remove.isPending}
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Delete variant ${variant.sku}?`,
                            description:
                              "Its stock records and marketplace listings go too. Not possible once it has orders.",
                            confirmLabel: "Delete variant",
                            destructive: true,
                          });
                          if (ok) remove.mutate(variant.id);
                        }}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
