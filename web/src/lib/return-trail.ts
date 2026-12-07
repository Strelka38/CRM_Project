/**
 * Куда вернуть пользователя с карточки.
 * Стек экранов вкладки: кнопка «назад» снимает один уровень,
 * прямой заход без следа остаётся на каноническом списке.
 * Query и вкладки одного экрана след не удлиняют.
 */
import { NAV_SECTIONS } from "./nav-sections";

export type TrailFrame = {
  id: string;
  href: string;
};

const MAX_FRAMES = 40;
const STORAGE_KEY = "crm.returnTrail.v1";

const ENTITY_ROOTS = new Set([
  "calculations",
  "clients",
  "venues",
  "vehicles",
  "users",
  "freelancers",
  "legal-entities",
  "equipment",
]);

/** Второй сегмент — раздел, а не id карточки. */
const STATIC_ENTITY_IDS = new Set(["activity"]);

export function sanitizeInternalHref(input: string): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  if (trimmed.includes("\\") || trimmed.includes("\n") || trimmed.includes("\0")) return null;
  let url: URL;
  try {
    url = new URL(trimmed, "http://crm.local");
  } catch {
    return null;
  }
  if (url.origin !== "http://crm.local") return null;
  let pathname = url.pathname;
  if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
  return `${pathname}${url.search}${url.hash}`;
}

function pathnameOf(href: string): string {
  return href.split(/[?#]/)[0] || "/";
}

/** Идентичность экрана: вкладки и фильтры в query остаются тем же экраном. */
export function screenId(href: string): string | null {
  const safe = sanitizeInternalHref(href);
  if (!safe) return null;
  const pathname = pathnameOf(safe);
  if (
    pathname === "/login" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/kp/") ||
    pathname.startsWith("/q/")
  ) {
    return null;
  }
  const parts = pathname.split("/").filter(Boolean);
  if (
    parts[0] === "quotes" &&
    parts[1] &&
    (parts.length === 2 || (parts.length === 3 && parts[2] === "spec"))
  ) {
    return parts[2] === "spec" ? `quote-spec:${parts[1]}` : `quote:${parts[1]}`;
  }
  if (parts[0] === "payouts" && parts[1] === "timesheet" && parts[2] && parts.length === 3) {
    return `timesheet:${parts[2]}`;
  }
  if (
    parts.length === 2 &&
    ENTITY_ROOTS.has(parts[0]) &&
    !STATIC_ENTITY_IDS.has(parts[1])
  ) {
    return `${parts[0]}:${parts[1]}`;
  }
  return `path:${pathname}`;
}

/** Редирект менеджера со страницы спеки в редактор той же сметы — один заход, не два. */
function specRedirectToEditor(topId: string, nextId: string): boolean {
  return topId.startsWith("quote-spec:") && nextId === `quote:${topId.slice("quote-spec:".length)}`;
}

export function returnLabel(href: string): string {
  const safe = sanitizeInternalHref(href);
  if (!safe) return "Назад";
  const pathname = pathnameOf(safe);
  if (/^\/quotes\/[^/]+\/spec$/.test(pathname)) return "Спека";
  if (/^\/quotes\/[^/]+$/.test(pathname)) return "Смета";
  if (/^\/calculations\/[^/]+$/.test(pathname)) return "Калькуляция";
  if (/^\/clients\/[^/]+$/.test(pathname)) return "Клиент";
  if (/^\/venues\/[^/]+$/.test(pathname)) return "Площадка";
  if (/^\/vehicles\/[^/]+$/.test(pathname)) return "Транспорт";
  if (/^\/users\/[^/]+$/.test(pathname)) return "Сотрудник";
  if (/^\/freelancers\/[^/]+$/.test(pathname)) return "Фрилансер";
  if (/^\/legal-entities\/[^/]+$/.test(pathname)) return "Юрлицо";
  if (/^\/equipment\/[^/]+$/.test(pathname)) return "Склад";
  if (/^\/payouts\/timesheet\/[^/]+$/.test(pathname)) return "Табель";

  let label = "Назад";
  let best = 0;
  for (const section of NAV_SECTIONS) {
    if (pathname === section.href || pathname.startsWith(`${section.href}/`)) {
      if (section.href.length > best) {
        best = section.href.length;
        label = section.label;
      }
    }
  }
  return label;
}

export function resolveReturnTarget(
  frames: readonly TrailFrame[],
  canonical: { href: string; label: string },
): { href: string; label: string } {
  if (frames.length < 2) return { href: canonical.href, label: canonical.label };
  const parent = frames[frames.length - 2];
  const canonicalId = screenId(canonical.href);
  if (canonicalId && parent.id === canonicalId) {
    return { href: parent.href, label: canonical.label };
  }
  return { href: parent.href, label: returnLabel(parent.href) };
}

export function returnHrefFor(
  frames: readonly TrailFrame[],
  canonicalHref: string,
): { href: string; pendingReturnId: string | null } {
  const canonical = sanitizeInternalHref(canonicalHref) ?? "/calendar";
  if (frames.length >= 2) {
    const parent = frames[frames.length - 2];
    return { href: parent.href, pendingReturnId: parent.id };
  }
  return { href: canonical, pendingReturnId: screenId(canonical) };
}

function findLastId(frames: readonly TrailFrame[], id: string): number {
  for (let i = frames.length - 1; i >= 0; i--) {
    if (frames[i].id === id) return i;
  }
  return -1;
}

function replaceFrame(
  frames: readonly TrailFrame[],
  index: number,
  frame: TrailFrame,
): readonly TrailFrame[] {
  const current = frames[index];
  if (current && current.id === frame.id && current.href === frame.href) return frames;
  const next = frames.slice();
  next[index] = frame;
  return next;
}

function trim(frames: readonly TrailFrame[]): readonly TrailFrame[] {
  if (frames.length <= MAX_FRAMES) return frames;
  return frames.slice(frames.length - MAX_FRAMES);
}

export function reduceTrail(
  frames: readonly TrailFrame[],
  rawHref: string,
  opts: { historyMove: boolean; pendingReturnId: string | null },
): { frames: readonly TrailFrame[]; pendingReturnId: string | null } {
  const href = sanitizeInternalHref(rawHref);
  const id = href ? screenId(href) : null;
  if (!href || !id) {
    return {
      frames,
      pendingReturnId: opts.historyMove ? null : opts.pendingReturnId,
    };
  }

  if (opts.historyMove) {
    const idx = findLastId(frames, id);
    if (idx >= 0) {
      const sliced = idx === frames.length - 1 ? frames : frames.slice(0, idx + 1);
      return {
        frames: replaceFrame(sliced, sliced.length - 1, { id, href }),
        pendingReturnId: null,
      };
    }
    return { frames: trim([...frames, { id, href }]), pendingReturnId: null };
  }

  if (opts.pendingReturnId && id === opts.pendingReturnId) {
    const idx = findLastId(frames, id);
    if (idx >= 0) {
      const sliced = idx === frames.length - 1 ? frames : frames.slice(0, idx + 1);
      return {
        frames: replaceFrame(sliced, sliced.length - 1, { id, href }),
        pendingReturnId: null,
      };
    }
    return { frames: [{ id, href }], pendingReturnId: null };
  }

  const top = frames[frames.length - 1];
  if (top?.id === id) {
    return {
      frames: replaceFrame(frames, frames.length - 1, { id, href }),
      pendingReturnId: opts.pendingReturnId,
    };
  }

  if (!opts.pendingReturnId && top && specRedirectToEditor(top.id, id)) {
    return {
      frames: replaceFrame(frames, frames.length - 1, { id, href }),
      pendingReturnId: null,
    };
  }

  return {
    frames: trim([...frames, { id, href }]),
    pendingReturnId: null,
  };
}

const SERVER_FRAMES: readonly TrailFrame[] = [];

let frames: readonly TrailFrame[] = SERVER_FRAMES;
let pendingReturnId: string | null = null;
let historyMove = false;
let hydrated = false;
let dirty = false;
const listeners = new Set<() => void>();

function isStoredFrame(value: unknown): value is TrailFrame {
  if (!value || typeof value !== "object") return false;
  const row = value as { id?: unknown; href?: unknown };
  if (typeof row.href !== "string" || typeof row.id !== "string") return false;
  const href = sanitizeInternalHref(row.href);
  return href === row.href && screenId(href) === row.id;
}

function readStorage(): TrailFrame[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStoredFrame).slice(-MAX_FRAMES);
  } catch {
    return [];
  }
}

function writeStorage(next: readonly TrailFrame[]) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* приватный режим или переполненное хранилище */
  }
}

function ensureHydrated() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  const loaded = readStorage();
  if (loaded.length) frames = loaded;
}

export function markReturnHistoryMove() {
  historyMove = true;
}

export function recordReturnTrail(href: string) {
  if (typeof window === "undefined") return;
  ensureHydrated();
  const move = historyMove;
  historyMove = false;
  const next = reduceTrail(frames, href, { historyMove: move, pendingReturnId });
  if (next.frames === frames && next.pendingReturnId === pendingReturnId) return;
  frames = next.frames;
  pendingReturnId = next.pendingReturnId;
  dirty = true;
  writeStorage(frames);
}

export function armReturn(canonicalHref: string): string {
  if (typeof window === "undefined") {
    return sanitizeInternalHref(canonicalHref) ?? "/calendar";
  }
  ensureHydrated();
  const next = returnHrefFor(frames, canonicalHref);
  pendingReturnId = next.pendingReturnId;
  return next.href;
}

export function flushReturnTrail() {
  if (!dirty) return;
  dirty = false;
  for (const listener of listeners) listener();
}

export function subscribeReturnTrail(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getReturnFrames(): readonly TrailFrame[] {
  return frames;
}

export function getServerReturnFrames(): readonly TrailFrame[] {
  return SERVER_FRAMES;
}
