import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { PendingConfirm } from "./types";

export function CatalogDeleteConfirm({
  pendingConfirm,
  confirmBusy,
  setPendingConfirm,
  runConfirmedAction,
}: {
  pendingConfirm: PendingConfirm | null;
  confirmBusy: boolean;
  setPendingConfirm: (next: PendingConfirm | null) => void;
  runConfirmedAction: () => Promise<void>;
}) {
  return (
    <ConfirmDialog
      open={pendingConfirm != null}
      title={
        pendingConfirm?.kind === "category"
          ? "Удалить раздел?"
          : pendingConfirm?.kind === "kit"
            ? "Удалить комплект?"
            : "Удалить позицию?"
      }
      message={
        pendingConfirm?.kind === "category"
          ? `Раздел «${pendingConfirm.name}», все подразделы и позиции в них исчезнут из каталога. Продолжить?`
          : pendingConfirm?.kind === "kit"
            ? `Комплект «${pendingConfirm.name}» будет удалён из каталога. Продолжить?`
            : `Позиция «${pendingConfirm?.name ?? ""}» будет удалена из каталога. Продолжить?`
      }
      confirmLabel="Удалить"
      cancelLabel="Отмена"
      busy={confirmBusy}
      onCancel={() => {
        if (!confirmBusy) setPendingConfirm(null);
      }}
      onConfirm={() => void runConfirmedAction()}
    />
  );
}
