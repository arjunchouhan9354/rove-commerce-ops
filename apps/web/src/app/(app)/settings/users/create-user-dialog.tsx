"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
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
import { api, ApiError } from "@/lib/api";
import { titleCase } from "@/lib/format";
import { ROLES, type Role } from "@/lib/types";

const EMPTY = { email: "", name: "", role: "VIEWER" as Role, password: "" };

export function CreateUserDialog() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const createUser = useMutation({
    mutationFn: () => api("/api/v1/users", { method: "POST", body: form }),
    onSuccess: () => {
      toast.success(`Created ${form.email}`);
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setOpen(false);
      setForm(EMPTY);
    },
    onError: (error) => {
      // Show the API's validation messages next to the right field.
      if (error instanceof ApiError && error.details) {
        // A field can break several rules; show the first one (e.g. "too short" before "needs a number").
        const errors: Record<string, string> = {};
        for (const detail of error.details)
          errors[detail.field] ??= detail.message;
        setFieldErrors(errors);
      } else {
        toast.error(error.message);
      }
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFieldErrors({});
    createUser.mutate();
  }

  const field = (key: keyof typeof EMPTY) => ({
    id: `new-user-${key}`,
    value: form[key],
    "aria-invalid": Boolean(fieldErrors[key]) || undefined,
    onChange: (e: { target: { value: string } }) =>
      setForm({ ...form, [key]: e.target.value }),
  });
  const errorText = (key: string) =>
    fieldErrors[key] && (
      <p className="text-xs text-destructive">{fieldErrors[key]}</p>
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon /> Add user
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>
              They can log in right away with this password.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="new-user-name">Name</Label>
            <Input {...field("name")} />
            {errorText("name")}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="new-user-email">Email</Label>
            <Input type="email" {...field("email")} />
            {errorText("email")}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="new-user-role">Role</Label>
            <NativeSelect {...field("role")}>
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {titleCase(role)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="new-user-password">Password</Label>
            <Input
              type="password"
              autoComplete="new-password"
              {...field("password")}
            />
            {errorText("password") ?? (
              <p className="text-xs text-muted-foreground">
                At least 10 characters, with a letter and a number.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={createUser.isPending}>
              {createUser.isPending && <Loader2Icon className="animate-spin" />}
              Create user
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
