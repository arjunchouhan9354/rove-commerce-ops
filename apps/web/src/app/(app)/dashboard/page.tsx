"use client";

import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/lib/auth";

export default function DashboardPage() {
  const user = useCurrentUser();
  return (
    <PageHeader
      title={`Welcome, ${user.name.split(" ")[0]}`}
      description="KPIs, charts and live updates appear here once the order and inventory modules are in."
    />
  );
}
