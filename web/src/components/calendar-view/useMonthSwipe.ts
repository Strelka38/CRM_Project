"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { swipeMonthDelta } from "@/lib/calendar-swipe";

/** Горизонтальный свайп сетки месяцев: смещение трека и переход на ±1 месяц. */
export function useMonthSwipe(onShift: (delta: number) => void) {
  const swipeRef = useRef<HTMLDivElement>(null);
  const swipeTxRef = useRef(0);
  const [swipeTx, setSwipeTx] = useState(0);
  const [swipeSettle, setSwipeSettle] = useState(false);
  const shiftRef = useRef(onShift);
  useLayoutEffect(() => {
    shiftRef.current = onShift;
  });

  useEffect(() => {
    const pane = swipeRef.current;
    if (!pane) return;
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
      setSwipeSettle(false);
    }

    function onMove(e: PointerEvent) {
      if (!dragging || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!axis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (axis === "x") {
          ignoreClick = true;
          pane!.setPointerCapture(e.pointerId);
        }
      }
      if (axis !== "x") return;
      e.preventDefault();
      setTx(dx);
    }

    function finish(e: PointerEvent) {
      if (!dragging || e.pointerId !== start.id) return;
      dragging = false;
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
      const dir = pending;
      pending = 0;
      setSwipeSettle(false);
      setTx(0);
      shiftRef.current(dir);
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
      pane.removeEventListener("pointerdown", onDown);
      pane.removeEventListener("pointermove", onMove);
      pane.removeEventListener("pointerup", onEnd);
      pane.removeEventListener("pointercancel", onEnd);
      pane.removeEventListener("transitionend", onTransitionEnd);
      pane.removeEventListener("click", onClick, true);
    };
  }, []);

  return { swipeRef, swipeTx, swipeSettle };
}
