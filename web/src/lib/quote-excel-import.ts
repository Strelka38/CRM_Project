import ExcelJS from "exceljs";
import { formatRuDate, parseEventDate } from "./dates";
import {
  cashlessUnitPrice,
  ceilingMath,
  DEFAULT_CASHLESS_PERCENT,
  normalizeCashlessPercent,
} from "./pricing";
import {
  DEFAULT_QUOTE_ZONE_NAMES,
  SERVICES_SECTION_TITLE,
  defaultQuoteZones,
} from "./quote-defaults";
import type { CloneBlock, QuoteStructurePayload } from "./quote-structure";
import { defaultZonePricing, type ZonePricing } from "./zone-pricing";

export type ExcelQuoteMeta = {
  eventName: string;
  date: string;
  durationDays: number;
  time: string;
  place: string;
  client: string;
  managerName: string;
  cashless: boolean;
};

export type ParsedExcelQuote = {
  meta: ExcelQuoteMeta;
  structure: QuoteStructurePayload;
  warnings: string[];
  itemCount: number;
};

type ColMap = {
  name: number;
  qty: number;
  price: number;
  /** Вторая обычная «Цена» — безнал в нашем шаблоне Excel. Не «цена с коэф.». */
  priceCashless: number | null;
  /** «Цена с коэф. и/или скидкой» в выгрузке Головы. Это не безнал. */
  priceAdjusted: number | null;
  dayCoef: number | null;
  discount: number | null;
  comment: number | null;
};

type ParseSheetOpts = {
  forceDayCoef?: number;
  /** Явный нал/безнал. Без него берётся флаг из шапки листа. */
  cashless?: boolean;
  /**
   * Цифры в файле — наличная база (выгрузка Головы).
   * Режим «безнал» только включает начисление CRM, а не переписывает цену файла.
   */
  pricesAreCash?: boolean;
  /**
   * Скидку раздела не зашивать в цену строки: она уходит в настройки листа
   * (аренда / расходники / услуги).
   */
  liftKindDiscount?: boolean;
};

type PriceKind = "equipment" | "service" | "consumable";

type KindDiscounts = Record<PriceKind, number>;

export type QuoteImportSource = "excel" | "golova";

type SheetItem = {
  name: string;
  qty: number;
  unitPrice: number;
  cashlessOverride: number | null;
  dayCoefOverride: number | null;
  sectionTitle: string;
};

type ParsedSheet = {
  sheetName: string;
  meta: ExcelQuoteMeta;
  items: SheetItem[];
  hasTwoPrices: boolean;
  kindDiscounts: KindDiscounts;
};

const SKIP_SHEET_RE = /^(смены|настройки|bnju|сводн|общая информация)/i;
const PREFIX_MATCH_MIN = 10;

const MONTHS: Record<string, number> = {
  января: 0,
  январь: 0,
  янв: 0,
  февраля: 1,
  февраль: 1,
  фев: 1,
  марта: 2,
  март: 2,
  мар: 2,
  апреля: 3,
  апрель: 3,
  апр: 3,
  мая: 4,
  май: 4,
  июня: 5,
  июнь: 5,
  июн: 5,
  июля: 6,
  июль: 6,
  июл: 6,
  августа: 7,
  август: 7,
  авг: 7,
  сентября: 8,
  сентябрь: 8,
  сент: 8,
  сен: 8,
  октября: 9,
  октябрь: 9,
  окт: 9,
  ноября: 10,
  ноябрь: 10,
  нояб: 10,
  ноя: 10,
  декабря: 11,
  декабрь: 11,
  дек: 11,
};

const SECTION_TO_ZONE: Array<{ re: RegExp; zone: (typeof DEFAULT_QUOTE_ZONE_NAMES)[number] }> = [
  { re: /звук/i, zone: "Звук" },
  { re: /свет/i, zone: "Свет" },
  { re: /видео/i, zone: "Видео" },
  { re: /трансляц/i, zone: "Трансляция" },
  { re: /разн/i, zone: "Разное" },
  { re: /услуг/i, zone: "Разное" },
  { re: /сцен|подиум|ферм/i, zone: "Разное" },
  { re: /эффект/i, zone: "Свет" },
  { re: /электро/i, zone: "Разное" },
];

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

export function cellText(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value === "string") return value.replace(/\s+/g, " ").trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : formatRuDate(value);
  }
  const obj = asRecord(value);
  if (!obj) return String(value).trim();
  if (Array.isArray(obj.richText)) {
    return cellText(
      (obj.richText as Array<{ text?: unknown }>).map((t) => t.text ?? "").join(""),
    );
  }
  if ("result" in obj && obj.result != null) return cellText(obj.result);
  if (typeof obj.text === "string") return cellText(obj.text);
  if (typeof obj.hyperlink === "string" && obj.text == null) {
    return cellText(obj.hyperlink);
  }
  return "";
}

export function cellNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const obj = asRecord(value);
  if (obj && "result" in obj) return cellNumber(obj.result);
  const s = cellText(value)
    .replace(/\s/g, "")
    .replace(",", ".")
    .replace(/[^\d.+-]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function excelSerialToDate(n: number): Date | null {
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
  const utc = Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000;
  const d = new Date(utc);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
}

function monthIndex(raw: string): number | null {
  const key = raw.toLowerCase().replace(/ё/g, "е").replace(/\./g, "");
  return key in MONTHS ? MONTHS[key] : null;
}

/** «9-10 сентября 2025», «9 сентября 2025», ДД.ММ.ГГГГ, Excel serial. */
export function parseExcelDateRange(raw: unknown): {
  date: string;
  durationDays: number;
} | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return { date: formatRuDate(raw), durationDays: 1 };
  }
  if (typeof raw === "number") {
    const d = excelSerialToDate(raw);
    return d ? { date: formatRuDate(d), durationDays: 1 } : null;
  }
  const obj = asRecord(raw);
  if (obj && "result" in obj) return parseExcelDateRange(obj.result);

  const s = cellText(raw)
    .replace(/^дата\s*:?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;

  const fromEvent = parseEventDate(s);
  if (fromEvent) {
    const rangeNumeric = s.match(
      /^(\d{1,2})[./](\d{1,2})[./](\d{2,4})\s*[-–—]\s*(\d{1,2})[./](\d{1,2})[./](\d{2,4})/,
    );
    if (rangeNumeric) {
      let y1 = Number(rangeNumeric[3]);
      let y2 = Number(rangeNumeric[6]);
      if (y1 < 100) y1 += 2000;
      if (y2 < 100) y2 += 2000;
      const start = new Date(y1, Number(rangeNumeric[2]) - 1, Number(rangeNumeric[1]), 12);
      const end = new Date(y2, Number(rangeNumeric[5]) - 1, Number(rangeNumeric[4]), 12);
      const days =
        Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
      return { date: formatRuDate(start), durationDays: Math.max(1, days) };
    }
    return { date: formatRuDate(fromEvent), durationDays: 1 };
  }

  const ruRange = s.match(
    /^(\d{1,2})\s*[-–—]\s*(\d{1,2})\s+([а-яё.]+)\s+(\d{4})$/i,
  );
  if (ruRange) {
    const month = monthIndex(ruRange[3]);
    if (month != null) {
      const start = new Date(Number(ruRange[4]), month, Number(ruRange[1]), 12);
      const endDay = Number(ruRange[2]);
      const days = Math.max(1, endDay - Number(ruRange[1]) + 1);
      return { date: formatRuDate(start), durationDays: days };
    }
  }

  const ruSingle = s.match(/^(\d{1,2})\s+([а-яё.]+)\s+(\d{4})$/i);
  if (ruSingle) {
    const month = monthIndex(ruSingle[2]);
    if (month != null) {
      const start = new Date(Number(ruSingle[3]), month, Number(ruSingle[1]), 12);
      return { date: formatRuDate(start), durationDays: 1 };
    }
  }

  return null;
}

export function guessCashFromCashless(
  cashlessPrice: number,
  percent: number = DEFAULT_CASHLESS_PERCENT,
): number {
  const p = normalizeCashlessPercent(percent);
  const keep = (100 - p) / 100;
  if (keep <= 0 || !Number.isFinite(cashlessPrice) || cashlessPrice <= 0) {
    return cashlessPrice;
  }
  const matches = (base: number) => {
    const exact = cashlessUnitPrice(base, true, null, p);
    if (Math.abs(exact - cashlessPrice) < 0.02) return true;
    return ceilingMath(base / keep, 10) === cashlessPrice;
  };
  const approx = Math.floor((cashlessPrice * keep) / 10 + 1e-9) * 10;
  for (const delta of [0, -10, 10, -20, 20, -30, 30, -40, 40, -50, 50]) {
    const candidate = approx + delta;
    if (candidate <= 0) continue;
    if (matches(candidate)) return candidate;
  }
  const raw = Math.round(cashlessPrice * keep);
  if (raw > 0 && matches(raw)) return raw;
  return approx > 0 ? approx : cashlessPrice;
}

export function normalizeItemName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»„“”"'`]/g, "")
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:]+$/g, "");
}

const PERSONNEL_SERVICE_PREFIX_RE =
  /^услуги\s+технического\s+персонала(?=$|[\s(:\-–—.,])/i;

/**
 * «Услуги технического персонала (Звукооператор)» → услуга «Звукооператор».
 * Шаблонную фразу отбрасываем. Должность берём из скобок, после двоеточия
 * или тире, либо из комментария, если в названии только шаблон.
 * Без должности возвращаем null — строку не переписываем.
 */
export function personnelServiceLine(
  rawName: string,
  comment = "",
): { name: string; isService: boolean } | null {
  const name = rawName.replace(/\s+/g, " ").trim();
  if (!name || !PERSONNEL_SERVICE_PREFIX_RE.test(name)) return null;

  let rest = name.replace(PERSONNEL_SERVICE_PREFIX_RE, "").trim();
  rest = rest.replace(/^[:\-–—]\s*/, "").trim();
  const wrapped = rest.match(/^\(([^)]+)\)\s*$/);
  if (wrapped) rest = wrapped[1].trim();

  if (!rest) {
    const note = comment.replace(/\s+/g, " ").trim();
    if (note && !PERSONNEL_SERVICE_PREFIX_RE.test(note) && !isHeaderLabelName(note)) {
      const noteWrapped = note.match(/^\(([^)]+)\)\s*$/);
      rest = (noteWrapped ? noteWrapped[1] : note).trim();
    }
  }

  if (!rest || isHeaderLabelName(rest)) return null;
  return { name: rest, isService: true };
}

export function matchCatalogItem(
  name: string,
  catalog: Array<{ id: string; name: string }>,
): string | null {
  const n = normalizeItemName(name);
  if (!n) return null;
  const exact = catalog.filter((c) => normalizeItemName(c.name) === n);
  if (exact.length >= 1) return exact[0].id;

  const prefixHits = catalog.filter((c) => {
    const cn = normalizeItemName(c.name);
    if (cn.length < PREFIX_MATCH_MIN && n.length < PREFIX_MATCH_MIN) {
      return false;
    }
    const minLen = Math.min(cn.length, n.length);
    if (minLen < PREFIX_MATCH_MIN) return false;
    return n.startsWith(cn) || cn.startsWith(n);
  });
  if (prefixHits.length === 0) return null;
  prefixHits.sort(
    (a, b) =>
      normalizeItemName(b.name).length - normalizeItemName(a.name).length,
  );
  return prefixHits[0].id;
}

export function applyCatalogMatches(
  structure: QuoteStructurePayload,
  catalog: Array<{ id: string; name: string }>,
): { structure: QuoteStructurePayload; unmatched: string[] } {
  const unmatched: string[] = [];
  const blocks = structure.blocks.map((b) => {
    if (b.type !== "ITEM") return b;
    const name = String(b.name || "").trim();
    if (!name) return b;
    const catalogItemId = matchCatalogItem(name, catalog);
    if (!catalogItemId) unmatched.push(name);
    return { ...b, catalogItemId };
  });
  return { structure: { ...structure, blocks }, unmatched };
}

export function eventNameFromFilename(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() || fileName;
  let s = base.replace(/\.(xlsx|xlsm)$/i, "");
  s = s.replace(/^\d{4}[_-]\d{2}[_-]\d{2}\s*/, "");
  s = s.replace(/_(\d{2})-(\d{2})-(\d{4})$/, "");
  s = s.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/[.\s]+$/g, "");
  return s;
}

function dateFromFilename(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() || fileName;
  const m = base.match(/_(\d{2})-(\d{2})-(\d{4})(?:\.\w+)?$/);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : "";
}

function isUtilitySheet(name: string): boolean {
  return SKIP_SHEET_RE.test(name.trim());
}

function isTotalsName(s: string): boolean {
  const t = s.trim();
  if (!t) return false;
  return /^итог/i.test(t) || /^к оплате/i.test(t) || /^налог/i.test(t);
}

function isHeaderLabelName(s: string): boolean {
  const t = s.trim();
  return (
    /^(№|#|оборудование|услуги|кол-?во|цена|сумма|комментарий)$/i.test(t) ||
    /^состав работ/i.test(t)
  );
}

function zoneForSection(title: string): string | null {
  for (const row of SECTION_TO_ZONE) {
    if (row.re.test(title)) return row.zone;
  }
  return null;
}

function afterColon(text: string): string {
  const i = text.indexOf(":");
  if (i < 0) return "";
  return text.slice(i + 1).trim();
}

function looksLikeLabel(text: string): boolean {
  return /мероприятие|проект|дата|время|место|заказчик|менеджер|безнал|продолжитель|сумма/i.test(
    text,
  );
}

function firstInt(raw: string): number | null {
  const m = raw.match(/(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function parseCashlessFlag(raw: unknown): boolean | null {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  const s = cellText(raw).toLowerCase();
  if (!s) return null;
  if (/^(1|да|yes|true|безнал)/i.test(s)) return true;
  if (/^(0|нет|no|false)/i.test(s)) return false;
  const n = firstInt(s);
  if (n != null) return n !== 0;
  return null;
}

/** Безнал-цена, только если она не равна налу и не совпадает с формулой. */
function cashlessOverrideFor(
  unitPrice: number,
  cashless: number | null,
): number | null {
  if (cashless == null || !(cashless > 0)) return null;
  if (Math.round(cashless) === Math.round(unitPrice)) return null;
  const computed = cashlessUnitPrice(
    unitPrice,
    true,
    null,
    DEFAULT_CASHLESS_PERCENT,
  );
  if (Math.abs(cashless - computed) < 0.02) return null;
  if (Math.round(cashless) === ceilingMath(computed, 10)) return null;
  return cashless;
}

/**
 * В блок кладём наличную базу (unitPrice), как у позиции из каталога.
 * Одинаковые колонки нал/безнал не запирают цену в cashlessOverride.
 * Одна колонка — это цена выбранного режима: нал как есть, безнал обратно в нал.
 */
function pricesForItem(
  cash: number | null,
  cashless: number | null,
  hasTwoPrices: boolean,
  quoteCashless: boolean,
): { unitPrice: number; cashlessOverride: number | null } {
  const twoDistinct =
    hasTwoPrices &&
    cash != null &&
    cashless != null &&
    Math.round(cash) !== Math.round(cashless);
  if (twoDistinct) {
    return {
      unitPrice: cash!,
      cashlessOverride: cashlessOverrideFor(cash!, cashless),
    };
  }

  const displayed = cash ?? cashless ?? 0;
  if (!(displayed > 0)) return { unitPrice: 0, cashlessOverride: null };
  if (!quoteCashless) return { unitPrice: displayed, cashlessOverride: null };

  const guessed = guessCashFromCashless(displayed);
  let unitPrice =
    guessed > 0 && guessed < displayed
      ? guessed
      : Math.max(1, Math.round(displayed * ((100 - DEFAULT_CASHLESS_PERCENT) / 100)));
  if (!(unitPrice > 0) || unitPrice >= displayed) {
    unitPrice = Math.max(1, displayed - 1);
  }
  return {
    unitPrice,
    cashlessOverride: cashlessOverrideFor(unitPrice, displayed),
  };
}

function readCell(ws: ExcelJS.Worksheet, row: number, col: number): unknown {
  return ws.getRow(row).getCell(col).value;
}

function isAdjustedPriceHeader(text: string): boolean {
  return /цена/i.test(text) && /коэф|скид/i.test(text);
}

function isItemNameHeader(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 48) return false;
  return (
    /оборудование/i.test(t) ||
    /^услуги$/i.test(t) ||
    /наименован/i.test(t) ||
    /^название$/i.test(t)
  );
}

function findHeaderRow(ws: ExcelJS.Worksheet): { row: number; cols: ColMap } | null {
  const maxRow = Math.min(ws.rowCount || 30, 40);
  for (let r = 1; r <= maxRow; r++) {
    const labels: Array<{ col: number; text: string }> = [];
    for (let c = 1; c <= 16; c++) {
      const text = cellText(readCell(ws, r, c));
      if (text) labels.push({ col: c, text });
    }
    const name = labels.find((l) => isItemNameHeader(l.text));
    const qty = labels.find((l) => /кол-?во/i.test(l.text));
    if (!name || !qty) continue;
    const plainPrices = labels.filter(
      (l) => /цена/i.test(l.text) && !isAdjustedPriceHeader(l.text),
    );
    const adjusted = labels.find((l) => isAdjustedPriceHeader(l.text));
    const day = labels.find(
      (l) => /день|коэф/i.test(l.text) && !/цена/i.test(l.text),
    );
    const discount = labels.find(
      (l) => /скид/i.test(l.text) && !/цена/i.test(l.text),
    );
    const comment =
      labels.find((l) => /^комментар/i.test(l.text)) ||
      labels.find((l) => /состав работ/i.test(l.text));
    return {
      row: r,
      cols: {
        name: name.col,
        qty: qty.col,
        price: plainPrices[0]?.col ?? qty.col + 1,
        priceCashless: plainPrices[1]?.col ?? null,
        priceAdjusted: adjusted?.col ?? null,
        dayCoef: day?.col ?? null,
        discount: discount?.col ?? null,
        comment: comment?.col ?? null,
      },
    };
  }
  return null;
}

/**
 * Наличная база и коэффициент Головы.
 * «Цена с коэф.» уже включает коэффициент и скидку — делим обратно, чтобы
 * коэффициент остался в строке и не записывался как безнал.
 */
function commercialCashUnit(
  base: number | null,
  adjusted: number | null,
  coef: number | null,
  discountPct: number | null,
  /** true: цена строки остаётся базой, скидка живёт в настройках листа. */
  preserveBase = false,
): { unitPrice: number; dayCoef: number | null } {
  const fileCoef = coef != null && coef > 0 ? coef : null;
  const discount =
    discountPct != null && discountPct > 0 && discountPct < 100
      ? discountPct / 100
      : 0;
  if (preserveBase && base != null && base > 0) {
    return { unitPrice: base, dayCoef: fileCoef };
  }
  if (adjusted != null && adjusted > 0 && fileCoef != null && fileCoef !== 1) {
    const unit = adjusted / fileCoef;
    return {
      unitPrice: preserveBase && discount ? unit / (1 - discount) : unit,
      dayCoef: fileCoef,
    };
  }
  if (adjusted != null && adjusted > 0 && base == null) {
    const unit =
      preserveBase && discount ? adjusted / (1 - discount) : adjusted;
    return { unitPrice: unit, dayCoef: fileCoef };
  }
  if (base != null && base > 0) {
    return {
      unitPrice: discount && !preserveBase ? base * (1 - discount) : base,
      dayCoef: fileCoef,
    };
  }
  if (adjusted != null && adjusted > 0) {
    return { unitPrice: adjusted, dayCoef: fileCoef };
  }
  return { unitPrice: 0, dayCoef: fileCoef };
}

function emptyKindDiscounts(): KindDiscounts {
  return { equipment: 0, consumable: 0, service: 0 };
}

/** 10, «10%» и доля Excel 0.1 → 10. Ноль и пусто — нет скидки. */
function percentFromCell(cell: ExcelJS.Cell): number | null {
  const n = cellNumber(cell.value);
  if (n == null || !(n > 0)) return null;
  const fmt = String(cell.numFmt || "");
  const text = cellText(cell.value);
  const fraction = fmt.includes("%") || (/%/.test(text) && n <= 1);
  const pct = fraction || (n > 0 && n < 1) ? n * 100 : n;
  if (!(pct > 0) || pct > 100) return null;
  return Math.round(pct * 100) / 100;
}

function priceKindFromLabel(raw: string): PriceKind | null {
  const t = raw.replace(/\s+/g, " ").trim().replace(/:\s*$/, "");
  if (!t || t.length > 80) return null;
  if (/расход/i.test(t)) return "consumable";
  if (/услуг/i.test(t)) return "service";
  if (/аренд|оборуд/i.test(t)) return "equipment";
  if (canonicalSectionTitle(t) && !/^услуг/i.test(t)) return "equipment";
  return null;
}

function majorityPercent(values: number[]): number {
  const counts = new Map<number, number>();
  for (const value of values) {
    if (!(value > 0) || value > 100) continue;
    const key = Math.round(value * 100) / 100;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 0;
  let bestCount = 0;
  for (const [pct, count] of counts) {
    if (count > bestCount) {
      best = pct;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Строка «Скидка:» под «Итог - Аренда / Услуги / Расходники».
 * Процент лежит в колонке суммы (часто доля 0.2 с форматом %).
 * В строке нет слова «аренда» — вид берём из итога выше.
 */
function footerKindDiscount(
  ws: ExcelJS.Worksheet,
  row: number,
): { kind: PriceKind; pct: number } | null {
  const label = cellText(readCell(ws, row, 1));
  if (!/^скидк/i.test(label)) return null;
  let pct: number | null = null;
  const lastCol = Math.min(Math.max(ws.columnCount || 12, 12), 16);
  for (let c = 1; c <= lastCol; c++) {
    const n = percentFromCell(ws.getRow(row).getCell(c));
    if (n != null) pct = n;
  }
  if (pct == null) return null;
  for (let p = row - 1; p >= Math.max(1, row - 6); p--) {
    const prev = cellText(readCell(ws, p, 1));
    if (!prev) continue;
    if (!/^итог/i.test(prev)) break;
    if (/расход/i.test(prev)) return { kind: "consumable", pct };
    if (/услуг/i.test(prev)) return { kind: "service", pct };
    if (/аренд|оборуд/i.test(prev)) return { kind: "equipment", pct };
    break;
  }
  return null;
}

function discountOnRow(
  ws: ExcelJS.Worksheet,
  row: number,
): { kind: PriceKind; pct: number } | null {
  const texts: string[] = [];
  const numbers: number[] = [];
  for (let c = 1; c <= 12; c++) {
    const cell = ws.getRow(row).getCell(c);
    const text = cellText(cell.value);
    if (text) texts.push(text);
    const pct = percentFromCell(cell);
    if (pct != null) numbers.push(pct);
  }
  const line = texts.join(" ");
  if (!/скид/i.test(line) || numbers.length === 0) return null;
  const kind = /расход/i.test(line)
    ? "consumable"
    : /услуг/i.test(line)
      ? "service"
      : /аренд|оборуд/i.test(line)
        ? "equipment"
        : null;
  if (!kind) return null;
  return { kind, pct: numbers[0]! };
}

function parseGolovaSettingsDiscounts(wb: ExcelJS.Workbook): KindDiscounts {
  const out = emptyKindDiscounts();
  const ws = wb.worksheets.find((sheet) => /^настройки$/i.test(sheet.name.trim()));
  if (!ws) return out;
  const maxRow = Math.min(ws.rowCount || 40, 80);
  for (let r = 1; r <= maxRow; r++) {
    const hit = discountOnRow(ws, r);
    if (hit) out[hit.kind] = hit.pct;
  }
  return out;
}

function zonePricingFromDiscounts(discounts: KindDiscounts): ZonePricing | undefined {
  if (
    discounts.equipment <= 0 &&
    discounts.consumable <= 0 &&
    discounts.service <= 0
  ) {
    return undefined;
  }
  return {
    ...defaultZonePricing(),
    discountEquipment: discounts.equipment,
    discountConsumable: discounts.consumable,
    discountService: discounts.service,
  };
}

function discountNote(zoneName: string, discounts: KindDiscounts): string | null {
  const bits: string[] = [];
  if (discounts.equipment > 0) bits.push(`аренда ${discounts.equipment}%`);
  if (discounts.consumable > 0) bits.push(`расходники ${discounts.consumable}%`);
  if (discounts.service > 0) bits.push(`услуги ${discounts.service}%`);
  if (bits.length === 0) return null;
  return `Скидки листа «${zoneName}»: ${bits.join(", ")}`;
}

function headerValueToTheRight(
  ws: ExcelJS.Worksheet,
  row: number,
  col: number,
): unknown {
  for (let c = col + 1; c <= col + 4; c++) {
    const v = readCell(ws, row, c);
    const text = cellText(v);
    if (!text) continue;
    if (looksLikeLabel(text) && !afterColon(text)) continue;
    return v;
  }
  return null;
}

function emptyMeta(): ExcelQuoteMeta {
  return {
    eventName: "",
    date: "",
    durationDays: 1,
    time: "",
    place: "",
    client: "",
    managerName: "",
    cashless: true,
  };
}

function parseSheetMeta(
  ws: ExcelJS.Worksheet,
  headerRow: number,
): ExcelQuoteMeta {
  const meta = emptyMeta();
  const maxRow = Math.max(1, headerRow - 1);
  let headerDuration: number | null = null;
  let dateDuration = 1;

  for (let r = 1; r <= maxRow; r++) {
    for (let c = 1; c <= 8; c++) {
      const raw = readCell(ws, r, c);
      const text = cellText(raw);
      if (!text) continue;
      const fromColon = afterColon(text);
      const right = headerValueToTheRight(ws, r, c);

      if (/^мероприятие/i.test(text)) {
        meta.eventName = fromColon || cellText(right);
      } else if (/^дата/i.test(text)) {
        const parsed = parseExcelDateRange(fromColon || right);
        if (parsed) {
          meta.date = parsed.date;
          dateDuration = parsed.durationDays;
        } else if (fromColon) {
          meta.date = fromColon;
        } else {
          meta.date = cellText(right);
        }
      } else if (/^время/i.test(text)) {
        meta.time = fromColon || cellText(right);
      } else if (/^место/i.test(text)) {
        meta.place = fromColon || cellText(right);
      } else if (/^заказчик/i.test(text)) {
        meta.client = fromColon || cellText(right);
      } else if (/^менеджер/i.test(text)) {
        meta.managerName = fromColon || cellText(right);
      } else if (/безнал/i.test(text)) {
        const flag = parseCashlessFlag(fromColon || right);
        if (flag != null) meta.cashless = flag;
      } else if (/продолжитель/i.test(text)) {
        const n =
          firstInt(fromColon) ??
          cellNumber(right) ??
          firstInt(cellText(right));
        if (n != null && n > 0) headerDuration = n;
      }
    }
  }

  meta.durationDays = Math.max(1, headerDuration ?? 1, dateDuration);
  return meta;
}

/**
 * Раздел сметы — только то, что уже есть у ручной сметы:
 * корень каталога (Звук, Свет, Видео, Трансляция, Разное) или «Услуги».
 * «Звуковое оборудование» сворачивается в «Звук». «Смета 1», итоги, примечания
 * и подписи колонок разделами не становятся.
 */
function canonicalSectionTitle(raw: string): string | null {
  const t = raw.replace(/\s+/g, " ").trim().replace(/:\s*$/, "");
  if (!t || /^\d+$/.test(t)) return null;
  if (isTotalsName(t) || looksLikeLabel(t)) return null;
  if (/^смета\b/i.test(t) || /^лист\b/i.test(t)) return null;
  if (/примечан|^комментар/i.test(t)) return null;
  if (t.length > 60) return null;
  if (/^услуг/i.test(t)) return SERVICES_SECTION_TITLE;
  if (isHeaderLabelName(t)) return null;
  const zone = zoneForSection(t);
  if (zone) return zone;
  const known = DEFAULT_QUOTE_ZONE_NAMES.find(
    (name) => name.toLowerCase() === t.toLowerCase(),
  );
  return known ?? null;
}

function sectionTitleFromRow(colA: string, name: string): string | null {
  return canonicalSectionTitle(colA) || canonicalSectionTitle(name);
}

function isSectionRow(
  colA: string,
  name: string,
  qty: number | null,
  price: number | null,
): boolean {
  if (qty != null && qty > 0) return false;
  if (price != null && price > 0) return false;
  return sectionTitleFromRow(colA, name) != null;
}

/** Текст ячейки, включая мастер объединённого диапазона. У slave value пустой. */
function mergedText(ws: ExcelJS.Worksheet, row: number, col: number): string {
  const cell = ws.getRow(row).getCell(col);
  const own = cellText(cell.value);
  if (own) return own;
  if (cell.isMerged && cell.master && cell.master.address !== cell.address) {
    return cellText(cell.master.value);
  }
  return "";
}

/**
 * Ближайший раздел в восьми строках над шапкой колонок.
 * Пустая строка и строка «Мероприятие / Дата» пропускаются: название часто
 * стоит через строку или в объединённой ячейке.
 */
function sectionAboveHeader(ws: ExcelJS.Worksheet, headerRow: number): string {
  if (headerRow <= 1) return "";
  const minRow = Math.max(1, headerRow - 8);
  for (let r = headerRow - 1; r >= minRow; r--) {
    const cells: string[] = [];
    for (let c = 1; c <= 8; c++) {
      const text = mergedText(ws, r, c);
      if (text) cells.push(text);
    }
    if (cells.length === 0) continue;
    if (cells.some((text) => looksLikeLabel(text))) continue;
    for (const text of cells) {
      const canon = canonicalSectionTitle(text);
      if (canon) return canon;
    }
  }
  return "";
}

/** «Звук» в колонке № той же строки, где «Оборудование | Кол-во». */
function sectionOnHeaderRow(
  ws: ExcelJS.Worksheet,
  header: { row: number; cols: ColMap },
): string {
  const stop = header.cols.name;
  for (let c = 1; c < stop; c++) {
    const canon = canonicalSectionTitle(mergedText(ws, header.row, c));
    if (canon) return canon;
  }
  return "";
}

/** Вкладка «1. Звук 1», если отдельной строки раздела в листе нет. */
function sectionFromSheetName(name: string): string {
  const stripped = name.replace(/^\d+\.\s*/, "").replace(/\s+\d+$/, "").trim();
  if (!stripped || genericSheetName(stripped)) return "";
  const exact = DEFAULT_QUOTE_ZONE_NAMES.find(
    (zone) => zone.toLowerCase() === stripped.toLowerCase(),
  );
  if (exact) return exact;
  if (/^услуг/i.test(stripped)) return SERVICES_SECTION_TITLE;
  return "";
}

function parseSheet(
  ws: ExcelJS.Worksheet,
  opts?: ParseSheetOpts,
): ParsedSheet | null {
  if (isUtilitySheet(ws.name)) return null;
  const header = findHeaderRow(ws);
  if (!header) return null;

  const meta = parseSheetMeta(ws, header.row);
  if (opts?.cashless != null) meta.cashless = opts.cashless;
  const { cols } = header;
  const hasTwoPrices = cols.priceCashless != null;
  const items: SheetItem[] = [];
  let currentSection =
    sectionAboveHeader(ws, header.row) ||
    sectionOnHeaderRow(ws, header) ||
    sectionFromSheetName(ws.name);
  let currentKind: PriceKind = priceKindFromLabel(ws.name) ?? "equipment";
  const headerDiscounts: Record<PriceKind, number[]> = {
    equipment: [],
    consumable: [],
    service: [],
  };
  const lineDiscounts: Record<PriceKind, number[]> = {
    equipment: [],
    consumable: [],
    service: [],
  };
  if (opts?.liftKindDiscount) {
    for (let r = 1; r < header.row; r++) {
      const hit = footerKindDiscount(ws, r) || discountOnRow(ws, r);
      if (hit) headerDiscounts[hit.kind].push(hit.pct);
    }
  }
  const lastRow = Math.min(ws.rowCount || header.row, header.row + 800);

  for (let r = header.row + 1; r <= lastRow; r++) {
    const colA = cellText(readCell(ws, r, 1));
    const name = cellText(readCell(ws, r, cols.name));
    const qty = cellNumber(readCell(ws, r, cols.qty));
    const cash = cellNumber(readCell(ws, r, cols.price));
    const cashless =
      cols.priceCashless != null
        ? cellNumber(readCell(ws, r, cols.priceCashless))
        : null;
    const adjusted =
      cols.priceAdjusted != null
        ? cellNumber(readCell(ws, r, cols.priceAdjusted))
        : null;
    const dayCoef =
      cols.dayCoef != null
        ? cellNumber(readCell(ws, r, cols.dayCoef))
        : null;
    const discountPct =
      cols.discount != null
        ? percentFromCell(ws.getRow(r).getCell(cols.discount))
        : null;
    const comment =
      cols.comment != null ? cellText(readCell(ws, r, cols.comment)) : "";
    const price = cash ?? cashless;
    const displayName = name || colA;

    if (opts?.liftKindDiscount) {
      const footer = footerKindDiscount(ws, r);
      if (footer) {
        headerDiscounts[footer.kind].push(footer.pct);
        continue;
      }
    }

    if (isTotalsName(displayName) || isTotalsName(colA) || isTotalsName(name)) {
      continue;
    }

    const sectionKind =
      priceKindFromLabel(colA) || priceKindFromLabel(name);
    if (isSectionRow(colA, name, qty, price) || (sectionKind && (qty == null || qty <= 0) && (price == null || !(price > 0)))) {
      const canon = sectionTitleFromRow(colA, name);
      if (canon) currentSection = canon;
      if (sectionKind) currentKind = sectionKind;
      if (opts?.liftKindDiscount && discountPct != null) {
        headerDiscounts[currentKind].push(discountPct);
      }
      continue;
    }

    const rawName = name.trim();
    if (!rawName || /^\d+$/.test(rawName) || isHeaderLabelName(rawName)) {
      continue;
    }
    if (qty == null || qty <= 0) continue;

    const personnel = personnelServiceLine(rawName, comment);
    const itemName = personnel
      ? personnel.name
      : comment && comment !== rawName
        ? `${rawName} (${comment})`
        : rawName;

    const fileCoef =
      dayCoef != null && Number.isFinite(dayCoef) && dayCoef > 0 ? dayCoef : null;
    const lineKind: PriceKind = personnel ? "service" : currentKind;
    if (opts?.liftKindDiscount && discountPct != null) {
      lineDiscounts[lineKind].push(discountPct);
    }

    const commercial = opts?.pricesAreCash || cols.priceAdjusted != null;
    let unitPrice: number;
    let cashlessOverride: number | null;
    let pricedCoef: number | null = fileCoef;
    if (commercial) {
      const priced = commercialCashUnit(
        cash,
        adjusted,
        fileCoef,
        discountPct,
        opts?.liftKindDiscount,
      );
      unitPrice = priced.unitPrice;
      cashlessOverride = null;
      pricedCoef = priced.dayCoef;
    } else {
      const priced = pricesForItem(cash, cashless, hasTwoPrices, meta.cashless);
      unitPrice = priced.unitPrice;
      cashlessOverride = priced.cashlessOverride;
    }
    items.push({
      name: itemName,
      qty,
      unitPrice,
      cashlessOverride,
      dayCoefOverride:
        pricedCoef != null
          ? pricedCoef
          : opts?.forceDayCoef != null
            ? opts.forceDayCoef
            : fileCoef,
      sectionTitle: personnel ? SERVICES_SECTION_TITLE : currentSection,
    });
  }

  const kindDiscounts = emptyKindDiscounts();
  if (opts?.liftKindDiscount) {
    for (const kind of ["equipment", "consumable", "service"] as const) {
      kindDiscounts[kind] =
        majorityPercent(headerDiscounts[kind]) ||
        majorityPercent(lineDiscounts[kind]);
    }
  }

  return { sheetName: ws.name, meta, items, hasTwoPrices, kindDiscounts };
}

function clusterKey(meta: ExcelQuoteMeta): string {
  return `${normalizeItemName(meta.eventName)}|${meta.date}`;
}

function pickPrimarySheets(sheets: ParsedSheet[]): {
  sheets: ParsedSheet[];
  warnings: string[];
} {
  const populated = sheets.filter((s) => s.items.length > 0);
  if (populated.length <= 1) return { sheets: populated, warnings: [] };

  const groups = new Map<string, ParsedSheet[]>();
  for (const s of populated) {
    const key = clusterKey(s.meta);
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }

  let best: ParsedSheet[] = populated;
  let bestScore = -1;
  for (const list of groups.values()) {
    const items = list.reduce((n, s) => n + s.items.length, 0);
    const named = list.some((s) => s.meta.eventName.trim()) ? 1 : 0;
    const score = named * 1_000_000 + items;
    if (score > bestScore) {
      bestScore = score;
      best = list;
    }
  }

  const warnings: string[] = [];
  const bestSet = new Set(best);
  for (const s of populated) {
    if (bestSet.has(s)) continue;
    const label = s.meta.eventName.trim() || "без названия";
    warnings.push(`Лист «${s.sheetName}» пропущен: другое мероприятие «${label}»`);
  }
  return { sheets: best, warnings };
}

function metaFromSheets(sheets: ParsedSheet[], fileName?: string): ExcelQuoteMeta {
  const meta = emptyMeta();
  for (const s of sheets) {
    if (!meta.eventName && s.meta.eventName) meta.eventName = s.meta.eventName;
    if (!meta.date && s.meta.date) meta.date = s.meta.date;
    if (!meta.time && s.meta.time) meta.time = s.meta.time;
    if (!meta.place && s.meta.place) meta.place = s.meta.place;
    if (!meta.client && s.meta.client) meta.client = s.meta.client;
    if (!meta.managerName && s.meta.managerName) {
      meta.managerName = s.meta.managerName;
    }
    meta.cashless = s.meta.cashless;
    meta.durationDays = Math.max(meta.durationDays, s.meta.durationDays);
  }
  if (!meta.eventName && fileName) {
    meta.eventName = eventNameFromFilename(fileName);
  }
  if (!meta.date && fileName) {
    meta.date = dateFromFilename(fileName);
  }
  return meta;
}

function itemBlock(
  item: SheetItem,
  sortOrder: number,
  zoneIndex: number,
): CloneBlock {
  return {
    type: "ITEM",
    sortOrder,
    name: item.name,
    qty: item.qty,
    unitPrice: item.unitPrice,
    cashlessOverride: item.cashlessOverride,
    dayMode: "HALF_EXTRA",
    dayCoefOverride: item.dayCoefOverride,
    catalogItemId: null,
    kitId: null,
    zoneIndex,
  };
}

function genericSheetName(name: string): boolean {
  return /^(кп(\s|$|\()|лист\s*\d*|смета\s*\d*|все вкладки)/i.test(name.trim());
}

function structureFromSingleSheet(sheet: ParsedSheet): QuoteStructurePayload {
  const raw = sheet.sheetName.trim();
  const zoneName = !raw || genericSheetName(raw) ? "Зона 1" : raw;
  const zones = [
    {
      name: zoneName,
      sortOrder: 0,
      pricing: zonePricingFromDiscounts(sheet.kindDiscounts),
    },
  ];
  const blocks: CloneBlock[] = [];
  let sort = 0;
  let lastSection = "";
  for (const item of sheet.items) {
    if (item.sectionTitle && item.sectionTitle !== lastSection) {
      lastSection = item.sectionTitle;
      blocks.push({
        type: "SECTION",
        sortOrder: sort++,
        title: item.sectionTitle,
        zoneIndex: 0,
      });
    }
    blocks.push(itemBlock(item, sort++, 0));
  }
  return { zones, blocks };
}

function structureFromHallSheets(sheets: ParsedSheet[]): QuoteStructurePayload {
  const zones = sheets.map((s, i) => ({
    name: s.sheetName.trim() || `Зона ${i + 1}`,
    sortOrder: i,
    pricing: zonePricingFromDiscounts(s.kindDiscounts),
  }));
  const blocks: CloneBlock[] = [];
  let sort = 0;
  sheets.forEach((sheet, zoneIndex) => {
    let lastSection = "";
    for (const item of sheet.items) {
      if (item.sectionTitle && item.sectionTitle !== lastSection) {
        lastSection = item.sectionTitle;
        blocks.push({
          type: "SECTION",
          sortOrder: sort++,
          title: item.sectionTitle,
          zoneIndex,
        });
      }
      blocks.push(itemBlock(item, sort++, zoneIndex));
    }
  });
  return { zones, blocks };
}

function worksheetLooksGolova(ws: ExcelJS.Worksheet): boolean {
  if (/^\d+\.\s/.test(ws.name.trim())) return true;
  if (!/все вкладки|общая информация/i.test(ws.name)) return false;
  const maxR = Math.min(ws.rowCount || 20, 25);
  for (let r = 1; r <= maxR; r++) {
    for (let c = 1; c <= 8; c++) {
      const t = cellText(readCell(ws, r, c));
      if (
        /^проект\s*:/i.test(t) ||
        /дата\/время/i.test(t) ||
        /^комментар/i.test(t)
      ) {
        return true;
      }
    }
  }
  return false;
}

function isGolovaWorkbook(wb: ExcelJS.Workbook): boolean {
  return wb.worksheets.some((ws) => worksheetLooksGolova(ws));
}

function golovaSheetZoneName(name: string): string {
  let s = name.replace(/^\d+\.\s*/, "").trim();
  s = s.replace(/\s+\d+$/, "").trim();
  return s || name;
}

function parseGolovaInfoSheet(ws: ExcelJS.Worksheet): ExcelQuoteMeta {
  const meta = emptyMeta();
  meta.cashless = true;
  const maxRow = Math.min(ws.rowCount || 8, 15);
  for (let r = 1; r <= maxRow; r++) {
    for (let c = 1; c <= 4; c++) {
      const text = cellText(readCell(ws, r, c));
      if (!text) continue;
      const fromColon = afterColon(text);
      const right = headerValueToTheRight(ws, r, c);
      if (/^проект/i.test(text)) {
        const v = fromColon || cellText(right);
        if (v) {
          meta.eventName = v.replace(/_/g, " ").replace(/\s+/g, " ").trim();
        }
      } else if (/^дата/i.test(text)) {
        const parsed = parseExcelDateRange(fromColon || right);
        if (parsed) {
          meta.date = parsed.date;
          meta.durationDays = parsed.durationDays;
        }
      }
    }
  }
  return meta;
}

function parseGolovaWorkbook(
  wb: ExcelJS.Workbook,
  opts?: { fileName?: string; cashless?: boolean },
): ParsedExcelQuote {
  const cashless = opts?.cashless ?? true;
  const info = wb.worksheets.find((ws) => /общая информация/i.test(ws.name));
  const infoMeta = info ? parseGolovaInfoSheet(info) : emptyMeta();
  infoMeta.cashless = cashless;

  const parseOpts: ParseSheetOpts = {
    forceDayCoef: 1,
    cashless,
    pricesAreCash: true,
    liftKindDiscount: true,
  };
  const settingsDiscounts = parseGolovaSettingsDiscounts(wb);
  let combined: ParsedSheet | null = null;
  const tabs: ParsedSheet[] = [];
  for (const ws of wb.worksheets) {
    if (isUtilitySheet(ws.name)) continue;
    const sheet = parseSheet(ws, parseOpts);
    if (!sheet || sheet.items.length === 0) continue;
    for (const kind of ["equipment", "consumable", "service"] as const) {
      if (sheet.kindDiscounts[kind] <= 0 && settingsDiscounts[kind] > 0) {
        sheet.kindDiscounts[kind] = settingsDiscounts[kind];
      }
    }
    if (/все вкладки/i.test(ws.name)) combined = sheet;
    else {
      tabs.push({ ...sheet, sheetName: golovaSheetZoneName(ws.name) });
    }
  }

  const parsed = combined ? [combined] : tabs;
  const { sheets, warnings } = pickPrimarySheets(parsed);
  const fromSheets = metaFromSheets(sheets, opts?.fileName);
  const meta = emptyMeta();
  meta.cashless = cashless;
  meta.eventName = infoMeta.eventName || fromSheets.eventName;
  meta.date = infoMeta.date || fromSheets.date;
  meta.time = infoMeta.time || fromSheets.time;
  meta.place = infoMeta.place || fromSheets.place;
  meta.client = infoMeta.client || fromSheets.client;
  meta.managerName = infoMeta.managerName || fromSheets.managerName;
  meta.durationDays = Math.max(infoMeta.durationDays, fromSheets.durationDays);
  if (!meta.eventName && opts?.fileName) {
    meta.eventName = eventNameFromFilename(opts.fileName);
  }
  if (!meta.date && opts?.fileName) {
    meta.date = dateFromFilename(opts.fileName);
  }

  const structure: QuoteStructurePayload =
    sheets.length > 1
      ? structureFromHallSheets(sheets)
      : sheets[0]
        ? structureFromSingleSheet(sheets[0])
        : { zones: defaultQuoteZones(), blocks: [] };
  const itemCount = sheets.reduce((n, s) => n + s.items.length, 0);
  for (const zone of structure.zones) {
    const note = zone.pricing
      ? discountNote(zone.name, {
          equipment: zone.pricing.discountEquipment,
          consumable: zone.pricing.discountConsumable,
          service: zone.pricing.discountService,
        })
      : null;
    if (note) warnings.push(note);
  }
  return { meta, structure, warnings, itemCount };
}

export async function parseArtemWorkbook(
  input: Buffer | ArrayBuffer | Uint8Array,
  opts?: {
    fileName?: string;
    source?: QuoteImportSource;
    cashless?: boolean;
  },
): Promise<ParsedExcelQuote> {
  const wb = new ExcelJS.Workbook();
  const bytes =
    input instanceof ArrayBuffer ? Buffer.from(input) : Buffer.from(input);
  // exceljs types its Buffer as an ArrayBuffer; at runtime it takes a Node Buffer.
  await wb.xlsx.load(bytes as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const useGolova =
    opts?.source === "golova" ||
    (opts?.source !== "excel" && isGolovaWorkbook(wb));
  if (useGolova) {
    return parseGolovaWorkbook(wb, opts);
  }
  const parsed: ParsedSheet[] = [];
  for (const ws of wb.worksheets) {
    const sheet = parseSheet(ws, { cashless: opts?.cashless });
    if (sheet) parsed.push(sheet);
  }
  const { sheets, warnings } = pickPrimarySheets(parsed);
  const meta = metaFromSheets(sheets, opts?.fileName);
  if (opts?.cashless != null) meta.cashless = opts.cashless;
  const structure =
    sheets.length > 1
      ? structureFromHallSheets(sheets)
      : sheets[0]
        ? structureFromSingleSheet(sheets[0])
        : { zones: defaultQuoteZones(), blocks: [] };
  const itemCount = sheets.reduce((n, s) => n + s.items.length, 0);
  return { meta, structure, warnings, itemCount };
}
