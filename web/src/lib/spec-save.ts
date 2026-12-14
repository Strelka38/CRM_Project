/** Конфликт: серверная спецификация новее и не была перезаписана. */
export const SPEC_REVISION_CONFLICT_ERROR =
  "Спецификацию уже сохранили в другом окне. Свежая версия на сервере не перезаписана — правки на этом экране не отправлены.";

export function readSpecRevisionId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Нет ревизии на обеих сторонах — тоже совпадение (первое сохранение). */
export function specRevisionMatches(
  latestId: string | null,
  baseId: string | null,
): boolean {
  return latestId === baseId;
}

export type SpecSavePlan =
  | { kind: "apply"; specRevisionId: string | null }
  | { kind: "keep-local"; specRevisionId: string | null }
  | { kind: "conflict"; message: string }
  | { kind: "failed"; message: string };

/**
 * Успех отдаёт id новой ревизии. Если за время запроса документ на экране
 * изменился, строки из ответа не подставляются — id всё равно становится базой
 * следующего сохранения. Конфликт id не возвращает: его нельзя записать поверх
 * свежих правок.
 */
export function planSpecSave(input: {
  status: number;
  body: unknown;
  epochAtSend: number;
  epochNow: number;
  conflictMessage: string;
  fallbackError: string;
}): SpecSavePlan {
  const record =
    input.body && typeof input.body === "object"
      ? (input.body as { error?: unknown; specRevisionId?: unknown })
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
  const specRevisionId = readSpecRevisionId(record.specRevisionId);
  if (input.epochNow !== input.epochAtSend) {
    return { kind: "keep-local", specRevisionId };
  }
  return { kind: "apply", specRevisionId };
}
