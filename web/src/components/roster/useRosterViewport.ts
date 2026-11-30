"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type SetStateAction,
} from "react";
import { addDays } from "@/lib/dates";
import { LEFT_PACK_BUFFER, clampRosterZoom } from "./zoom";

/**
 * Горизонтальный вьюпорт сроста: ширина дня, якорь скролла, перецикливание
 * буфера дней, ctrl/⌘+колесо — зум, перетаскивание фона — панорама.
 */
export function useRosterViewport({
  viewStart,
  setViewStart,
  visibleDayCount,
  renderDayCount,
  setDayZoom,
  setZoomMotion,
  dragging,
}: {
  viewStart: Date;
  setViewStart: Dispatch<SetStateAction<Date>>;
  visibleDayCount: number;
  renderDayCount: number;
  setDayZoom: Dispatch<SetStateAction<number>>;
  setZoomMotion: Dispatch<SetStateAction<boolean>>;
  /** Идёт перетаскивание слота / человека — панорама не стартует. */
  dragging: boolean;
}) {
  const viewRef = useRef<HTMLDivElement>(null);
  const syncingScrollRef = useRef(false);
  const scrollToAnchorRef = useRef(true);
  const scrollIdleTimerRef = useRef(0);
  const dayWidthRef = useRef(80);
  const [dayWidth, setDayWidth] = useState(80);
  useLayoutEffect(() => {
    dayWidthRef.current = dayWidth;
  }, [dayWidth]);
  const prevDayWidthRef = useRef(0);
  const panRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    moved: boolean;
    weekEl: HTMLElement | null;
  } | null>(null);
  const suppressDayClickRef = useRef(false);

  const zoomAccRef = useRef(0);

  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(48, el.clientWidth / Math.max(1, visibleDayCount));
      setDayWidth((prev) => (Math.abs(prev - next) < 0.5 ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visibleDayCount]);

  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!el || dayWidth <= 0) return;
    if (scrollToAnchorRef.current) {
      scrollToAnchorRef.current = false;
      syncingScrollRef.current = true;
      el.scrollLeft = LEFT_PACK_BUFFER * dayWidth;
      prevDayWidthRef.current = dayWidth;
      requestAnimationFrame(() => {
        syncingScrollRef.current = false;
      });
      return;
    }
    const prevW = prevDayWidthRef.current;
    if (prevW > 0 && Math.abs(prevW - dayWidth) >= 0.5) {
      syncingScrollRef.current = true;
      el.scrollLeft = el.scrollLeft * (dayWidth / prevW);
      requestAnimationFrame(() => {
        syncingScrollRef.current = false;
      });
    }
    prevDayWidthRef.current = dayWidth;
  }, [viewStart, dayWidth, visibleDayCount, renderDayCount]);

  function recycleScrollWindow() {
    const el = viewRef.current;
    if (!el || syncingScrollRef.current) return;
    const dayW = dayWidthRef.current;
    if (dayW <= 0) return;
    const left = el.scrollLeft;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const edge = dayW * 2.5;
    let shift = 0;
    if (left < edge) {
      shift = -Math.max(3, Math.ceil((edge - left) / dayW));
    } else if (left > maxScroll - edge) {
      shift = Math.max(3, Math.ceil((left - (maxScroll - edge)) / dayW));
    }
    if (shift === 0) return;
    syncingScrollRef.current = true;
    setViewStart((prev) => addDays(prev, shift));
    // После смены буфера компенсируем scrollLeft в layout-эффекте ниже.
    pendingScrollCompRef.current = -shift * dayW;
  }

  const pendingScrollCompRef = useRef(0);

  useLayoutEffect(() => {
    const el = viewRef.current;
    const comp = pendingScrollCompRef.current;
    if (!el || !comp) return;
    pendingScrollCompRef.current = 0;
    el.scrollLeft += comp;
    requestAnimationFrame(() => {
      syncingScrollRef.current = false;
    });
  }, [viewStart]);

  function onRosterScroll() {
    if (syncingScrollRef.current) return;
    const el = viewRef.current;
    if (el) el.classList.add("is-panning");
    // Recycle только после инерции — mid-scroll setState даёт дрожь.
    if (scrollIdleTimerRef.current) window.clearTimeout(scrollIdleTimerRef.current);
    scrollIdleTimerRef.current = window.setTimeout(() => {
      scrollIdleTimerRef.current = 0;
      recycleScrollWindow();
      viewRef.current?.classList.remove("is-panning");
    }, 140);
  }

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoomMotion(true);
        zoomAccRef.current += -e.deltaY * 0.0015;
        if (Math.abs(zoomAccRef.current) < 0.01) return;
        const step = zoomAccRef.current;
        zoomAccRef.current = 0;
        scrollToAnchorRef.current = true;
        setDayZoom((z) => clampRosterZoom(z + step));
        return;
      }
      // Над датами native overflow-x уже листает. Из тела (.roster-week-scroll)
      // горизонталь не доходит — overflow-x там hidden, пробрасываем deltaX.
      const t = e.target;
      if (!(t instanceof Element) || !t.closest(".roster-week-scroll")) return;
      let dx = e.deltaX;
      if (e.shiftKey && Math.abs(dx) < Math.abs(e.deltaY)) dx = e.deltaY;
      if (dx === 0) return;
      const before = el.scrollLeft;
      el.scrollLeft = before + dx;
      if (el.scrollLeft === before) return;
      if (e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (scrollIdleTimerRef.current) window.clearTimeout(scrollIdleTimerRef.current);
    };
  }, [setDayZoom, setZoomMotion]);

  function endGrabPan(pointerId: number) {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== pointerId) return;
    const moved = pan.moved;
    panRef.current = null;
    const viewport = viewRef.current;
    viewport?.classList.remove("is-grab-panning");
    if (moved) {
      suppressDayClickRef.current = true;
      if (scrollIdleTimerRef.current) window.clearTimeout(scrollIdleTimerRef.current);
      scrollIdleTimerRef.current = window.setTimeout(() => {
        scrollIdleTimerRef.current = 0;
        recycleScrollWindow();
        viewRef.current?.classList.remove("is-panning");
      }, 140);
    }
  }

  function onGrabPanPointerDown(e: ReactPointerEvent) {
    if (e.button !== 0 || dragging || panRef.current) return;
    suppressDayClickRef.current = false;
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (
      t.closest(
        "[data-roster-slot], .roster-bar, .roster-event-label, .roster-zoom-pad, [data-roster-people], a, input, textarea, select",
      )
    ) {
      return;
    }
    if (!t.closest(".roster-day-cols, .roster-dates-sticky, .roster-week-scroll")) {
      return;
    }
    const week = viewRef.current?.querySelector(".roster-week-scroll");
    panRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      weekEl: week instanceof HTMLElement ? week : null,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onGrabPanPointerMove(e: ReactPointerEvent) {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    const dx = e.clientX - pan.x;
    const dy = e.clientY - pan.y;
    if (!pan.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      pan.moved = true;
      const viewport = viewRef.current;
      viewport?.classList.add("is-panning", "is-grab-panning");
    }
    pan.x = e.clientX;
    pan.y = e.clientY;
    const viewport = viewRef.current;
    if (viewport) viewport.scrollLeft -= dx;
    if (pan.weekEl) pan.weekEl.scrollTop -= dy;
  }

  function onGrabPanPointerUp(e: ReactPointerEvent) {
    endGrabPan(e.pointerId);
  }

  /** Клик по дню после панорамы — не открывать день. */
  function consumeSuppressedDayClick(): boolean {
    if (!suppressDayClickRef.current) return false;
    suppressDayClickRef.current = false;
    return true;
  }

  return {
    viewRef,
    dayWidth,
    scrollToAnchorRef,
    onRosterScroll,
    onGrabPanPointerDown,
    onGrabPanPointerMove,
    onGrabPanPointerUp,
    consumeSuppressedDayClick,
  };
}
