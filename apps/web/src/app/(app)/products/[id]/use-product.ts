import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ProductDetail } from "@/lib/types";

export const productKey = (id: string) => ["product", id] as const;

export function useProduct(id: string) {
  return useQuery({
    queryKey: productKey(id),
    queryFn: () => api<{ data: ProductDetail }>(`/api/v1/products/${id}`),
    select: (response) => response.data,
  });
}

/** After any change: reload this product AND the product list (names, prices, images changed). */
export function useRefreshProduct(id: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: productKey(id) });
    queryClient.invalidateQueries({ queryKey: ["products"] });
  };
}
