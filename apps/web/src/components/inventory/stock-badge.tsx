import { Badge } from "@/components/ui/badge";

/** "Out of stock" / "Low" / nothing, from available units and the alert threshold. */
export function StockBadge({
  available,
  threshold,
}: {
  available: number;
  threshold: number;
}) {
  if (available <= 0) return <Badge variant="destructive">Out of stock</Badge>;
  if (available < threshold) {
    return (
      <Badge className="bg-warning/20 text-amber-700 dark:text-warning">
        Low
      </Badge>
    );
  }
  return null;
}
