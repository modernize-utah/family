"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useState } from "react";
import { NativeShell } from "@/components/native-shell";
import { SecretRevealProvider } from "@/components/secret-reveal";
import { UnlockReset } from "@/components/unlock-reset";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <NativeShell />
        <UnlockReset>
          <SecretRevealProvider>{children}</SecretRevealProvider>
        </UnlockReset>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
