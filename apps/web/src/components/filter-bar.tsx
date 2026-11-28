import { SearchIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";

/**
 * The row of filters above every list (search box first, then selects). It wraps on small
 * screens, where the search box takes the full width.
 */
export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">{children}</div>
  );
}

/** A text input with a search icon. Takes the same props as <Input>. */
export function SearchInput(props: ComponentProps<typeof Input>) {
  return (
    <div className="relative w-full sm:w-72">
      <SearchIcon className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
      <Input type="search" autoComplete="off" {...props} className="pl-8" />
    </div>
  );
}
