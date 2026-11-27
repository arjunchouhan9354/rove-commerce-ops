"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { VariantDraft } from "./variant-draft";

/** The inputs for one variant. Used on the "new product" page and in the variant dialog. */
export function VariantFields({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: VariantDraft;
  onChange: (next: VariantDraft) => void;
}) {
  const field = (
    key: keyof VariantDraft,
    label: string,
    props: Record<string, unknown> = {}
  ) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`${idPrefix}-${key}`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`${idPrefix}-${key}`}
        value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        {...props}
      />
    </div>
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {field("name", "Variant name", { placeholder: "Camera only" })}
      {field("sku", "SKU", {
        placeholder: "DL-R2-CAM",
        className: "font-mono uppercase",
      })}
      {field("optionName", "Option", { placeholder: "Bundle" })}
      {field("optionValue", "Option value", { placeholder: "Camera only" })}
      {field("price", "Price ($)", {
        inputMode: "decimal",
        placeholder: "119.99",
      })}
      {field("compareAt", "Compare-at price ($)", {
        inputMode: "decimal",
        placeholder: "Optional",
      })}
      {field("cost", "Cost ($)", {
        inputMode: "decimal",
        placeholder: "Optional",
      })}
    </div>
  );
}
