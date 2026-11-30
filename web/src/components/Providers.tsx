"use client";

import { SessionProvider } from "next-auth/react";
import { LayoutDensityProvider } from "@/components/LayoutDensityProvider";
import { StandaloneNavGuard } from "@/components/StandaloneNavGuard";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ConfirmProvider } from "@/components/ui/ConfirmProvider";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider>
        <LayoutDensityProvider>
          <ConfirmProvider>
            <StandaloneNavGuard />
            {children}
          </ConfirmProvider>
        </LayoutDensityProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
