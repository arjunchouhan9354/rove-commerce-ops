"use client";

import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ActivityList } from "@/components/activity-list";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { DetailsCard } from "./details-card";
import { ImagesCard } from "./images-card";
import { useProduct } from "./use-product";
import { VariantsCard } from "./variants-card";

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const product = useProduct(id);
  const canEdit = can("products:write");

  const backLink = (
    <Link
      href="/products"
      className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeftIcon className="size-4" /> Products
    </Link>
  );

  if (product.isPending) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (product.isError) {
    const notFound =
      product.error instanceof ApiError && product.error.status === 404;
    return (
      <>
        {backLink}
        <PageHeader
          title={notFound ? "Product not found" : "Couldn't load this product"}
          description={
            notFound
              ? "It may have been deleted, or the link is wrong."
              : product.error.message
          }
        />
      </>
    );
  }

  const data = product.data;
  return (
    <>
      {backLink}
      <PageHeader title={data.name} description={data.brand ?? undefined} />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid content-start gap-4 xl:col-span-2">
          <DetailsCard product={data} canEdit={canEdit} />
          <VariantsCard product={data} canEdit={canEdit} />
          <ImagesCard product={data} canEdit={canEdit} />
        </div>
        <Card className="content-start">
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            <ActivityList entries={data.activity} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
