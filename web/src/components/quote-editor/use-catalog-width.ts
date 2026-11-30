"use client";

import { useEffect, useRef, useState } from "react";
import {
  QUOTE_CATALOG_WIDTH_DEFAULT,
  QUOTE_CATALOG_WIDTH_KEY,
  clampQuoteCatalogWidth,
  readQuoteCatalogWidth,
} from "@/components/QuoteCatalogSplit";

/** Ширина колонки каталога рядом со сметой: из localStorage, в пределах контейнера. */
export function useCatalogWidth(active: boolean) {
  const splitRef = useRef<HTMLDivElement>(null);
  const [catalogWidth, setCatalogWidth] = useState(QUOTE_CATALOG_WIDTH_DEFAULT);
  const widthReady = useRef(false);

  useEffect(() => {
    if (!active) return;
    const parent = splitRef.current;
    if (!parent) return;
    setCatalogWidth((current) => {
      const base = widthReady.current ? current : readQuoteCatalogWidth();
      widthReady.current = true;
      return clampQuoteCatalogWidth(base, parent.getBoundingClientRect().width);
    });
    function onResize() {
      const node = splitRef.current;
      if (!node) return;
      setCatalogWidth((current) =>
        clampQuoteCatalogWidth(current, node.getBoundingClientRect().width),
      );
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [active]);

  function setCatalogWidthPersisted(next: number) {
    widthReady.current = true;
    setCatalogWidth(next);
    localStorage.setItem(QUOTE_CATALOG_WIDTH_KEY, String(next));
  }

  return { splitRef, catalogWidth, setCatalogWidthPersisted };
}
