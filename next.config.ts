import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev indicator sits over the mobile bottom nav at 375 px.
  devIndicators: false,
  // The service worker must never be served stale, or users get stuck on an old version.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  // cacheComponents is off: almost every route reads the auth session, so prerendering buys little.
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
