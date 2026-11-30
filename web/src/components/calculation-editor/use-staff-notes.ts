"use client";

import { useSyncExternalStore } from "react";
import { useSession } from "next-auth/react";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** «Скрыть комментарии» в таблице сотрудников — по пользователю, в localStorage. */
export function useStaffNotesHidden() {
  const { data: session } = useSession();
  const notesKey = `bsg-staff-notes:${session?.user?.id || "local"}`;
  const hidden = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(notesKey) === "1",
    () => false,
  );

  function toggle() {
    const next = window.localStorage.getItem(notesKey) !== "1";
    window.localStorage.setItem(notesKey, next ? "1" : "0");
    for (const listener of listeners) listener();
  }

  return { hidden, toggle };
}
