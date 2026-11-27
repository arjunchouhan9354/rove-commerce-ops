"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useState, type FormEvent } from "react";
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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";
import { errorMessages } from "@/lib/field-errors";
import type { OrderDetail, OrderStatus } from "@/lib/types";

const ACTION_LABELS: Record<OrderStatus, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirm order",
  PACKED: "Mark packed",
  SHIPPED: "Mark shipped",
  DELIVERED: "Mark delivered",
  CANCELLED: "Cancel order",
};

const DESCRIPTIONS: Partial<Record<OrderStatus, string>> = {
  CONFIRMED:
    "Reserves stock for every line. If any line is short, nothing is reserved.",
  SHIPPED: "Takes the reserved units out of the warehouse's on-hand stock.",
  CANCELLED: "Any reserved stock goes back to available.",
};

/**
 * The buttons come from the API (`nextActions`): the server decides what this user may do
 * next, using the same rules it enforces. The current `version` is sent with every change.
 */
export function StatusActions({ order }: { order: OrderDetail }) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<OrderStatus | null>(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const change = useMutation({
    mutationFn: (status: OrderStatus) =>
      api<{ data: OrderDetail }>(`/api/v1/orders/${order.id}/status`, {
        method: "POST",
        body: {
          status,
          version: order.version,
          trackingNumber: trackingNumber.trim() || null,
          cancelReason: cancelReason.trim() || null,
        },
      }),
    onSuccess: ({ data }) => {
      toast.success(`${data.orderNumber} is now ${data.status.toLowerCase()}`);
      queryClient.setQueryData(["order", order.id], { data });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      setDialog(null);
    },
    onError: (error) => {
      // Someone else changed the order: show them the latest version instead.
      if (error instanceof ApiError && error.code === "ORDER_CHANGED") {
        toast.warning(error.message);
        queryClient.invalidateQueries({ queryKey: ["order", order.id] });
        setDialog(null);
        return;
      }
      setErrors(errorMessages(error));
    },
  });

  if (order.nextActions.length === 0) return null;

  const open = (status: OrderStatus) => {
    setErrors([]);
    setTrackingNumber("");
    setCancelReason("");
    setDialog(status);
  };

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (dialog === "CANCELLED" && !cancelReason.trim()) {
      return setErrors(["Give a reason for cancelling"]);
    }
    if (dialog) change.mutate(dialog);
  }

  return (
    <>
      {order.nextActions.map((status) => (
        <Button
          key={status}
          variant={status === "CANCELLED" ? "outline" : "default"}
          onClick={() => open(status)}
        >
          {ACTION_LABELS[status]}
        </Button>
      ))}

      <Dialog
        open={dialog !== null}
        onOpenChange={(next) => !next && setDialog(null)}
      >
        <DialogContent>
          {dialog && (
            <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
              <DialogHeader>
                <DialogTitle>
                  {ACTION_LABELS[dialog]} {order.orderNumber}?
                </DialogTitle>
                {DESCRIPTIONS[dialog] && (
                  <DialogDescription>{DESCRIPTIONS[dialog]}</DialogDescription>
                )}
              </DialogHeader>
              <FormErrors messages={errors} />
              {dialog === "SHIPPED" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="tracking">Tracking number (optional)</Label>
                  <Input
                    id="tracking"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                  />
                </div>
              )}
              {dialog === "CANCELLED" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="cancel-reason">Reason</Label>
                  <Input
                    id="cancel-reason"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="e.g. Customer asked to cancel"
                  />
                </div>
              )}
              <DialogFooter>
                <Button
                  type="submit"
                  variant={dialog === "CANCELLED" ? "destructive" : "default"}
                  disabled={change.isPending}
                >
                  {change.isPending && <Loader2Icon className="animate-spin" />}
                  {ACTION_LABELS[dialog]}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
