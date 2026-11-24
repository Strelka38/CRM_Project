export function formatMoney(value: number, fractionDigits = 0): string {
  const digits = fractionDigits > 0 ? fractionDigits : 0;
  const shown = digits === 0 ? Math.round(value) : value;
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(shown);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 1,
  }).format(value);
}

export function todayLabel(): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  }).format(new Date());
}

export function proposalTitle(number: string, date = todayLabel()): string {
  return `Коммерческое предложение № ${number || "—"} от ${date}`;
}

export function safeFilename(parts: string[]): string {
  const raw = parts.filter(Boolean).join("_").replace(/\s+/g, "_");
  return raw.replace(/[^\w\-а-яА-ЯёЁ]+/gi, "").slice(0, 80) || "KP";
}
