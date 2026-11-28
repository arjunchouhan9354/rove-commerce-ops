import type { Permission } from "@/lib/types";
import { NAV_SECTIONS } from "./nav-items";

/** Pages that need more than their section does (creating, not just reading). */
const EXTRA: { href: string; permission: Permission }[] = [
  { href: "/orders/new", permission: "orders:manage" },
  { href: "/products/new", permission: "products:write" },
  { href: "/support/new", permission: "support:write" },
];

const RULES = [...NAV_SECTIONS.flatMap((section) => section.items), ...EXTRA]
  .filter((rule) => rule.permission)
  // Most specific first, so /orders/new wins over /orders.
  .sort((a, b) => b.href.length - a.href.length);

/**
 * The permission a page needs, from the same list the sidebar uses, so the menu and the page
 * can't disagree. /support/123 needs what /support needs. undefined = any logged-in user.
 * (Only decides what to SHOW: the API checks every request itself.)
 */
export function requiredPermission(pathname: string): Permission | undefined {
  return RULES.find(
    (rule) => pathname === rule.href || pathname.startsWith(`${rule.href}/`)
  )?.permission;
}
