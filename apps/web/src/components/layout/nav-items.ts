import {
  BellIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  LifeBuoyIcon,
  MonitorSmartphoneIcon,
  PackageIcon,
  ShoppingCartIcon,
  StoreIcon,
  UsersIcon,
  WarehouseIcon,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/types";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Hidden from users whose role doesn't have this permission. Omit = everyone. */
  permission?: Permission;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

/** The sidebar. New modules add their page here. */
export const NAV_SECTIONS: NavSection[] = [
  {
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboardIcon,
        permission: "dashboard:view",
      },
    ],
  },
  {
    title: "Sales",
    items: [
      {
        label: "Orders",
        href: "/orders",
        icon: ShoppingCartIcon,
        permission: "orders:read",
      },
      {
        label: "Marketplaces",
        href: "/marketplaces",
        icon: StoreIcon,
        permission: "marketplaces:read",
      },
      {
        label: "Support",
        href: "/support",
        icon: LifeBuoyIcon,
        permission: "support:read",
      },
    ],
  },
  {
    title: "Catalog",
    items: [
      {
        label: "Products",
        href: "/products",
        icon: PackageIcon,
        permission: "products:read",
      },
      {
        label: "Inventory",
        href: "/inventory",
        icon: WarehouseIcon,
        permission: "inventory:read",
      },
    ],
  },
  {
    title: "Insights",
    items: [
      {
        label: "Activity",
        href: "/activity",
        icon: HistoryIcon,
        permission: "activity:read",
      },
      { label: "Notifications", href: "/notifications", icon: BellIcon },
    ],
  },
  {
    title: "Settings",
    items: [
      {
        label: "Users",
        href: "/settings/users",
        icon: UsersIcon,
        permission: "users:manage",
      },
      {
        label: "My sessions",
        href: "/settings/sessions",
        icon: MonitorSmartphoneIcon,
      },
    ],
  },
];
