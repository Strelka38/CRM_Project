/** Цвета таблиц сметы (светлая тема сайта). */
export const ESTIMATE_COLORS = {
  ink: [15, 23, 41] as [number, number, number],
  muted: [90, 107, 130] as [number, number, number],
  line: [208, 217, 230] as [number, number, number],
  header: [238, 243, 248] as [number, number, number],
  zone: [235, 247, 252] as [number, number, number],
  category: [214, 238, 249] as [number, number, number],
  total: [240, 249, 253] as [number, number, number],
  inkArgb: "FF0F1729",
  mutedArgb: "FF5A6B82",
  lineArgb: "FFD0D9E6",
  headerArgb: "FFEEF3F8",
  zoneArgb: "FFEBF7FC",
  categoryArgb: "FFD6EEF9",
  totalArgb: "FFF0F9FD",
};

export { ESTIMATE_DISCLAIMER, resolveEstimateDisclaimer } from "../commercial-terms";

/** Минимум места на странице, чтобы начать зону (заголовок + шапка + пара строк). */
export const MIN_ZONE_BLOCK_MM = 42;

export function remainingPageMm(
  pageHeight: number,
  y: number,
  bottomMargin: number,
) {
  return pageHeight - bottomMargin - y;
}

export function shouldStartNewPage(
  remainingMm: number,
  minBlockMm = MIN_ZONE_BLOCK_MM,
) {
  return remainingMm < minBlockMm;
}

export type EstimateKind = "equipment" | "service" | "consumable";

export function partitionByKind<T>(
  items: T[],
  kindOf: (item: T) => EstimateKind,
): { rental: T[]; services: T[] } {
  const rental: T[] = [];
  const services: T[] = [];
  for (const item of items) {
    if (kindOf(item) === "service") services.push(item);
    else rental.push(item);
  }
  return { rental, services };
}

export function formatEstimateNumber(value: number): string {
  return value.toLocaleString("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Итоги клиентской сметы: до рубля. Слагаемые не подгоняются. */
export function roundClientRuble(value: number): number {
  return Math.round(Number(value) || 0);
}

/** Итог «к оплате»: всегда вверх до кратного 5. 1001 → 1005, 1005 остаётся. */
export function roundClientPayable(value: number): number {
  const n = Number(value) || 0;
  if (n <= 0) return 0;
  return Math.ceil(n / 5 - 1e-9) * 5;
}

export function formatClientTotal(value: number, payable = false): string {
  const n = payable ? roundClientPayable(value) : roundClientRuble(value);
  return n.toLocaleString("ru-RU", { maximumFractionDigits: 0 });
}
