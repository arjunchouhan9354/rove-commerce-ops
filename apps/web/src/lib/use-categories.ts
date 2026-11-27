import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { CategoryNode } from "./types";

export interface CategoryOption {
  id: string;
  /** "Dash Cams / Front Dash Cams" */
  label: string;
}

/** Flattens the tree into select options that show the full path. */
function toOptions(nodes: CategoryNode[], prefix = ""): CategoryOption[] {
  return nodes.flatMap((node) => {
    const label = prefix ? `${prefix} / ${node.name}` : node.name;
    return [{ id: node.id, label }, ...toOptions(node.children, label)];
  });
}

/** Categories change rarely, so they're cached for 10 minutes. */
export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: () => api<{ data: CategoryNode[] }>("/api/v1/categories"),
    staleTime: 10 * 60_000,
    select: (response) => toOptions(response.data),
  });
}
