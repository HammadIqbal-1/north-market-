"use client";

import { SerwistProvider } from "@serwist/turbopack/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  // Local-first: Dexie is the source of truth, so queries must run offline.
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { networkMode: "offlineFirst", staleTime: 30_000 } } }),
  );
  return (
    // reloadOnOnline off: the library's default reloads the whole page whenever the connection returns, which would wipe a form
    // someone is filling in. useSync and the status pill already react to "online" themselves.
    <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV !== "production"} reloadOnOnline={false}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </SerwistProvider>
  );
}
