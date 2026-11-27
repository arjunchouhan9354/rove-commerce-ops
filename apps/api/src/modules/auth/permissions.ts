import { Role } from "../../generated/prisma/enums.js";

export const ROLES = Object.values(Role);

const EVERYONE = ROLES;

/**
 * The whole access policy in one table: permission → roles that have it.
 * Routes check permissions, never role names, so changing who can do what means editing only this file.
 * The frontend receives the caller's permissions at login and uses them only to hide buttons;
 * the API is the real check.
 */
export const PERMISSIONS = {
  "dashboard:view": EVERYONE,
  "products:read": EVERYONE,
  "products:write": ["ADMIN", "MANAGER"],
  "inventory:read": ["ADMIN", "MANAGER", "WAREHOUSE", "VIEWER"],
  "inventory:write": ["ADMIN", "MANAGER", "WAREHOUSE"],
  "orders:read": EVERYONE,
  "orders:manage": ["ADMIN", "MANAGER"], // create, confirm, cancel
  "orders:fulfil": ["ADMIN", "MANAGER", "WAREHOUSE"], // pack, ship, deliver
  "marketplaces:read": ["ADMIN", "MANAGER", "VIEWER"],
  "marketplaces:manage": ["ADMIN", "MANAGER"],
  "support:read": ["ADMIN", "MANAGER", "SUPPORT"],
  "support:write": ["ADMIN", "MANAGER", "SUPPORT"],
  "customers:read": ["ADMIN", "MANAGER", "SUPPORT", "VIEWER"],
  "activity:read": ["ADMIN", "MANAGER"],
  "users:manage": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function permissionsFor(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((permission) =>
    can(role, permission)
  );
}
