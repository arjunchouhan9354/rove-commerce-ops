"use client";

import { useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/lib/use-debounced-value";

/**
 * A search box with a result list: type, then click a result.
 * Used to pick a customer or a product for an order. `search` calls the API.
 */
export function SearchPicker<T extends { id: string }>({
  id,
  label,
  placeholder,
  queryKey,
  search,
  renderItem,
  onPick,
}: {
  id: string;
  label: string;
  placeholder: string;
  queryKey: string;
  search: (text: string) => Promise<T[]>;
  renderItem: (item: T) => ReactNode;
  onPick: (item: T) => void;
}) {
  const [text, setText] = useState("");
  const debounced = useDebouncedValue(text.trim());
  const results = useQuery({
    queryKey: [queryKey, debounced],
    queryFn: () => search(debounced),
    enabled: debounced.length >= 2, // don't search on one letter
  });

  return (
    <div className="relative">
      <SearchIcon className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
      <Input
        id={id}
        aria-label={label}
        placeholder={placeholder}
        className="pl-8"
        value={text}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
      />
      {debounced.length >= 2 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-md">
          {results.isPending && (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">
              Searching…
            </li>
          )}
          {results.data?.length === 0 && (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">
              No matches
            </li>
          )}
          {results.data?.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                onClick={() => {
                  onPick(item);
                  setText("");
                }}
              >
                {renderItem(item)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
