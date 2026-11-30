"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { DrawerCloseButton } from "@/components/ui";
import { LIFECYCLE_LABELS } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { ENTRY_KIND_LABELS } from "@/lib/calendar-entries";
import { lockSwipeAxis, swipeMonthDelta } from "@/lib/calendar-swipe";
import { addDays, formatDateKey } from "@/lib/dates";
import {
  calendarItemBarKind,
  calendarQuoteStatus,
  quoteBriefPreview,
  quoteStaffHint,
} from "./items";
import { itemTimeLabel, itemsOnDay } from "./layout";
import type { CalItem } from "./types";

export function dayAgendaHeading(date: Date) {
  return date.toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}


export function DayAgendaPage({
  date,
  items,
  canCreate,
  onOpen,
  onAdd,
  onClose,
  headingId,
}: {
  date: Date;
  items: CalItem[];
  canCreate: boolean;
  onOpen: (item: CalItem) => void;
  onAdd?: (e: MouseEvent<HTMLButtonElement>) => void;
  onClose?: () => void;
  headingId?: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 px-2 py-1.5">
        {onClose ? <DrawerCloseButton onClick={onClose} /> : null}
        <h2
          id={headingId}
          className="ui-label min-w-0 flex-1 truncate first-letter:uppercase"
        >
          {dayAgendaHeading(date)}
        </h2>
        {canCreate && onAdd ? (
          <button
            type="button"
            onClick={onAdd}
            className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-xl leading-none text-[var(--ink)] hover:bg-[var(--ink)]/10"
            aria-label="Добавить"
            title="Добавить"
          >
            +
          </button>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="px-2 text-sm text-[var(--muted)]">
          Нет событий.{" "}
          {canCreate ? "Нажмите «+», чтобы создать запись." : ""}
        </p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-4">
          {items.map((item) => {
            const quoteStatus =
              item.type === "quote" ? calendarQuoteStatus(item.quote) : null;
            const stripeKind = calendarItemBarKind(item);
            const outlined =
              quoteStatus === "CALCULATED" || quoteStatus === "CANCELLED";
            const statusLabel =
              item.type === "quote"
                ? LIFECYCLE_LABELS[quoteStatus ?? item.quote.lifecycle]
                : ENTRY_KIND_LABELS[item.entry.kind];
            const gray =
              item.type === "quote"
                ? quoteBriefPreview(item.quote.brief)
                : item.entry.note?.trim() || "";
            return (
              <li key={`${item.type}-${item.id}`}>
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  className="flex w-full items-stretch gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-[var(--header-hover)]"
                >
                  <span
                    className={cn(
                      "w-1.5 shrink-0 self-stretch rounded-full",
                      stripeKind === "is-rental" && "bg-[var(--cal-rental)]",
                      stripeKind === "is-task" && "bg-[var(--cal-task)]",
                    )}
                    style={
                      item.type === "quote"
                        ? outlined
                          ? {
                              background: "var(--panel)",
                              boxShadow: `inset 0 0 0 1.5px ${item.color}`,
                            }
                          : { background: item.color }
                        : stripeKind
                          ? undefined
                          : { background: item.color }
                    }
                  />
                  <span className="w-[4.5rem] shrink-0 pt-0.5 text-[11px] leading-tight text-[var(--muted)]">
                    {itemTimeLabel(item)}
                    {statusLabel ? (
                      <span className="mt-0.5 block">{statusLabel}</span>
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[var(--ink)]">
                      {item.label}
                    </span>
                    {gray ? (
                      <span className="mt-0.5 line-clamp-2 text-[11px] text-[var(--muted)]">
                        {gray}
                      </span>
                    ) : null}
                    {item.type === "quote" && item.quote.staffVacantCount ? (
                      <span className="mt-0.5 block text-caption font-medium text-warning">
                        {quoteStaffHint(item.quote)}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function DayAgenda({
  date,
  items,
  allItems,
  canCreate,
  onOpen,
  onAdd,
  onClose,
  onShiftDay,
  headingId,
}: {
  date: Date;
  items: CalItem[];
  /** Все события окна — для соседних дней в карусели свайпа. */
  allItems?: CalItem[];
  canCreate: boolean;
  onOpen: (item: CalItem) => void;
  onAdd?: (e: MouseEvent<HTMLButtonElement>) => void;
  onClose?: () => void;
  /** Свайп влево/вправо — соседний день (мобильный шит), как у месяцев. */
  onShiftDay?: (delta: -1 | 1) => void;
  headingId?: string;
}) {
  const swipeRef = useRef<HTMLDivElement>(null);
  const swipeTxRef = useRef(0);
  const [swipeTx, setSwipeTx] = useState(0);
  const [swipeSettle, setSwipeSettle] = useState(false);
  const shiftRef = useRef(onShiftDay);
  useLayoutEffect(() => {
    shiftRef.current = onShiftDay;
  });

  const pages = useMemo(() => {
    const pool = allItems ?? items;
    return [-1, 0, 1].map((offset) => {
      const d = addDays(date, offset);
      return {
        key: formatDateKey(d),
        date: d,
        items: offset === 0 ? items : itemsOnDay(pool, d),
      };
    });
  }, [date, items, allItems]);

  useEffect(() => {
    const el = swipeRef.current;
    if (!el || !shiftRef.current) return;
    const pane: HTMLDivElement = el;

    const start = { x: 0, y: 0, t: 0, id: 0 };
    let axis: "x" | "y" | null = null;
    let dragging = false;
    let pending = 0;
    let ignoreClick = false;

    function setTx(next: number) {
      swipeTxRef.current = next;
      setSwipeTx(next);
    }

    function onDown(e: PointerEvent) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (pending) return;
      start.x = e.clientX;
      start.y = e.clientY;
      start.t = e.timeStamp;
      start.id = e.pointerId;
      axis = null;
      dragging = true;
      ignoreClick = false;
      releaseHorizontal();
      setSwipeSettle(false);
    }

    function claimHorizontal() {
      pane.dataset.swipeAxis = "x";
      pane.classList.add("is-h-swipe");
      const drawer = pane.closest(".side-drawer");
      if (drawer instanceof HTMLElement) {
        drawer.dataset.swipeAxis = "x";
        drawer.classList.add("is-h-swipe");
      }
    }

    function releaseHorizontal() {
      delete pane.dataset.swipeAxis;
      pane.classList.remove("is-h-swipe");
      const drawer = pane.closest(".side-drawer");
      if (drawer instanceof HTMLElement) {
        delete drawer.dataset.swipeAxis;
        drawer.classList.remove("is-h-swipe");
      }
    }

    function onMove(e: PointerEvent) {
      if (!dragging || e.pointerId !== start.id) return;
      // Sheet already claimed this pointer for vertical dismiss.
      if (axis !== "x" && pane.closest(".is-sheet-drag")) {
        axis = "y";
        releaseHorizontal();
        return;
      }
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!axis) {
        axis = lockSwipeAxis(dx, dy);
        if (!axis) return;
        if (axis === "x") {
          ignoreClick = true;
          claimHorizontal();
          try {
            pane!.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        }
      }
      if (axis !== "x") return;
      e.preventDefault();
      e.stopPropagation();
      setTx(dx);
    }

    function finish(e: PointerEvent) {
      if (!dragging || e.pointerId !== start.id) return;
      dragging = false;
      releaseHorizontal();
      if (pane.hasPointerCapture(e.pointerId)) {
        try {
          pane.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      }
      if (axis !== "x") {
        axis = null;
        return;
      }
      const dx = e.clientX - start.x;
      const dt = Math.max(1, e.timeStamp - start.t);
      const width = pane!.clientWidth || 1;
      const delta = swipeMonthDelta(dx, width, dx / dt);
      axis = null;
      if (delta === 0) {
        setSwipeSettle(true);
        setTx(0);
        return;
      }
      pending = delta;
      setSwipeSettle(true);
      setTx(-delta * width);
    }

    function onEnd(e: PointerEvent) {
      finish(e);
    }

    function onTransitionEnd(e: TransitionEvent) {
      if (e.propertyName !== "transform") return;
      if (!pending) {
        setSwipeSettle(false);
        return;
      }
      const dir = pending as -1 | 1;
      pending = 0;
      setSwipeSettle(false);
      setTx(0);
      shiftRef.current?.(dir);
    }

    function onClick(e: Event) {
      if (!ignoreClick) return;
      ignoreClick = false;
      e.preventDefault();
      e.stopPropagation();
    }

    pane.addEventListener("pointerdown", onDown);
    pane.addEventListener("pointermove", onMove, { passive: false });
    pane.addEventListener("pointerup", onEnd);
    pane.addEventListener("pointercancel", onEnd);
    pane.addEventListener("transitionend", onTransitionEnd);
    pane.addEventListener("click", onClick, true);
    return () => {
      releaseHorizontal();
      pane.removeEventListener("pointerdown", onDown);
      pane.removeEventListener("pointermove", onMove);
      pane.removeEventListener("pointerup", onEnd);
      pane.removeEventListener("pointercancel", onEnd);
      pane.removeEventListener("transitionend", onTransitionEnd);
      pane.removeEventListener("click", onClick, true);
    };
  }, []);

  if (!onShiftDay) {
    return (
      <DayAgendaPage
        date={date}
        items={items}
        canCreate={canCreate}
        onOpen={onOpen}
        onAdd={onAdd}
        onClose={onClose}
        headingId={headingId}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={swipeRef} className="cal-tt-swipe">
        <div
          className={cn("cal-tt-swipe-track", swipeSettle && "is-settle")}
          style={{
            transform: `translate3d(calc(-33.333333% + ${swipeTx}px), 0, 0)`,
          }}
        >
          {pages.map((page, i) => (
            <div key={page.key} className="cal-tt-swipe-page">
              <DayAgendaPage
                date={page.date}
                items={page.items}
                canCreate={canCreate}
                onOpen={onOpen}
                onAdd={onAdd}
                onClose={onClose}
                headingId={i === 1 ? headingId : undefined}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
