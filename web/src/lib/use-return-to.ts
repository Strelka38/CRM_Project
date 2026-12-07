"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  armReturn,
  getReturnFrames,
  getServerReturnFrames,
  resolveReturnTarget,
  subscribeReturnTrail,
} from "./return-trail";

/** Кнопка «назад»: экран, с которого открыли текущий, иначе канонический адрес. */
export function useReturnTo(canonical: { href: string; label: string }) {
  const router = useRouter();
  const frames = useSyncExternalStore(
    subscribeReturnTrail,
    getReturnFrames,
    getServerReturnFrames,
  );
  const target = resolveReturnTarget(frames, canonical);
  const href = canonical.href;
  const go = useCallback(() => {
    router.push(armReturn(href), { scroll: false });
  }, [router, href]);
  return { href: target.href, label: target.label, go };
}
