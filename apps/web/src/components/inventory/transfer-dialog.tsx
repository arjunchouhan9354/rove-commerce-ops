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
import type { StockTarget } from "./adjust-dialog";
import { useRefreshStock, useWarehouses } from "./use-inventory";

/** Moves available units from this row's warehouse to another one. */
export function TransferDialog({
  target,
  trigger,
}: {
  target: StockTarget;
  trigger: ReactElement;
}) {
  const refresh = useRefreshStock();
  const warehouses = useWarehouses();
  const destinations = (warehouses.data ?? []).filter(
    (w) => w.id !== target.warehouseId
  );

  const [open, setOpen] = useState(false);
  const [toWarehouseId, setToWarehouseId] = useState("");
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const save = useMutation({
    mutationFn: () =>
      api("/api/v1/inventory/transfers", {
        method: "POST",
        body: {
          variantId: target.variantId,
          fromWarehouseId: target.warehouseId,
          toWarehouseId,
          quantity: Number(amount),
        },
      }),
    onSuccess: () => {
      toast.success(`Moved ${amount} × ${target.sku}`);
      setOpen(false);
      refresh();
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const quantity = Number(amount);
    if (!toWarehouseId) return setErrors(["Pick a destination warehouse"]);
    if (!Number.isInteger(quantity) || quantity < 1)
      return setErrors(["Enter at least 1 unit"]);
    setErrors([]);
    save.mutate();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setToWarehouseId(destinations[0]?.id ?? "");
          setAmount("");
          setErrors([]);
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Transfer {target.sku}</DialogTitle>
            <DialogDescription>
              From {target.warehouseCode}: {target.available} available to move.
            </DialogDescription>
          </DialogHeader>
          <FormErrors messages={errors} />
          <div className="grid gap-1.5">
            <Label htmlFor="transfer-to">To warehouse</Label>
            <NativeSelect
              id="transfer-to"
              value={toWarehouseId}
              onChange={(e) => setToWarehouseId(e.target.value)}
            >
              {destinations.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} · {w.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="transfer-amount">Units</Label>
            <Input
              id="transfer-amount"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`1 – ${target.available}`}
            />
          </div>
          <DialogFooter>
            <Button
              type="submit"
              disabled={save.isPending || target.available < 1}
            >
              {save.isPending && <Loader2Icon className="animate-spin" />}
              Transfer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
