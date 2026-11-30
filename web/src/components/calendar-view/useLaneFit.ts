"use client";

import { useLayoutEffect, useState, type RefObject } from "react";
import { laneHeightToFit, lanesThatFit } from "@/lib/calendar-lanes";
import { CALENDAR_WEEK_ROWS } from "@/lib/calendar-weeks";
import {
  DENSITY_TIMETREE,
  DENSITY_TIMETREE_DESKTOP,
  MOBILE_LANE_MAX,
  MOBILE_LANE_MIN,
} from "./layout";

/**
 * Подгоняет полосы под высоту сетки: на десктопе — число полос,
 * на мобильном — высоту полосы при фиксированных 6.
 */
export function useLaneFit(
  weeksRef: RefObject<HTMLDivElement | null>,
  showingDesktop: boolean,
) {
  const [fitLanes, setFitLanes] = useState(DENSITY_TIMETREE_DESKTOP.maxLanes);
  const [mobileLaneHeight, setMobileLaneHeight] = useState(
    DENSITY_TIMETREE.laneHeight,
  );

  useLayoutEffect(() => {
    const grid = weeksRef.current;
    if (!grid) return;
    const weekCount = CALENDAR_WEEK_ROWS;
    const laneDensity = showingDesktop
      ? DENSITY_TIMETREE_DESKTOP
      : DENSITY_TIMETREE;
    function measure() {
      const h = grid!.clientHeight;
      if (weekCount <= 0 || h <= 0) return;
      const cell = h / weekCount;
      if (showingDesktop) {
        setFitLanes(lanesThatFit(cell, laneDensity));
        return;
      }
      setMobileLaneHeight(
        laneHeightToFit(cell, laneDensity, 6, {
          min: MOBILE_LANE_MIN,
          max: MOBILE_LANE_MAX,
        }),
      );
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", measure);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      vv?.removeEventListener("resize", measure);
      window.removeEventListener("resize", measure);
    };
  }, [weeksRef, showingDesktop]);

  return { fitLanes, mobileLaneHeight };
}
