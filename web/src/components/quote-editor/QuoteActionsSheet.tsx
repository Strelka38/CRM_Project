"use client";

import { ActionSheet } from "@/components/ui";

/** Мобильная замена иконок в шапке: у каждого действия есть подпись. */
export function QuoteActionsSheet({
  open,
  onClose,
  proposalNumber,
  saving,
  deleting,
  onSave,
  onDuplicate,
  onSaveTemplate,
  onFromTemplate,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  proposalNumber: string;
  saving: boolean;
  deleting: boolean;
  onSave: () => void;
  onDuplicate: () => void;
  onSaveTemplate: () => void;
  onFromTemplate: () => void;
  onDelete: () => void;
}) {
  return (
    <ActionSheet
      open={open}
      onClose={onClose}
      title={`КП № ${proposalNumber}`}
      groups={[
        {
          items: [
            {
              label: saving ? "Сохранение…" : "Сохранить сейчас",
              disabled: saving,
              onSelect: onSave,
            },
            {
              label: "Копировать смету",
              hint: "Создать дубль с новыми датами",
              onSelect: onDuplicate,
            },
          ],
        },
        {
          title: "Шаблоны",
          items: [
            { label: "Сохранить как шаблон", onSelect: onSaveTemplate },
            {
              label: "Заполнить из шаблона",
              disabled: saving,
              onSelect: onFromTemplate,
            },
          ],
        },
        {
          items: [
            {
              label: "Удалить смету",
              danger: true,
              disabled: saving || deleting,
              onSelect: onDelete,
            },
          ],
        },
      ]}
    />
  );
}
