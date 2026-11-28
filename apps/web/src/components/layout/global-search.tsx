"use client";

import { useQuery } from "@tanstack/react-query";
import { BoxIcon, SearchIcon, ShoppingCartIcon, UserIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { cn } from "@/lib/utils";
import type { SearchResults } from "@/lib/types";

interface Hit {
  key: string;
  href: string;
  icon: ReactNode;
  title: ReactNode;
  detail: ReactNode;
}

/** Turns the API's groups into one list (so the arrow keys can move through all of it). */
function toGroups(data: SearchResults) {
  const groups: { label: string; hits: Hit[] }[] = [];
  if (data.products?.length)
    groups.push({
      label: "Products",
      hits: data.products.map((p) => ({
        key: `p-${p.id}`,
        href: `/products/${p.id}`,
        icon: <BoxIcon />,
        title: p.name,
        detail: `${p.variantCount} variant${p.variantCount === 1 ? "" : "s"}`,
      })),
    });
  if (data.orders?.length)
    groups.push({
      label: "Orders",
      hits: data.orders.map((o) => ({
        key: `o-${o.id}`,
        href: `/orders/${o.id}`,
        icon: <ShoppingCartIcon />,
        title: (
          <span className="flex items-center gap-2">
            {o.orderNumber} <OrderStatusBadge status={o.status} />
          </span>
        ),
        detail: `${o.customerName} · ${formatMoney(o.totalCents)}`,
      })),
    });
  if (data.customers?.length)
    groups.push({
      label: "Customers",
      hits: data.customers.map((c) => ({
        key: `c-${c.id}`,
        // No customer page: show their orders instead.
        href: `/orders?search=${encodeURIComponent(c.email)}`,
        icon: <UserIcon />,
        title: c.name,
        detail: `${c.email} · ${c.orderCount} order${c.orderCount === 1 ? "" : "s"}`,
      })),
    });
  return groups;
}

/**
 * The header search: products, orders and customers in one box. Opens with Ctrl+K (⌘K on a Mac).
 * The API only searches the groups the user may read.
 */
export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebouncedValue(text.trim());

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault(); // otherwise the browser focuses its own address bar search
        setOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const results = useQuery({
    queryKey: ["search", debounced],
    queryFn: () =>
      api<{ data: SearchResults }>("/api/v1/search", {
        query: { q: debounced },
      }).then((res) => res.data),
    enabled: open && debounced.length >= 2,
    staleTime: 30_000,
  });
  const groups = results.data ? toGroups(results.data) : [];
  const hits = groups.flatMap((g) => g.hits);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      setText("");
      setActive(0);
    }
  }

  function go(hit: Hit | undefined) {
    if (!hit) return;
    changeOpen(false);
    router.push(hit.href);
  }

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(hits[active]);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 w-full max-w-72 items-center gap-2 rounded-lg border bg-background px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <SearchIcon className="size-4" />
        <span className="flex-1 text-left">Search…</span>
        <kbd className="hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">
          Ctrl K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent
          className="top-[15%] translate-y-0 gap-0 p-0 sm:max-w-lg"
          initialFocus={inputRef}
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          <div className="flex items-center gap-2 border-b px-3">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setActive(0);
              }}
              onKeyDown={onInputKeyDown}
              placeholder="Products, SKUs, order numbers, customers…"
              aria-label="Search"
              aria-controls="global-search-results"
              aria-activedescendant={
                hits[active] ? `hit-${hits[active].key}` : undefined
              }
              autoComplete="off"
              className="h-11 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>

          <div
            id="global-search-results"
            role="listbox"
            aria-label="Results"
            className="max-h-96 overflow-y-auto p-1"
          >
            {debounced.length < 2 ? (
              <Message>Type at least 2 characters.</Message>
            ) : results.isPending ? (
              <Message>Searching…</Message>
            ) : results.isError ? (
              <Message>Search failed. {results.error.message}</Message>
            ) : hits.length === 0 ? (
              <Message>No matches for “{debounced}”.</Message>
            ) : (
              groups.map((group) => (
                <div key={group.label} role="group" aria-label={group.label}>
                  <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                    {group.label}
                  </p>
                  {group.hits.map((hit) => {
                    const index = hits.indexOf(hit);
                    return (
                      <div
                        key={hit.key}
                        id={`hit-${hit.key}`}
                        role="option"
                        aria-selected={index === active}
                        onMouseMove={() => setActive(index)}
                        onClick={() => go(hit)}
                        className={cn(
                          "flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 [&_svg]:size-4 [&_svg]:text-muted-foreground",
                          index === active && "bg-muted"
                        )}
                      >
                        {hit.icon}
                        <div className="min-w-0">
                          <div className="truncate text-sm">{hit.title}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {hit.detail}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p className="px-2 py-6 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}
