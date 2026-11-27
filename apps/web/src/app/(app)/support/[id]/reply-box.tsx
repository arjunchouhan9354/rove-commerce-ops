"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, PaperclipIcon, XIcon } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FormErrors } from "@/components/form-errors";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { errorMessages } from "@/lib/field-errors";
import type { TicketDetail } from "@/lib/types";

const MAX_FILES = 3;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf,text/plain";

type Kind = "reply" | "note" | "customer";

const KIND_LABELS: Record<Kind, string> = {
  reply: "Reply to customer",
  note: "Internal note",
  customer: "Log customer message",
};

export function ReplyBox({ ticketId }: { ticketId: string }) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("reply");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  // The message is passed in as `sent`, so the success handler talks about what was actually
  // sent, not whatever the box shows by the time the upload finishes.
  const send = useMutation({
    mutationFn: (sent: { kind: Kind; body: string; files: File[] }) => {
      // multipart/form-data, because it can carry files.
      const form = new FormData();
      form.append("body", sent.body);
      form.append("isInternal", String(sent.kind === "note"));
      form.append("fromCustomer", String(sent.kind === "customer"));
      for (const file of sent.files) form.append("files", file);
      return api<{ data: TicketDetail }>(
        `/api/v1/support/tickets/${ticketId}/messages`,
        { method: "POST", body: form }
      );
    },
    onSuccess: ({ data }, sent) => {
      queryClient.setQueryData(["ticket", ticketId], { data });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      setBody("");
      setFiles([]);
      setErrors([]);
      toast.success(sent.kind === "note" ? "Note added" : "Message added");
    },
    onError: (error) => setErrors(errorMessages(error)),
  });

  function addFiles(list: FileList | null) {
    const picked = [...(list ?? [])];
    const tooBig = picked.find((f) => f.size > MAX_BYTES);
    if (tooBig) return setErrors([`${tooBig.name} is larger than 5 MB`]);
    const next = [...files, ...picked].slice(0, MAX_FILES);
    if (files.length + picked.length > MAX_FILES)
      toast.warning(`Only ${MAX_FILES} files per message`);
    setFiles(next);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) return setErrors(["Write a message"]);
    send.mutate({ kind, body, files });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`grid gap-2 rounded-lg border p-3 ${kind === "note" ? "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30" : ""}`}
      noValidate
    >
      {/* Everything is locked while sending: otherwise text typed meanwhile would be wiped
          when the earlier message finishes and the box is cleared. */}
      <fieldset disabled={send.isPending} className="grid min-w-0 gap-2">
        <div
          className="flex flex-wrap gap-1"
          role="radiogroup"
          aria-label="Message type"
        >
          {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
            <Button
              key={k}
              type="button"
              size="xs"
              role="radio"
              aria-checked={kind === k}
              variant={kind === k ? "default" : "outline"}
              onClick={() => setKind(k)}
            >
              {KIND_LABELS[k]}
            </Button>
          ))}
        </div>
        <FormErrors messages={errors} />
        <textarea
          aria-label={KIND_LABELS[kind]}
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            kind === "note" ? "Only staff will see this" : "Write a message"
          }
          className="rounded-lg border border-input bg-background px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {files.map((file, i) => (
              <li
                key={`${file.name}-${i}`}
                className="flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 text-xs"
              >
                {file.name}
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                >
                  <XIcon className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between gap-2">
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            aria-label="Attach files"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={files.length >= MAX_FILES}
            onClick={() => fileInput.current?.click()}
          >
            <PaperclipIcon /> Attach ({files.length}/{MAX_FILES})
          </Button>
          <Button type="submit" disabled={send.isPending}>
            {send.isPending && <Loader2Icon className="animate-spin" />}
            {kind === "note" ? "Add note" : "Send"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
