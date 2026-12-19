/** Быстрое создание заказчика и площадки из сметы: имя, дубли, контакт. */

export function directoryCreateName(raw: string): string {
  return raw.trim();
}

export function namesMatch(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function findExactNamed<T>(
  rows: readonly T[],
  name: string,
  label: (row: T) => string,
): T | null {
  const needle = directoryCreateName(name);
  if (!needle) return null;
  return rows.find((row) => namesMatch(label(row), needle)) ?? null;
}

/** Telegram в карточке клиента хранится в комментарии: отдельного поля нет. */
export function clientCommentFromFields(telegram: string, comment: string): string {
  const nick = telegram.trim();
  const note = comment.trim();
  if (nick && note) return `Telegram: ${nick}\n${note}`;
  if (nick) return `Telegram: ${nick}`;
  return note;
}

export function directoryApiError(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object" || !("error" in data)) return fallback;
  const error = (data as { error: unknown }).error;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

export function pickCreatedContactId(
  contacts: ReadonlyArray<{ id: string }>,
  fields: { contactName: string; phone: string },
): string | null {
  if (!fields.contactName.trim() && !fields.phone.trim()) return null;
  return contacts[0]?.id ?? null;
}

export function asDirectoryRows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}
