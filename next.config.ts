import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";
import pkg from "./package.json";

// ponytail: cacheComponents/partialPrefetching from the scaffold are off — the
// offline PWA is client-driven (Dexie), and Serwist's SW route targets the stable path.
const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default withSerwist(nextConfig);
