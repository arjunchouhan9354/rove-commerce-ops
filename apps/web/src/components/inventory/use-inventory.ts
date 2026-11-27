import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Warehouse } from "@/lib/types";

/** Warehouses barely change: cached for 10 minutes. */
export function useWarehouses() {
  return useQuery({
    queryKey: ["warehouses"],
    queryFn: () => api<{ data: Warehouse[] }>("/api/v1/inventory/warehouses"),
    staleTime: 10 * 60_000,
    select: (response) => response.data,
  });
}

/** After any stock change, everything that shows stock is out of date. */
export function useRefreshStock() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [
      "inventory",
      "inventory-summary",
      "variant-stock",
      "movements",
      "product",
    ]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}
