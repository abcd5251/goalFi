import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

/**
 * Render inside a react-query provider, the way the app does.
 *
 * Components that read on-chain state — or invalidate it, as the withdraw sheet does for
 * the veGOAL auto-unlock — need a QueryClient in context. Retries are off so a failing
 * query surfaces immediately instead of stalling the test.
 */
export function renderWithClient(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}
