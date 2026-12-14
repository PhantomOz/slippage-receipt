import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // The receipt lived at "/" before the home page: keep shared ?wallet= links working.
  async redirects() {
    return [{ source: "/", has: [{ type: "query", key: "wallet" }], destination: "/receipt", permanent: false }];
  },
  partialPrefetching: true,
  reactCompiler: true,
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
