"use client";

import { useMutation } from "@tanstack/react-query";
import { Loader2Icon, PencilIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
import { ProductStatusBadge } from "@/components/product-status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { errorMessages } from "@/lib/field-errors";
import type { ProductDetail } from "@/lib/types";
import {
  ProductFields,
  productDraftToBody,
  type ProductDraft,
} from "../_components/product-fields";
import { useRefreshProduct } from "./use-product";

const toDraft = (p: ProductDetail): ProductDraft => ({
  name: p.name,
  brand: p.brand ?? "",
  description: p.description ?? "",
  status: p.status,
  categoryId: p.categoryId ?? "",
});

export function DetailsCard({
  product,
  canEdit,
}: {
  product: ProductDetail;
  canEdit: boolean;
}) {
  const refresh = useRefreshProduct(product.id);
  const [draft, setDraft] = useState<ProductDraft | null>(null); // null = not editing
  const [errors, setErrors] = useState<string[]>([]);

  const save = useMutation({
    mutationFn: (body: unknown) =>
      api(`/api/v1/products/${product.id}`, { method: "PATCH", body }),
    onSuccess: () => {
      toast.success("Product saved");
      setDraft(null);
      setErrors([]);
      refresh();
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Details</CardTitle>
        {canEdit && !draft && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDraft(toDraft(product))}
          >
            <PencilIcon /> Edit
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {draft ? (
          <div className="grid gap-4">
            <FormErrors messages={errors} />
            <ProductFields value={draft} onChange={setDraft} />
            <div className="flex gap-2">
              <Button
                disabled={save.isPending}
                onClick={() => save.mutate(productDraftToBody(draft))}
              >
                {save.isPending && <Loader2Icon className="animate-spin" />}
                Save
              </Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="mt-1">
                <ProductStatusBadge status={product.status} />
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Category</dt>
              <dd className="mt-1">{product.category?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Brand</dt>
              <dd className="mt-1">{product.brand ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Slug</dt>
              <dd className="mt-1 font-mono text-xs">{product.slug}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Description</dt>
              <dd className="mt-1 whitespace-pre-line">
                {product.description ?? "—"}
              </dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
