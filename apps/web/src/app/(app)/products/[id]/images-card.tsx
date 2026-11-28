"use client";

import { useMutation } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ImagePlusIcon,
  Loader2Icon,
  Trash2Icon,
} from "lucide-react";
import Image from "next/image";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { ProductDetail } from "@/lib/types";
import { useRefreshProduct } from "./use-product";
import { useConfirm } from "@/components/confirm-dialog";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = "image/jpeg,image/png,image/webp";

export function ImagesCard({
  product,
  canEdit,
}: {
  product: ProductDetail;
  canEdit: boolean;
}) {
  const refresh = useRefreshProduct(product.id);
  const fileInput = useRef<HTMLInputElement>(null);
  const base = `/api/v1/products/${product.id}/media`;

  const confirm = useConfirm();
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api(base, { method: "POST", body: form });
    },
    onSuccess: () => {
      toast.success("Image uploaded");
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: (mediaId: string) =>
      api(`${base}/${mediaId}`, { method: "DELETE" }),
    onSuccess: refresh,
    onError: (error) => toast.error(error.message),
  });

  const reorder = useMutation({
    mutationFn: (mediaIds: string[]) =>
      api(`${base}/order`, { method: "PUT", body: { mediaIds } }),
    onSuccess: refresh,
    onError: (error) => toast.error(error.message),
  });

  /** Swap an image with its neighbour (-1 = left, +1 = right) and save the new order. */
  function move(index: number, direction: -1 | 1) {
    const ids = product.media.map((m) => m.id);
    const target = index + direction;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate(ids);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Images</CardTitle>
        {canEdit && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept={ACCEPTED}
              className="sr-only"
              aria-label="Choose an image to upload"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ""; // allow picking the same file again
                if (!file) return;
                // Quick checks for a friendly message; the API checks the real file type too.
                if (file.size > MAX_BYTES)
                  return void toast.error("Images must be 5 MB or smaller");
                upload.mutate(file);
              }}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={upload.isPending}
              onClick={() => fileInput.current?.click()}
            >
              {upload.isPending ? (
                <Loader2Icon className="animate-spin" />
              ) : (
                <ImagePlusIcon />
              )}
              Upload image
            </Button>
          </>
        )}
      </CardHeader>
      <CardContent>
        {product.media.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No images yet. JPEG, PNG or WebP, up to 5 MB.
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {product.media.map((media, index) => (
              <li
                key={media.id}
                className="group relative overflow-hidden rounded-lg border"
              >
                <Image
                  src={media.url}
                  alt={media.alt ?? product.name}
                  width={300}
                  height={300}
                  unoptimized
                  className="aspect-square w-full object-cover"
                />
                {index === 0 && (
                  <span className="absolute top-1.5 left-1.5 rounded bg-background/90 px-1.5 py-0.5 text-xs font-medium">
                    Main
                  </span>
                )}
                {canEdit && (
                  <div className="absolute inset-x-0 bottom-0 flex justify-between bg-background/90 p-1">
                    <div className="flex">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Move left"
                        disabled={index === 0 || reorder.isPending}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowLeftIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Move right"
                        disabled={
                          index === product.media.length - 1 ||
                          reorder.isPending
                        }
                        onClick={() => move(index, 1)}
                      >
                        <ArrowRightIcon />
                      </Button>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete image"
                      disabled={remove.isPending}
                      onClick={async () => {
                        const ok = await confirm({
                          title: "Delete this image?",
                          description:
                            "It's removed from the product and from storage. This can't be undone.",
                          confirmLabel: "Delete image",
                          destructive: true,
                        });
                        if (ok) remove.mutate(media.id);
                      }}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
