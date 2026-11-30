"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import {
  applyLayoutDensity,
  persistLayoutDensity,
  readStoredLayoutDensity,
  type LayoutDensity,
} from "@/lib/layout-density";
import { useMobileViewportLock } from "@/lib/mobile-viewport";

type LayoutDensityContextValue = {
  mode: LayoutDensity;
  showingDesktop: boolean;
  setMode: (mode: LayoutDensity) => void;
};

const LayoutDensityContext = createContext<LayoutDensityContextValue | null>(
  null,
);

const WIDE_MQ = "(min-width: 768px)";

const modeListeners = new Set<() => void>();
let modeOverride: LayoutDensity | null = null;

function subscribeMode(onChange: () => void) {
  modeListeners.add(onChange);
  return () => {
    modeListeners.delete(onChange);
  };
}

function readMode(): LayoutDensity {
  return modeOverride ?? readStoredLayoutDensity();
}

function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(WIDE_MQ);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function LayoutDensityProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const mode = useSyncExternalStore(
    subscribeMode,
    readMode,
    (): LayoutDensity => "auto",
  );
  const wide = useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE_MQ).matches,
    () => true,
  );
  useMobileViewportLock();

  useEffect(() => {
    applyLayoutDensity(readStoredLayoutDensity());
  }, []);

  const setMode = useCallback((next: LayoutDensity) => {
    modeOverride = next;
    persistLayoutDensity(next);
    modeListeners.forEach((listener) => listener());
  }, []);

  const showingDesktop = mode === "desktop" || (mode === "auto" && wide);

  const value = useMemo(
    () => ({ mode, showingDesktop, setMode }),
    [mode, showingDesktop, setMode],
  );

  return (
    <LayoutDensityContext.Provider value={value}>
      {children}
    </LayoutDensityContext.Provider>
  );
}

export function useLayoutDensity() {
  const ctx = useContext(LayoutDensityContext);
  if (!ctx) {
    throw new Error("useLayoutDensity must be used within LayoutDensityProvider");
  }
  return ctx;
}

/**
 * Мобильная раскладка активна. Для ветвления в JSX там, где CSS не хватает:
 * выбор между шитом и поповером, между карточками и таблицей.
 *
 * До гидратации возвращает false — на сервере ширины нет, и SSR-разметка
 * должна совпадать с десктопной, иначе React ругается на несоответствие.
 * Поэтому там, где важен первый кадр, ветку выбирают через CSS (md:hidden).
 */
export function useIsMobile() {
  return !useLayoutDensity().showingDesktop;
}
