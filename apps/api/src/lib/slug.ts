/** "Drivelens R2 4K Dash Cam" → "drivelens-r2-4k-dash-cam" */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // remove accents
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Returns `base`, or `base-2`, `base-3`... whichever isn't taken yet.
 * `isTaken` checks the database. (The UNIQUE index is still the final guard against races.)
 */
export async function uniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>
): Promise<string> {
  const root = base || "item";
  if (!(await isTaken(root))) return root;
  for (let n = 2; n < 100; n++) {
    const candidate = `${root}-${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  return `${root}-${Date.now()}`;
}
