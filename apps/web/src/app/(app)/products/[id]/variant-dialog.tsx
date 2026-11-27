"use client";

import { useMutation } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useState, type FormEvent, type ReactElement } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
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
import { api } from "@/lib/api";
import { errorMessages } from "@/lib/field-errors";
import type { Variant } from "@/lib/types";
import {
  EMPTY_VARIANT,
  draftFromVariant,
  draftToBody,
} from "../_components/variant-draft";
import { VariantFields } from "../_components/variant-fields";
import { useRefreshProduct } from "./use-product";

/** Adds a variant (no `variant` given) or edits one. `trigger` is the button that opens it. */
export function VariantDialog({
  productId,
  variant,
  trigger,
}: {
  productId: string;
  variant?: Variant;
  trigger: ReactElement;
}) {
  const refresh = useRefreshProduct(productId);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(
    variant ? draftFromVariant(variant) : EMPTY_VARIANT
  );
  const [errors, setErrors] = useState<string[]>([]);

  const save = useMutation({
    mutationFn: (body: unknown) =>
      variant
        ? api(`/api/v1/products/${productId}/variants/${variant.id}`, {
            method: "PATCH",
            body,
          })
        : api(`/api/v1/products/${productId}/variants`, {
            method: "POST",
            body,
          }),
    onSuccess: () => {
      toast.success(variant ? "Variant saved" : "Variant added");
      setOpen(false);
      refresh();
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = draftToBody(draft, "Variant");
    if (result.error) return setErrors([result.error]);
    setErrors([]);
    save.mutate(result.body);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Opening starts from the variant's current values.
        if (next) {
          setDraft(variant ? draftFromVariant(variant) : EMPTY_VARIANT);
          setErrors([]);
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {variant ? `Edit ${variant.sku}` : "Add variant"}
            </DialogTitle>
            <DialogDescription>
              Changing the price sends it again to every marketplace listing
              that uses it.
            </DialogDescription>
          </DialogHeader>
          <FormErrors messages={errors} />
          <VariantFields
            idPrefix="dialog-variant"
            value={draft}
            onChange={setDraft}
          />
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2Icon className="animate-spin" />}
              {variant ? "Save variant" : "Add variant"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
