"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** false на сервере и при гидрации, true после — без setState в эффекте. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
