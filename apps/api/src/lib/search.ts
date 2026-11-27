/**
 * A case-insensitive "contains" filter for Prisma (it becomes ILIKE '%text%', which the
 * pg_trgm indexes answer). Prisma does NOT escape LIKE wildcards, so without this a search for
 * "%" or "_" would match everything. We escape them (and the escape character itself).
 */
export function containsText(text: string) {
  return {
    contains: text.replace(/[\\%_]/g, "\\$&"),
    mode: "insensitive",
  } as const;
}
