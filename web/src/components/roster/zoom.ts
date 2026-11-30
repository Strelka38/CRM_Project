import type { Density } from "./types";

export const DENSITY_MOBILE: Density = {
  laneHeight: 18,
  laneGap: 3,
  dayNumHeight: 34,
};

export const DENSITY_DESKTOP: Density = {
  laneHeight: 20,
  laneGap: 3,
  dayNumHeight: 38,
};

/** Текущая неделя + половина следующей (при зуме 1). */
export const BASE_VISIBLE_DAYS = 10;
/** Буфер дней слева/справа для нативного горизонтального скролла. */
export const LEFT_PACK_BUFFER = 7;
export const RIGHT_PACK_BUFFER = 7;
export const ROSTER_ZOOM_STORAGE_KEY = "roster.zoom";
export const ROSTER_LANE_ZOOM_STORAGE_KEY = "roster.laneZoom";
export const ROSTER_ZOOM_MIN = 0.55;
export const ROSTER_ZOOM_MAX = 1.7;
export const ROSTER_LANE_ZOOM_MIN = 0.7;
export const ROSTER_LANE_ZOOM_MAX = 1.55;

export function clampRosterZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(ROSTER_ZOOM_MAX, Math.max(ROSTER_ZOOM_MIN, Math.round(zoom * 100) / 100));
}

export function clampRosterLaneZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(
    ROSTER_LANE_ZOOM_MAX,
    Math.max(ROSTER_LANE_ZOOM_MIN, Math.round(zoom * 100) / 100),
  );
}

export function rosterVisibleDaysForZoom(zoom: number): number {
  return Math.round(
    Math.min(18, Math.max(5, BASE_VISIBLE_DAYS / clampRosterZoom(zoom))),
  );
}

export function readStoredRosterZoom(): number {
  try {
    const raw = localStorage.getItem(ROSTER_ZOOM_STORAGE_KEY);
    if (raw == null) return 1;
    return clampRosterZoom(Number(raw));
  } catch {
    return 1;
  }
}

export function persistRosterZoom(zoom: number): void {
  try {
    localStorage.setItem(ROSTER_ZOOM_STORAGE_KEY, String(clampRosterZoom(zoom)));
  } catch {
    /* ignore */
  }
}

export function readStoredRosterLaneZoom(): number {
  try {
    const raw = localStorage.getItem(ROSTER_LANE_ZOOM_STORAGE_KEY);
    if (raw == null) return 1;
    return clampRosterLaneZoom(Number(raw));
  } catch {
    return 1;
  }
}

export function persistRosterLaneZoom(zoom: number): void {
  try {
    localStorage.setItem(
      ROSTER_LANE_ZOOM_STORAGE_KEY,
      String(clampRosterLaneZoom(zoom)),
    );
  } catch {
    /* ignore */
  }
}

export function densityForLaneZoom(base: Density, zoom: number): Density {
  const z = clampRosterLaneZoom(zoom);
  return {
    laneHeight: Math.max(14, Math.round(base.laneHeight * z)),
    laneGap: Math.max(2, Math.round(base.laneGap * z)),
    dayNumHeight: base.dayNumHeight,
  };
}
