import type { Prisma } from "@prisma/client";

/** Сообщение конфликта: серверная смета новее и не была перезаписана. */
export const QUOTE_CONTENT_CONFLICT_ERROR =
  "Смету уже сохранили в другом окне. Свежая версия на сервере не перезаписана — правки на этом экране не отправлены.";

export function readContentRevision(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return null;
  }
  return value;
}

/** Фильтр UPDATE. Нет числа — частичный вызов без ревизии, строка не сравнивается. */
export function contentRevisionWhere(
  base: number | undefined,
): { contentRevision: number } | undefined {
  return typeof base === "number" ? { contentRevision: base } : undefined;
}

/**
 * Сдвиг ревизии в том же UPDATE. Частичный писатель снимок не присылает
 * и базу не сравнивает: открытый редактор получит 409 на своём сохранении.
 */
export function withContentRevisionBump<T extends Prisma.QuoteUpdateInput>(
  data: T,
): T & { contentRevision: { increment: 1 } } {
  return { ...data, contentRevision: { increment: 1 } };
}

/** Нет изменения документа — ревизию не двигаем (чтение или служебный счётчик). */
export function withContentRevisionBumpWhen<T extends Prisma.QuoteUpdateInput>(
  changesDocument: boolean,
  data: T,
): T | (T & { contentRevision: { increment: 1 } }) {
  if (!changesDocument) return data;
  return withContentRevisionBump(data);
}

/** Замена зон или строк без ревизии клиента не должна проходить. */
export function zoneReplaceNeedsRevision(input: {
  hasZones: boolean;
  hasBlocks: boolean;
  base: number | undefined;
}): boolean {
  return (input.hasZones || input.hasBlocks) && typeof input.base !== "number";
}

export type ContentRevisionWriteResult =
  | { ok: true }
  | { ok: false; status: 404; error: string }
  | {
      ok: false;
      status: 409;
      error: string;
      contentRevision: number;
    };

/** Разбор результата условного UPDATE. В 409 — ревизия из базы, не база клиента. */
export function interpretContentRevisionWrite(input: {
  updatedCount: number;
  current: number | null;
}): ContentRevisionWriteResult {
  if (input.updatedCount === 1) return { ok: true };
  if (input.current === null) {
    return { ok: false, status: 404, error: "Not found" };
  }
  return {
    ok: false,
    status: 409,
    error: QUOTE_CONTENT_CONFLICT_ERROR,
    contentRevision: input.current,
  };
}

export type SaveRevisionPlan =
  | { kind: "saved"; contentRevision: number }
  | { kind: "conflict"; message: string }
  | { kind: "failed"; message: string };

/**
 * Успех берёт ревизию из ответа. Конфликт не возвращает ревизию:
 * клиент не должен принять её и записать поверх свежего документа.
 */
export function planSaveRevision(input: {
  status: number;
  body: unknown;
  base: number;
  conflictMessage: string;
  fallbackError: string;
}): SaveRevisionPlan {
  const record =
    input.body && typeof input.body === "object"
      ? (input.body as { error?: unknown; contentRevision?: unknown })
      : {};
  const serverMessage =
    typeof record.error === "string" ? record.error : null;
  if (input.status === 409) {
    return {
      kind: "conflict",
      message: serverMessage || input.conflictMessage,
    };
  }
  if (input.status < 200 || input.status >= 300) {
    return {
      kind: "failed",
      message: serverMessage || input.fallbackError,
    };
  }
  const revision = readContentRevision(record.contentRevision);
  return {
    kind: "saved",
    contentRevision: revision === null ? input.base + 1 : revision,
  };
}

export type AutosaveDecision = "wait" | "baseline" | "skip" | "save";

/** Первая наблюдённая копия после загрузки — baseline, не PATCH. */
export function autosaveDecision(input: {
  canAutosave: boolean;
  loading: boolean;
  hasDocument: boolean;
  holdingLoad: boolean;
  blockedEmptyZones: boolean;
  conflict: boolean;
  savedSignature: string | null;
  nextSignature: string;
}): AutosaveDecision {
  if (!input.canAutosave || input.loading || !input.hasDocument || input.holdingLoad) {
    return "wait";
  }
  if (input.blockedEmptyZones) return "wait";
  if (input.conflict) return "skip";
  if (input.savedSignature === null) return "baseline";
  if (input.savedSignature === input.nextSignature) return "skip";
  return "save";
}

/** Строка Quote держится до конца транзакции: чтение снимка и замена не пересекаются. */
export async function lockQuoteRow(
  tx: Prisma.TransactionClient,
  quoteId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Quote" WHERE id = ${quoteId} FOR UPDATE
  `;
  return rows.length > 0;
}

export function createSerialQueue() {
  let tail: Promise<void> = Promise.resolve();
  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      const run = tail.then(task, task);
      tail = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    idle(): Promise<void> {
      return tail;
    },
  };
}

export type QuoteLeaveSaveDecision = "stay" | "skip" | "save";

/**
 * Перед уходом со сметы: без правок не PATCH, конфликт или нет права —
 * остаёмся. Историческая смета без площадки с тем же снимком тоже skip.
 */
export function quoteLeaveSaveDecision(input: {
  canAutosave: boolean;
  conflict: boolean;
  savedSignature: string | null;
  nextSignature: string;
}): QuoteLeaveSaveDecision {
  if (input.conflict) return "stay";
  if (input.savedSignature === null) return "stay";
  if (input.savedSignature === input.nextSignature) return "skip";
  if (!input.canAutosave) return "stay";
  return "save";
}
