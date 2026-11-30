import { AutoTextarea } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

/** Списание выбранных единиц: причина и комментарий. */
export function WriteOffModal({
  writeOffOpen,
  setWriteOffOpen,
  writeOffReason,
  setWriteOffReason,
  writeOffComment,
  setWriteOffComment,
  writeOffError,
  bulkBusy,
  selectedUnitIds,
  confirmWriteOffUnits,
}: {
  writeOffOpen: boolean;
  setWriteOffOpen: (open: boolean) => void;
  writeOffReason: "DAMAGED" | "LOST";
  setWriteOffReason: (reason: "DAMAGED" | "LOST") => void;
  writeOffComment: string;
  setWriteOffComment: (comment: string) => void;
  writeOffError: string;
  bulkBusy: boolean;
  selectedUnitIds: Set<string>;
  confirmWriteOffUnits: () => Promise<void>;
}) {
  return (
    <Modal
      open={writeOffOpen}
      onClose={() => {
        if (!bulkBusy) setWriteOffOpen(false);
      }}
      title="Списать единицы"
      className="max-w-md"
    >
      <p className="mt-1 text-sm text-[var(--muted)]">
        Выбранные единицы будут сняты со склада как повреждённые или
        утерянные и больше не попадут в резерв.
      </p>
      <label className="mt-4 block text-sm">
        <span className="text-[var(--muted)]">Причина</span>
        <select
          className="field mt-1"
          value={writeOffReason}
          onChange={(e) =>
            setWriteOffReason(e.target.value === "LOST" ? "LOST" : "DAMAGED")
          }
        >
          <option value="DAMAGED">Повреждено</option>
          <option value="LOST">Утеряно</option>
        </select>
      </label>
      <label className="mt-3 block text-sm">
        <span className="text-[var(--muted)]">Комментарий</span>
        <AutoTextarea
          className="field mt-1"
          placeholder="Что случилось, где, когда…"
          value={writeOffComment}
          onChange={(e) => setWriteOffComment(e.target.value)}
        />
      </label>
      {writeOffError ? (
        <p className="mt-2 text-sm text-[var(--danger)]">{writeOffError}</p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={bulkBusy}
          onClick={() => setWriteOffOpen(false)}
        >
          Отмена
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={bulkBusy}
          onClick={() => void confirmWriteOffUnits()}
        >
          {bulkBusy ? "…" : `Списать (${selectedUnitIds.size})`}
        </Button>
      </div>
    </Modal>
  );
}
