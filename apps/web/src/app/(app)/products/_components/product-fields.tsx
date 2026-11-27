"use client";

import { NativeSelect } from "@/components/native-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { titleCase } from "@/lib/format";
import { PRODUCT_STATUSES, type ProductStatus } from "@/lib/types";
import { useCategories } from "@/lib/use-categories";

export interface ProductDraft {
  name: string;
  brand: string;
  description: string;
  status: ProductStatus;
  categoryId: string;
}

export const EMPTY_PRODUCT: ProductDraft = {
  name: "",
  brand: "",
  description: "",
  status: "DRAFT",
  categoryId: "",
};

/** Empty text boxes become null, which the API stores as "not set". */
export function productDraftToBody(draft: ProductDraft) {
  return {
    name: draft.name,
    brand: draft.brand.trim() || null,
    description: draft.description.trim() || null,
    status: draft.status,
    categoryId: draft.categoryId || null,
  };
}

export function ProductFields({
  value,
  onChange,
}: {
  value: ProductDraft;
  onChange: (next: ProductDraft) => void;
}) {
  const categories = useCategories();
  const set = (patch: Partial<ProductDraft>) =>
    onChange({ ...value, ...patch });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="product-name">Name</Label>
        <Input
          id="product-name"
          value={value.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="product-brand">Brand</Label>
        <Input
          id="product-brand"
          value={value.brand}
          onChange={(e) => set({ brand: e.target.value })}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="product-category">Category</Label>
        <NativeSelect
          id="product-category"
          value={value.categoryId}
          onChange={(e) => set({ categoryId: e.target.value })}
        >
          <option value="">No category</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="product-status">Status</Label>
        <NativeSelect
          id="product-status"
          value={value.status}
          onChange={(e) => set({ status: e.target.value as ProductStatus })}
        >
          {PRODUCT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="product-description">Description</Label>
        <textarea
          id="product-description"
          rows={4}
          value={value.description}
          onChange={(e) => set({ description: e.target.value })}
          className="rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
    </div>
  );
}
