"use client";

import dynamic from "next/dynamic";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  ApplyTemplateModal,
  DuplicateQuoteModal,
  SaveTemplateModal,
} from "@/components/QuoteTemplateActions";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import { parseZonePricing, type ZonePricing } from "@/lib/zone-pricing";
import type { QuoteTemplateChoice } from "./quote-data";
import type { EditableBlock, ManagerOption, QuoteMeta } from "./types";

const QuoteSheetParams = dynamic(() =>
  import("@/components/QuoteSheetParams").then((m) => m.QuoteSheetParams),
);
const QuoteCopySheetModal = dynamic(() =>
  import("@/components/QuoteCopySheetModal").then((m) => m.QuoteCopySheetModal),
);

/** Модалки карточки сметы: параметры и копия листа, шаблоны, дубль, удаление. */
export function QuoteDialogs({
  quoteId,
  meta,
  zones,
  blocks,
  isManager,
  managers,
  paramsZoneId,
  onCloseParams,
  onSavePricing,
  copyZoneId,
  onCloseCopy,
  onCopied,
  templateOpen,
  onCloseTemplate,
  fromTemplateOpen,
  onCloseFromTemplate,
  onApplyTemplate,
  duplicateOpen,
  onCloseDuplicate,
  onDuplicated,
  deleteOpen,
  deleting,
  onConfirmDelete,
  onCancelDelete,
}: {
  quoteId: string;
  meta: QuoteMeta;
  zones: ZoneTab[];
  blocks: EditableBlock[];
  isManager: boolean;
  managers: ManagerOption[];
  paramsZoneId: string | null;
  onCloseParams: () => void;
  onSavePricing: (zoneId: string, pricing: ZonePricing) => void;
  copyZoneId: string | null;
  onCloseCopy: () => void;
  onCopied: (message: string) => void;
  templateOpen: boolean;
  onCloseTemplate: () => void;
  fromTemplateOpen: boolean;
  onCloseFromTemplate: () => void;
  onApplyTemplate: (template: QuoteTemplateChoice) => Promise<void>;
  duplicateOpen: boolean;
  onCloseDuplicate: () => void;
  onDuplicated: (id: string) => void;
  deleteOpen: boolean;
  deleting: boolean;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}) {
  const paramsZone = paramsZoneId
    ? zones.find((z) => z.id === paramsZoneId)
    : undefined;
  const copyZone = copyZoneId ? zones.find((z) => z.id === copyZoneId) : undefined;
  const defaultOwnerId = meta.ownerId || managers[0]?.id || "";

  return (
    <>
      {paramsZoneId ? (
        <QuoteSheetParams
          open
          zoneName={paramsZone?.name || "Лист"}
          value={parseZonePricing(paramsZone?.pricing)}
          onClose={onCloseParams}
          onSave={(pricing) => onSavePricing(paramsZoneId, pricing)}
        />
      ) : null}
      {copyZoneId ? (
        <QuoteCopySheetModal
          open
          quoteId={quoteId}
          zoneName={copyZone?.name || "Лист"}
          active={copyZone?.active !== false}
          pricing={parseZonePricing(copyZone?.pricing)}
          blocks={blocks
            .filter((b) => b.zoneId === copyZoneId)
            .map((b, index) => ({
              type: b.type,
              sortOrder: index,
              title: b.title,
              name: b.name,
              qty: b.qty,
              unitPrice: b.unitPrice,
              cashlessOverride: b.cashlessOverride,
              dayMode: b.dayMode ? String(b.dayMode) : null,
              dayCoefOverride: b.dayCoefOverride,
              catalogItemId: b.catalogItemId,
              kitId: b.kitId,
              itemKind: b.itemKind ?? null,
            }))}
          onClose={onCloseCopy}
          onCopied={onCopied}
        />
      ) : null}

      {isManager && (
        <>
          <SaveTemplateModal
            open={templateOpen}
            onClose={onCloseTemplate}
            quoteId={quoteId}
            managers={managers}
            defaultOwnerId={defaultOwnerId}
          />
          <ApplyTemplateModal
            open={fromTemplateOpen}
            onClose={onCloseFromTemplate}
            onApply={onApplyTemplate}
          />
          <DuplicateQuoteModal
            open={duplicateOpen}
            onClose={onCloseDuplicate}
            quoteId={quoteId}
            managers={managers}
            defaultOwnerId={defaultOwnerId}
            initialDate={meta.date}
            initialDays={meta.durationDays}
            onCreated={onDuplicated}
          />
          <ConfirmDialog
            open={deleteOpen}
            title="Удалить смету?"
            message={`Смета № ${meta.proposalNumber} и связанные данные будут удалены без возможности восстановления.`}
            busy={deleting}
            onConfirm={onConfirmDelete}
            onCancel={onCancelDelete}
          />
        </>
      )}
    </>
  );
}
