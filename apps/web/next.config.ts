import type { NextConfig } from "next";

// Where the Express API runs. The browser never calls it directly: it calls /api/* on this
// same site, and Next.js forwards the request. Same origin means the refresh-token cookie is
// a first-party cookie and no CORS preflight is needed.
const apiUrl = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // The end-to-end tests build into their own folder, so they never touch the dev server's .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Every page is behind a login and its data is per-user and fetched in the browser,
  // so the pre-rendered-shell features (cacheComponents, partialPrefetching) are left off.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
