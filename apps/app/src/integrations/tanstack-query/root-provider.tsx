import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";

/** Provides the router's own QueryClient (see `createQueryClient`). */
export default function TanStackQueryProvider({ client, children }: { client: QueryClient; children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
