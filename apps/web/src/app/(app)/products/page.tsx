"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ImageIcon, PlusIcon, SearchIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { ProductStatusBadge } from "@/components/product-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRelative, titleCase } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import {
  PRODUCT_STATUSES,
  type Paged,
  type ProductListItem,
  type ProductStatus,
} from "@/lib/types";
import { useCategories } from "@/lib/use-categories";
import { useDebouncedValue } from "@/lib/use-debounced-value";

const SORT_OPTIONS = [
  { value: "-updatedAt", label: "Recently updated" },
  { value: "-createdAt", label: "Newest" },
  { value: "name", label: "Name A–Z" },
  { value: "-name", label: "Name Z–A" },
];

function priceRange(product: ProductListItem) {
  if (product.minPriceCents === product.maxPriceCents)
    return formatMoney(product.minPriceCents);
  return `${formatMoney(product.minPriceCents)} – ${formatMoney(product.maxPriceCents)}`;
}

export default function ProductsPage() {
  const { can } = useAuth();
  const categories = useCategories();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ProductStatus | "">("");
  const [categoryId, setCategoryId] = useState("");
  const [sort, setSort] = useState("-updatedAt");
  const debouncedSearch = useDebouncedValue(search);

  const filters = {
    page,
    pageSize: 20,
    search: debouncedSearch,
    status,
    categoryId,
    sort,
  };
  const products = useQuery({
    queryKey: ["products", filters],
    queryFn: () =>
      api<Paged<ProductListItem>>("/api/v1/products", { query: filters }),
    placeholderData: keepPreviousData,
  });

  // Any filter change goes back to page 1.
  const onFilter =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything you sell, with its variants, prices and images."
        actions={
          can("products:write") && (
            // A real link (it navigates), styled like a button.
            <Link href="/products/new" className={buttonVariants()}>
              <PlusIcon /> New product
            </Link>
          )
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Search products"
            placeholder="Search name, brand or SKU"
            className="pl-8"
            value={search}
            onChange={(e) => onFilter(setSearch)(e.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="Filter by category"
          value={categoryId}
          onChange={(e) => onFilter(setCategoryId)(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by status"
          value={status}
          onChange={(e) =>
            onFilter(setStatus)(e.target.value as ProductStatus | "")
          }
        >
          <option value="">All statuses</option>
          {PRODUCT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Sort"
          value={sort}
          onChange={(e) => onFilter(setSort)(e.target.value)}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-14" />
              <TableHead>Product</TableHead>
              <TableHead className="hidden md:table-cell">Category</TableHead>
              <TableHead>Price</TableHead>
              <TableHead className="hidden sm:table-cell">Variants</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.isPending &&
              Array.from({ length: 8 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7}>
                    <Skeleton className="h-10 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {products.isError && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-destructive"
                >
                  Couldn&apos;t load products: {products.error.message}
                </TableCell>
              </TableRow>
            )}
            {products.data?.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-muted-foreground"
                >
                  No products match these filters.
                </TableCell>
              </TableRow>
            )}
            {products.data?.data.map((product) => (
              <TableRow key={product.id} className="relative">
                <TableCell>
                  {product.image ? (
                    <Image
                      src={product.image.url}
                      alt={product.image.alt ?? product.name}
                      width={40}
                      height={40}
                      unoptimized
                      className="size-10 rounded-md border object-cover"
                    />
                  ) : (
                    <div className="flex size-10 items-center justify-center rounded-md border bg-muted">
                      <ImageIcon className="size-4 text-muted-foreground" />
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  {/* The link covers the whole row (see "after:" classes), so the row is clickable. */}
                  <Link
                    href={`/products/${product.id}`}
                    className="font-medium hover:underline after:absolute after:inset-0"
                  >
                    {product.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {product.brand ?? "No brand"}
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {product.category?.name ?? "—"}
                </TableCell>
                <TableCell className="tabular-nums">
                  {priceRange(product)}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {product.variantCount}
                </TableCell>
                <TableCell>
                  <ProductStatusBadge status={product.status} />
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatRelative(product.updatedAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {products.data && (
        <Pagination meta={products.data.meta} onPageChange={setPage} />
      )}
    </>
  );
}
