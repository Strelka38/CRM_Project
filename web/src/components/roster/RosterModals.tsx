import { Button, Modal } from "@/components/ui";
import type { ConflictWarnState } from "./types";

/** Сотрудник занят / в выходном: показать пересечения, разрешить «всё равно». */
export function RosterConflictModal({
  conflictWarn,
  busy,
  onClose,
  onForce,
}: {
  conflictWarn: ConflictWarnState | null;
  busy: boolean;
  onClose: () => void;
  onForce: () => void;
}) {
  return (
    <Modal
      open={Boolean(conflictWarn)}
      onClose={onClose}
      title={
        conflictWarn?.dayOffs.length
          ? "У сотрудника выходной"
          : "Сотрудник уже занят"
      }
      className="max-w-md"
    >
      {conflictWarn && (
        <div className="mt-3 space-y-3">
          {conflictWarn.dayOffs.length > 0 && (
            <p className="text-sm">
              <span className="font-medium">{conflictWarn.userName}</span> в
              эти дни в выходном — назначить нельзя.
            </p>
          )}
          {conflictWarn.calendarBusy.map((c) => (
            <p key={c.id} className="text-sm text-[var(--ink)]">
              {c.date}: {c.kind === "RENTAL" ? "Аренда" : "Задача"} «{c.title}»
            </p>
          ))}
          {conflictWarn.conflicts.map((c) => (
            <p key={c.quoteId} className="text-sm text-[var(--ink)]">
              {c.overlapDates[0]}
              {c.overlapDates.length > 1
                ? ` — ${c.overlapDates[c.overlapDates.length - 1]}`
                : ""}
              : №{c.proposalNumber}{" "}
              {c.eventName.trim() ? `«${c.eventName.trim()}»` : ""}
            </p>
          ))}
          <p className="text-xs text-[var(--muted)]">
            {conflictWarn.dayOffs.length
              ? "Снимите выходной в календаре или выберите другого сотрудника."
              : "Можно всё равно назначить или выбрать другого сотрудника."}
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
            >
              Выбрать другого
            </Button>
            {conflictWarn.dayOffs.length === 0 && (
              <Button
                size="sm"
                disabled={busy}
                onClick={onForce}
              >
                Назначить всё равно
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Подтверждение правки прошедшего мероприятия. */
export function RosterPastConfirmModal({
  open,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Мероприятие уже прошло"
      className="max-w-md"
    >
      <div className="mt-3 space-y-3">
        <p className="text-sm">
          Мероприятие уже прошло. Всё равно изменить сотрудника?
        </p>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
          >
            Отмена
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={onConfirm}
          >
            Изменить
          </Button>
        </div>
      </div>
    </Modal>
  );
}
