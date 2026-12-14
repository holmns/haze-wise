import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // hazewise.db sits at the repo root beside the notebooks; tracing from there ships it with the functions that read it
  outputFileTracingRoot: path.join(__dirname, ".."),
  outputFileTracingIncludes: {
    "/api/activity": ["../hazewise.db"],
    "/api/assess": ["../hazewise.db"],
    "/api/venues": ["../hazewise.db"],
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
