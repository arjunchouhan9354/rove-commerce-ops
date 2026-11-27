"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessages } from "@/lib/field-errors";
import type { ProductDetail } from "@/lib/types";
import {
  EMPTY_PRODUCT,
  ProductFields,
  productDraftToBody,
} from "../_components/product-fields";
import {
  EMPTY_VARIANT,
  draftToBody,
  type VariantDraft,
} from "../_components/variant-draft";
import { VariantFields } from "../_components/variant-fields";

export default function NewProductPage() {
  const { can } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [product, setProduct] = useState(EMPTY_PRODUCT);
  const [variants, setVariants] = useState<VariantDraft[]>([EMPTY_VARIANT]);
  const [errors, setErrors] = useState<string[]>([]);

  const create = useMutation({
    mutationFn: (body: unknown) =>
      api<{ data: ProductDetail }>("/api/v1/products", {
        method: "POST",
        body,
      }),
    onSuccess: ({ data }) => {
      toast.success(`Created ${data.name}`);
      queryClient.invalidateQueries({ queryKey: ["products"] });
      router.push(`/products/${data.id}`);
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  if (!can("products:write")) {
    return (
      <PageHeader
        title="New product"
        description="Your role can't create products."
      />
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const converted = variants.map((v, i) =>
      draftToBody(v, `Variant ${i + 1}`)
    );
    const problems = converted.flatMap((c) => (c.error ? [c.error] : []));
    setErrors(problems);
    if (problems.length > 0) return;
    create.mutate({
      ...productDraftToBody(product),
      variants: converted.map((c) => c.body),
    });
  }

  const updateVariant = (index: number, next: VariantDraft) =>
    setVariants(variants.map((v, i) => (i === index ? next : v)));

  return (
    <form onSubmit={handleSubmit} noValidate>
      <PageHeader
        title="New product"
        description="Add the product and at least one variant (the thing you actually stock and sell)."
        actions={
          <Button type="submit" disabled={create.isPending}>
            {create.isPending && <Loader2Icon className="animate-spin" />}
            Create product
          </Button>
        }
      />

      <div className="grid max-w-4xl gap-4">
        <FormErrors messages={errors} />

        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <ProductFields value={product} onChange={setProduct} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Variants</CardTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVariants([...variants, EMPTY_VARIANT])}
            >
              <PlusIcon /> Add variant
            </Button>
          </CardHeader>
          <CardContent className="grid gap-4">
            {variants.map((variant, index) => (
              <div key={index} className="rounded-lg border p-3">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-medium">
                    Variant {index + 1}
                  </span>
                  {variants.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove variant ${index + 1}`}
                      onClick={() =>
                        setVariants(variants.filter((_, i) => i !== index))
                      }
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
                <VariantFields
                  idPrefix={`variant-${index}`}
                  value={variant}
                  onChange={(next) => updateVariant(index, next)}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
