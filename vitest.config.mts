import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)), "server-only": fileURLToPath(new URL("./test/server-only.ts", import.meta.url)) } },
  test: { fileParallelism: false, environment: "node", setupFiles: ["fake-indexeddb/auto"], testTimeout: 60_000, hookTimeout: 60_000 }, // Atlas round trips plus scrypt can pass 5 s on a busy machine. Files run one at a time: the DB tests all share northstock_test.
});
