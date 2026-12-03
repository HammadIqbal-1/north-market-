import { randomUUID } from "node:crypto";
import { createSerwistRoute } from "@serwist/turbopack";

// New revision each build so the cached offline page refreshes on deploy.
const revision = randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    swSrc: "src/app/sw.ts",
    useNativeEsbuild: true,
    additionalPrecacheEntries: [{ url: "/offline", revision }],
  });
