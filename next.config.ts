import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

// ponytail: cacheComponents/partialPrefetching from the scaffold are off — the
// offline PWA is client-driven (Dexie), and Serwist's SW route targets the stable path.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default withSerwist(nextConfig);
