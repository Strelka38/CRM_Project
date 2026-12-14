import {
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";

export const EVENT_COLOR_IDS = [
  "violet",
  "blue",
  "yellow",
  "green",
  "rose",
  "teal",
] as const;

export type EventColorId = (typeof EVENT_COLOR_IDS)[number];

export const OWNER_FILL: Record<CatalogOwnerValue, string> = {
  SHOW_MASTER: "var(--cal-shm)",
  DIAKOM: "var(--cal-dk)",
  NE_EVENT: "var(--cal-ne)",
};

const ON_FILL = "var(--accent-ink)";

export const EVENT_COLOR_PRESETS: Record<
  EventColorId,
  { label: string; fill: string; ink: string }
> = {
  violet: { label: "Фиолетовый", fill: "var(--cal-ne)", ink: ON_FILL },
  blue: { label: "Голубой", fill: "var(--cal-dk)", ink: ON_FILL },
  yellow: { label: "Жёлтый", fill: "var(--cal-shm)", ink: ON_FILL },
  green: {
    label: "Зелёный",
    fill: "var(--cal-green)",
    ink: ON_FILL,
  },
  rose: { label: "Розовый", fill: "var(--cal-rose)", ink: ON_FILL },
  teal: { label: "Бирюзовый", fill: "var(--cal-teal)", ink: ON_FILL },
};

export function isEventColorId(value: string): value is EventColorId {
  return (EVENT_COLOR_IDS as readonly string[]).includes(value);
}

/** Пустой цвет в профиле: первая фирма менеджера. Без фирмы — null. */
export function defaultEventColorId(
  owners: CatalogOwnerValue[] | null | undefined,
): EventColorId | null {
  const first = normalizeOwners(owners)[0];
  if (first === "SHOW_MASTER") return "yellow";
  if (first === "DIAKOM") return "blue";
  if (first === "NE_EVENT") return "violet";
  return null;
}

export function resolveEventColor(
  eventColor: string | null | undefined,
  owners: CatalogOwnerValue[] | null | undefined,
): { id: EventColorId | null; fill: string; ink: string } {
  const explicit =
    eventColor && isEventColorId(eventColor) ? eventColor : null;
  const id = explicit ?? defaultEventColorId(owners);
  if (!id) return { id: null, fill: "", ink: ON_FILL };
  const preset = EVENT_COLOR_PRESETS[id];
  return { id, fill: preset.fill, ink: preset.ink };
}

/**
 * Цвет полоски мероприятия: индивидуальный → цвет менеджера → фирма.
 * Пустая / невалидная строка на Quote = как раньше (только менеджер/фирма).
 */
export function resolveQuoteEventColor(
  quoteEventColor: string | null | undefined,
  managerEventColor: string | null | undefined,
  owners: CatalogOwnerValue[] | null | undefined,
): { id: EventColorId | null; fill: string; ink: string } {
  const preferred =
    quoteEventColor && isEventColorId(quoteEventColor)
      ? quoteEventColor
      : managerEventColor;
  return resolveEventColor(preferred, owners);
}
