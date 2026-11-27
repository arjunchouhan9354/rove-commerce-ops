import { Badge } from "@/components/ui/badge";
import type { ProductStatus } from "@/lib/types";

const LABELS: Record<ProductStatus, string> = {
  ACTIVE: "Active",
  DRAFT: "Draft",
  ARCHIVED: "Archived",
};

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  if (status === "ACTIVE") {
    return (
      <Badge className="bg-success/15 text-success">{LABELS[status]}</Badge>
    );
  }
  return (
    <Badge variant={status === "DRAFT" ? "secondary" : "outline"}>
      {LABELS[status]}
    </Badge>
  );
}
