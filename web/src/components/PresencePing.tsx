"use client";

import { useEffect } from "react";

const PING_MS = 45_000;

/** Пока вкладка открыта, отмечает сотрудника в сети. Сам пульс в журнал не пишется. */
export function PresencePing() {
  useEffect(() => {
    let stopped = false;

    async function ping() {
      if (stopped || document.visibilityState === "hidden") return;
      await fetch("/api/me/presence", { method: "POST" }).catch(() => undefined);
    }

    void ping();
    const timer = setInterval(() => void ping(), PING_MS);
    function onVisible() {
      if (document.visibilityState === "visible") void ping();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return null;
}
