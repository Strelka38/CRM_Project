"use client";

import { Suspense, useEffect, useLayoutEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  flushReturnTrail,
  markReturnHistoryMove,
  recordReturnTrail,
} from "@/lib/return-trail";

/**
 * Записывает адрес до отрисовки страницы под ним,
 * чтобы «назад» в том же проходе уже знал родительский экран.
 */
function TrailRecord({ pathname, search }: { pathname: string; search: string }) {
  let href = search ? `${pathname}?${search}` : pathname;
  if (typeof window !== "undefined" && window.location.pathname === pathname) {
    href += window.location.hash;
  }
  recordReturnTrail(href);

  useLayoutEffect(() => {
    flushReturnTrail();
  });

  useEffect(() => {
    const onPop = () => markReturnHistoryMove();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return null;
}

function TrailSearch({ pathname }: { pathname: string }) {
  const search = useSearchParams();
  return <TrailRecord pathname={pathname} search={search.toString()} />;
}

export function ReturnTrail() {
  const pathname = usePathname();
  // Дочерний поиск query может отложиться. Сам экран пишем здесь,
  // раньше соседней страницы, чтобы «назад» увидел родителя в этом же проходе.
  if (typeof window !== "undefined") {
    const sameDocument = window.location.pathname === pathname;
    recordReturnTrail(
      sameDocument
        ? `${pathname}${window.location.search}${window.location.hash}`
        : pathname,
    );
  }
  return (
    <Suspense fallback={<TrailRecord pathname={pathname} search="" />}>
      <TrailSearch pathname={pathname} />
    </Suspense>
  );
}
