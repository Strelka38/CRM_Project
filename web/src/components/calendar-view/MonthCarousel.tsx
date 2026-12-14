import { cn } from "@/lib/cn";
import type { ReactNode, Ref } from "react";

/**
 * Соседняя страница карусели остаётся в вёрстке (её видно во время свайпа),
 * но не берёт фокус. Жест слушает родитель `.cal-tt-swipe`, не эти кнопки.
 */
export function adjacentMonthA11y(current: boolean): {
  inert?: true;
  "aria-hidden"?: true;
} {
  if (current) return {};
  return { inert: true, "aria-hidden": true };
}

export function MonthCarousel<
  T extends { key: string; year: number; month: number },
>({
  pages,
  year,
  month,
  swipeRef,
  swipeTx,
  swipeSettle,
  children,
}: {
  pages: readonly T[];
  year: number;
  month: number;
  swipeRef?: Ref<HTMLDivElement | null>;
  swipeTx: number;
  swipeSettle: boolean;
  children: (page: T) => ReactNode;
}) {
  return (
    <div ref={swipeRef} className="cal-tt-swipe">
      <div
        className={cn("cal-tt-swipe-track", swipeSettle && "is-settle")}
        style={{
          transform: `translate3d(calc(-33.333333% + ${swipeTx}px), 0, 0)`,
        }}
      >
        {pages.map((page) => {
          const current = page.year === year && page.month === month;
          return (
            <div
              key={page.key}
              className="cal-tt-swipe-page"
              {...adjacentMonthA11y(current)}
            >
              {children(page)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
