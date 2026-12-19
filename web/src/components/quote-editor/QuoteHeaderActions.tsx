"use client";

import { useRef } from "react";
import { ExportQuoteModal } from "@/components/ExportQuoteModal";
import { QuoteImportModal } from "@/components/QuoteImportModal";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import { Button } from "@/components/ui";
import {
  IconCopy,
  IconDeviceFloppy,
  IconDots,
  IconFileImport,
  IconFilePlus,
  IconTrash,
  ICON_SIZE,
} from "@/components/ui/icons";
import { isCalculationLifecycle } from "@/lib/lifecycle";
import type { SheetImportChoice } from "./api";
import { exportContact } from "./quote-data";
import type {
  ClientContact,
  EditableBlock,
  ManagerOption,
  QuoteMeta,
} from "./types";

export function calculationLink(quoteId: string, lifecycle: QuoteMeta["lifecycle"]) {
  const allowed = isCalculationLifecycle(lifecycle);
  const href = allowed && quoteId ? `/calculations/${quoteId}` : null;
  const title = href
    ? "Открыть калькуляцию"
    : allowed
      ? "Калькуляция ещё не создана"
      : lifecycle === "CANCELLED"
        ? "Калькуляция недоступна для отменённой сметы"
        : "Доступно после подтверждения сметы";
  return { href, title };
}

/** Импорт / экспорт / калькуляция и иконки действий со сметой (только менеджер). */
export function QuoteHeaderActions({
  quoteId,
  meta,
  zones,
  blocks,
  managers,
  visibleContacts,
  itemCount,
  saving,
  deleting,
  exportOpen,
  onToggleExport,
  onCloseExport,
  sheetImportOpen,
  sheetImporting,
  onOpenImport,
  onCloseImport,
  onImport,
  onOpenActions,
  onDuplicate,
  onSaveTemplate,
  onFromTemplate,
  onSave,
  onDelete,
  onOpenCalculation,
  openingCalculation = false,
}: {
  quoteId: string;
  meta: QuoteMeta;
  zones: ZoneTab[];
  blocks: EditableBlock[];
  managers: ManagerOption[];
  visibleContacts: ClientContact[];
  itemCount: number;
  saving: boolean;
  deleting: boolean;
  exportOpen: boolean;
  onToggleExport: () => void;
  onCloseExport: () => void;
  sheetImportOpen: boolean;
  sheetImporting: boolean;
  onOpenImport: () => void;
  onCloseImport: () => void;
  onImport: (choice: SheetImportChoice) => void;
  onOpenActions: () => void;
  onDuplicate: () => void;
  onSaveTemplate: () => void;
  onFromTemplate: () => void;
  onSave: () => void;
  onDelete: () => void;
  onOpenCalculation: () => void;
  openingCalculation?: boolean;
}) {
  const exportAnchorRef = useRef<HTMLDivElement>(null);
  const calculation = calculationLink(quoteId, meta.lifecycle);

  return (
    <>
      <div className="relative" ref={exportAnchorRef}>
        <button
          type="button"
          onClick={onOpenImport}
          className="h-8 min-h-8 shrink-0 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--panel)] px-2.5 text-xs font-medium whitespace-nowrap text-[var(--ink)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--panel-muted)] disabled:pointer-events-none disabled:opacity-50 sm:text-sm"
        >
          Импорт
        </button>
        <button
          type="button"
          disabled={itemCount === 0}
          aria-expanded={exportOpen}
          aria-haspopup="dialog"
          onClick={onToggleExport}
          className="h-8 min-h-8 shrink-0 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--panel)] px-2.5 text-xs font-medium whitespace-nowrap text-[var(--ink)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--panel-muted)] disabled:pointer-events-none disabled:opacity-50 sm:text-sm"
        >
          Экспорт
        </button>
        <ExportQuoteModal
          open={exportOpen}
          onClose={onCloseExport}
          anchorRef={exportAnchorRef}
          quoteId={quoteId}
          lifecycle={meta.lifecycle}
          meta={{
            proposalNumber: meta.proposalNumber,
            eventName: meta.eventName,
            date: meta.date,
            time: meta.time,
            place: meta.place,
            client: meta.client,
            clientId: meta.clientId,
            ...exportContact(meta, visibleContacts),
            venueId: meta.venueId,
            ownerId: meta.ownerId,
            requestContact: meta.requestContact,
            managerName: meta.managerName,
            managerPhone:
              managers.find((m) => m.id === meta.ownerId)?.phone || "",
            cashless: meta.cashless,
            cashlessPercent: meta.cashlessPercent,
            durationDays: meta.durationDays,
            discountPercent: meta.discountPercent,
            notes: meta.notes,
            estimateDisclaimer: meta.estimateDisclaimer,
            comment:
              meta.paymentComment.trim() ||
              meta.notes.map((note) => note.trim()).filter(Boolean).join("\n"),
          }}
          zones={zones}
          blocks={blocks}
        />
      </div>
      <QuoteImportModal
        open={sheetImportOpen}
        intoQuote
        busy={sheetImporting}
        onClose={onCloseImport}
        onConfirm={onImport}
      />
      <span title={calculation.title} className="inline-flex">
        <button
          type="button"
          disabled={!calculation.href || openingCalculation}
          title={calculation.title}
          aria-disabled={!calculation.href || openingCalculation}
          onClick={() => {
            if (!calculation.href || openingCalculation) return;
            onOpenCalculation();
          }}
          className="h-8 min-h-8 shrink-0 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--panel)] px-2.5 text-xs font-medium whitespace-nowrap text-[var(--ink)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--panel-muted)] disabled:pointer-events-none disabled:opacity-50 sm:text-sm"
        >
          Калькуляция
        </button>
      </span>
      {/* На мобильном шесть иконок без подписей нечитаемы — прячем
          их в шит, где у каждого действия есть название. */}
      <Button
        type="button"
        variant="icon"
        size="sm"
        className="h-8 min-h-8 w-8 md:hidden"
        onClick={onOpenActions}
        aria-label="Действия со сметой"
      >
        <IconDots size={ICON_SIZE.lg} />
      </Button>
      <div className="hidden flex-wrap justify-end gap-1.5 md:flex">
        <Button
          type="button"
          variant="icon"
          size="sm"
          onClick={onDuplicate}
          title="Копировать"
          aria-label="Копировать"
        >
          <IconCopy />
        </Button>
        <Button
          type="button"
          variant="icon"
          size="sm"
          onClick={onSaveTemplate}
          title="В шаблон"
          aria-label="В шаблон"
        >
          <IconFilePlus />
        </Button>
        <Button
          type="button"
          variant="icon"
          size="sm"
          disabled={saving}
          onClick={onFromTemplate}
          title="Из шаблона"
          aria-label="Из шаблона"
        >
          <IconFileImport />
        </Button>
        <Button
          type="button"
          variant="icon"
          size="sm"
          disabled={saving}
          onClick={onSave}
          title={saving ? "Сохранение…" : "Сохранить"}
          aria-label={saving ? "Сохранение…" : "Сохранить"}
        >
          <IconDeviceFloppy />
        </Button>
        <Button
          type="button"
          variant="icon"
          size="sm"
          disabled={saving || deleting}
          onClick={onDelete}
          title="Удалить смету"
          aria-label="Удалить смету"
          className="text-danger hover:bg-danger/15"
        >
          <IconTrash />
        </Button>
      </div>
    </>
  );
}
