/** Конфликт: серверная калькуляция новее и не была перезаписана. */
export const CALCULATION_CONFLICT_ERROR =
  "Калькуляцию уже сохранили в другом окне. Свежая версия на сервере не перезаписана — правки на этом экране не отправлены.";

export function readCalculationRevision(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return null;
  }
  return value;
}

/** Фильтр UPDATE: строка меняется только если клиент видел эту ревизию. */
export function calculationRevisionWhere(base: number): {
  calculationRevision: number;
} {
  return { calculationRevision: base };
}

export type CalculationRevisionWriteResult =
  | { ok: true }
  | { ok: false; status: 404; error: string }
  | {
      ok: false;
      status: 409;
      error: string;
      calculationRevision: number;
    };

/** Разбор условного UPDATE. В 409 — ревизия из базы, не база клиента. */
export function interpretCalculationRevisionWrite(input: {
  updatedCount: number;
  current: number | null;
}): CalculationRevisionWriteResult {
  if (input.updatedCount === 1) return { ok: true };
  if (input.current === null) {
    return { ok: false, status: 404, error: "Not found" };
  }
  return {
    ok: false,
    status: 409,
    error: CALCULATION_CONFLICT_ERROR,
    calculationRevision: input.current,
  };
}

export type CalculationSavePlan =
  | { kind: "apply"; calculationRevision: number }
  | { kind: "keep-local"; calculationRevision: number }
  | { kind: "conflict"; message: string }
  | { kind: "failed"; message: string };

/**
 * Успех берёт ревизию из `baseCalculationRevision` ответа. Если за время
 * запроса на экране появились новые правки, тело ответа не применяется —
 * ревизия всё равно становится базой следующего сохранения. Конфликт ревизию
 * не возвращает: её нельзя записать поверх свежего документа.
 */
export function planCalculationSave(input: {
  status: number;
  body: unknown;
  base: number;
  epochAtSend: number;
  epochNow: number;
  conflictMessage: string;
  fallbackError: string;
}): CalculationSavePlan {
  const record =
    input.body && typeof input.body === "object"
      ? (input.body as { error?: unknown; baseCalculationRevision?: unknown })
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
  const revision = readCalculationRevision(record.baseCalculationRevision);
  const calculationRevision = revision === null ? input.base + 1 : revision;
  if (input.epochNow !== input.epochAtSend) {
    return { kind: "keep-local", calculationRevision };
  }
  return { kind: "apply", calculationRevision };
}

/** Тело PATCH. База ревизии едет с любым набором overrides. */
export function calculationPatchBody(
  overrides: Record<string, unknown>,
  baseCalculationRevision: number,
): Record<string, unknown> {
  return { ...overrides, baseCalculationRevision };
}

/** Ответ уже не к этому экрану: успели загрузить сервер или получен конфликт. */
export function calculationSaveIsCurrent(input: {
  appliedAtSend: number;
  appliedNow: number;
  requestedAtSend: number;
  requestedNow: number;
  conflict: boolean;
}): boolean {
  return (
    !input.conflict &&
    input.appliedNow === input.appliedAtSend &&
    input.requestedNow === input.requestedAtSend
  );
}

/** Конфликт и ошибка оставляют прежнюю базу. Успех берёт ревизию плана. */
export function revisionAfterSave(
  base: number,
  plan: CalculationSavePlan,
): number {
  if (plan.kind === "apply" || plan.kind === "keep-local") {
    return plan.calculationRevision;
  }
  return base;
}
