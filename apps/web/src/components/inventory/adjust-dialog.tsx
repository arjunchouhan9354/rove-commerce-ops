"use client";

import { useMutation } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useState, type FormEvent, type ReactElement } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
import { NativeSelect } from "@/components/native-select";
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
import { useRefreshStock } from "./use-inventory";

const REASONS = [
  { value: "RECEIVED", label: "Received goods", sign: 1 },
  { value: "RETURNED", label: "Customer return", sign: 1 },
  { value: "COUNT_CORRECTION", label: "Stock count correction", sign: 0 },
  { value: "DAMAGED", label: "Damaged", sign: -1 },
  { value: "LOST", label: "Lost", sign: -1 },
  { value: "OTHER", label: "Other", sign: 0 },
];

export interface StockTarget {
  variantId: string;
  sku: string;
  warehouseId: string;
  warehouseCode: string;
  onHand: number;
  available: number;
}

/**
 * Add or remove units. "Received" and "Returned" add, "Damaged" and "Lost" remove, so the
 * user types a plain number. A count correction can go either way (type -3 to remove).
 */
export function AdjustDialog({
  target,
  trigger,
}: {
  target: StockTarget;
  trigger: ReactElement;
}) {
  const refresh = useRefreshStock();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("RECEIVED");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const sign = REASONS.find((r) => r.value === reason)?.sign ?? 0;
  const parsed = Number(amount);
  const quantity = sign === 0 ? parsed : sign * Math.abs(parsed);
  const valid =
    amount.trim() !== "" && Number.isInteger(parsed) && parsed !== 0;

  const save = useMutation({
    mutationFn: () =>
      api("/api/v1/inventory/adjustments", {
        method: "POST",
        body: {
          variantId: target.variantId,
          warehouseId: target.warehouseId,
          quantity,
          reason,
          note: note.trim() || null,
        },
      }),
    onSuccess: () => {
      toast.success(
        `Stock updated for ${target.sku} at ${target.warehouseCode}`
      );
      setOpen(false);
      refresh();
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return setErrors(["Enter a whole number of units (not 0)"]);
    setErrors([]);
    save.mutate();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setReason("RECEIVED");
          setAmount("");
          setNote("");
          setErrors([]);
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              Adjust {target.sku} at {target.warehouseCode}
            </DialogTitle>
            <DialogDescription>
              {target.onHand} on hand, {target.available} available. Units
              reserved for orders can&apos;t be removed.
            </DialogDescription>
          </DialogHeader>
          <FormErrors messages={errors} />
          <div className="grid gap-1.5">
            <Label htmlFor="adjust-reason">Reason</Label>
            <NativeSelect
              id="adjust-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="adjust-amount">
              {sign > 0
                ? "Units to add"
                : sign < 0
                  ? "Units to remove"
                  : "Change (use - to remove)"}
            </Label>
            <Input
              id="adjust-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={sign === 0 ? "e.g. -3 or 5" : "e.g. 10"}
            />
            {valid && (
              <p className="text-xs text-muted-foreground">
                On hand will be {target.onHand + quantity}.
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="adjust-note">Note (optional)</Label>
            <Input
              id="adjust-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2Icon className="animate-spin" />}
              Save adjustment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
