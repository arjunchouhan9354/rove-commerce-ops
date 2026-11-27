import { centsToInput, parseMoney } from "@/lib/money";
import type { Variant } from "@/lib/types";

/** A variant as typed into a form: every field is a string until we send it. */
export interface VariantDraft {
  sku: string;
  name: string;
  optionName: string;
  optionValue: string;
  price: string;
  compareAt: string;
  cost: string;
}

export const EMPTY_VARIANT: VariantDraft = {
  sku: "",
  name: "",
  optionName: "",
  optionValue: "",
  price: "",
  compareAt: "",
  cost: "",
};

export function draftFromVariant(variant: Variant): VariantDraft {
  const [optionName = "", optionValue = ""] =
    Object.entries(variant.attributes)[0] ?? [];
  return {
    sku: variant.sku,
    name: variant.name,
    optionName,
    optionValue,
    price: centsToInput(variant.priceCents),
    compareAt: centsToInput(variant.compareAtCents),
    cost: centsToInput(variant.costCents),
  };
}

/**
 * Converts a draft into the API's shape. Returns an error message instead when a price
 * isn't a valid amount (the API checks everything else and its messages are shown as-is).
 */
export function draftToBody(draft: VariantDraft, label: string) {
  const price = parseMoney(draft.price);
  const compareAt = parseMoney(draft.compareAt);
  const cost = parseMoney(draft.cost);
  if (price === null || price === undefined) {
    return { error: `${label}: enter a price like 19.99` };
  }
  if (compareAt === undefined || cost === undefined) {
    return { error: `${label}: prices must look like 19.99` };
  }
  const attributes =
    draft.optionName.trim() && draft.optionValue.trim()
      ? { [draft.optionName.trim()]: draft.optionValue.trim() }
      : {};
  return {
    body: {
      sku: draft.sku,
      name: draft.name,
      attributes,
      priceCents: price,
      compareAtCents: compareAt,
      costCents: cost,
    },
  };
}
