/** Ключи столбцов и id таблиц, которые можно безопасно вставить в CSS. */
const COLUMN_KEY = /^[\w.-]+$/;

/** R, RT и T — один блок в меню столбцов и в сохранённой ширине. */
export const STOCK_GROUP_KEY = "stock";
export const STOCK_GROUP_LABEL = "R · RT · T";
export const STOCK_MEMBER_KEYS = ["stock-r", "stock-rt", "stock-t"] as const;

const COLUMN_GROUPS: Record<string, readonly string[]> = {
  [STOCK_GROUP_KEY]: STOCK_MEMBER_KEYS,
};

export const MIN_COLUMN_WIDTH = 56;
export const MAX_COLUMN_WIDTH = 720;

export function columnPrefsKey(userId: string, tableId: string): string {
  return `crm.tableColumns.v1:${userId}:${tableId}`;
}

export function columnWidthsKey(userId: string, tableId: string): string {
  return `crm.tableWidths.v1:${userId}:${tableId}`;
}

export function isColumnKey(value: string): boolean {
  return COLUMN_KEY.test(value);
}

export function parseHiddenColumns(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (key): key is string => typeof key === "string" && COLUMN_KEY.test(key),
    );
  } catch {
    return [];
  }
}

function columnTargets(key: string): readonly string[] {
  return COLUMN_GROUPS[key] ?? [key];
}

/** Старые ключи stock-r / stock-rt / stock-t становятся одним ключом блока. */
export function normalizeHiddenColumns(hidden: readonly string[]): string[] {
  const members = new Set<string>(STOCK_MEMBER_KEYS);
  const groupHidden =
    hidden.includes(STOCK_GROUP_KEY) || hidden.some((key) => members.has(key));
  const next = hidden.filter((key) => key !== STOCK_GROUP_KEY && !members.has(key));
  if (groupHidden) next.push(STOCK_GROUP_KEY);
  return next;
}

export function hiddenColumnsCss(tableId: string, hidden: readonly string[]): string {
  if (!COLUMN_KEY.test(tableId)) return "";
  const keys = normalizeHiddenColumns(hidden).filter((key) => COLUMN_KEY.test(key));
  const targets = keys.flatMap((key) => columnTargets(key)).filter((key) => COLUMN_KEY.test(key));
  if (targets.length === 0) return "";
  return `${targets
    .map((key) => `[data-cols="${tableId}"] [data-col="${key}"]`)
    .join(",")}{display:none!important}`;
}

export function clampColumnWidth(px: number): number {
  if (!Number.isFinite(px)) return MIN_COLUMN_WIDTH;
  return Math.round(Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, px)));
}

function splitBlockWidth(total: number, parts: number): number[] {
  const width = clampColumnWidth(total);
  const base = Math.floor(width / parts);
  const sizes = Array.from({ length: parts }, () => base);
  sizes[parts - 1] = width - base * (parts - 1);
  return sizes;
}

/** Ширина блока важнее старых ширин R, RT и T по отдельности. */
export function normalizeColumnWidths(
  widths: Readonly<Record<string, number>>,
): Record<string, number> {
  const members = new Set<string>(STOCK_MEMBER_KEYS);
  const next: Record<string, number> = {};
  for (const [key, value] of Object.entries(widths)) {
    if (members.has(key) || key === STOCK_GROUP_KEY) continue;
    next[key] = value;
  }
  if (typeof widths[STOCK_GROUP_KEY] === "number") {
    next[STOCK_GROUP_KEY] = clampColumnWidth(widths[STOCK_GROUP_KEY]);
    return next;
  }
  const parts = STOCK_MEMBER_KEYS.map((key) => widths[key]).filter(
    (value): value is number => typeof value === "number",
  );
  if (parts.length > 0) {
    next[STOCK_GROUP_KEY] = clampColumnWidth(parts.reduce((sum, value) => sum + value, 0));
  }
  return next;
}

export function parseColumnWidths(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const widths: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!COLUMN_KEY.test(key) || typeof value !== "number") continue;
      widths[key] = clampColumnWidth(value);
    }
    return widths;
  } catch {
    return {};
  }
}

/** Ширина задаётся на ячейках столбца; table-layout:fixed держит её после перезагрузки. */
export function columnWidthsCss(
  tableId: string,
  widths: Readonly<Record<string, number>>,
): string {
  if (!COLUMN_KEY.test(tableId)) return "";
  const rules = Object.entries(normalizeColumnWidths(widths))
    .filter(([key, value]) => COLUMN_KEY.test(key) && Number.isFinite(value))
    .flatMap(([key, value]) => {
      const targets = columnTargets(key);
      const sizes =
        targets.length > 1 ? splitBlockWidth(value, targets.length) : [clampColumnWidth(value)];
      return targets.map((target, index) => {
        const width = sizes[index] ?? sizes[0];
        return `[data-cols="${tableId}"] [data-col="${target}"]{width:${width}px;min-width:${width}px;max-width:${width}px}`;
      });
    });
  if (rules.length === 0) return "";
  return `[data-cols="${tableId}"]>table{table-layout:fixed}${rules.join("")}`;
}

/** Нельзя спрятать последний столбец с данными — иначе таблица останется пустой. */
export function nextHiddenColumns(
  hideableKeys: readonly string[],
  hidden: readonly string[],
  key: string,
): string[] {
  if (!hideableKeys.includes(key)) return [...hidden];
  const set = new Set(hidden);
  if (set.has(key)) {
    set.delete(key);
    return hideableKeys.filter((item) => set.has(item));
  }
  const visible = hideableKeys.filter((item) => !set.has(item));
  if (visible.length <= 1 && visible[0] === key) return [...hidden];
  set.add(key);
  return hideableKeys.filter((item) => set.has(item));
}
