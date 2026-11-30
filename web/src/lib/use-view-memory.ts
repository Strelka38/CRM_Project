"use client";

import {
  useCallback,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { hasViewMemory, readViewMemory, writeViewMemory } from "./view-memory";

/** useState, который возвращается после ухода с экрана, пока вкладку не обновили. */
export function useRememberedState<T>(
  key: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    if (hasViewMemory(key)) return readViewMemory<T>(key) as T;
    return typeof initial === "function" ? (initial as () => T)() : initial;
  });
  const [prevKey, setPrevKey] = useState(key);
  if (prevKey !== key) {
    setPrevKey(key);
    if (hasViewMemory(key)) setValue(readViewMemory<T>(key) as T);
  }

  const set = useCallback(
    (action: SetStateAction<T>) => {
      setValue((prev) => {
        const next =
          typeof action === "function"
            ? (action as (prev: T) => T)(prev)
            : action;
        writeViewMemory(key, next);
        return next;
      });
    },
    [key],
  );

  return [value, set];
}
