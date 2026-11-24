"use client";

import {
  useCallback,
  useLayoutEffect,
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
  const [value, setValue] = useState(initial);

  useLayoutEffect(() => {
    if (!hasViewMemory(key)) return;
    setValue(readViewMemory<T>(key) as T);
  }, [key]);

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
