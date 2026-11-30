"use client";

import { QuoteDocumentsPanel } from "@/components/QuoteDocumentsModal";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import { resolveEstimateDisclaimer } from "@/lib/commercial-terms";
import { exportContact } from "./quote-data";
import type {
  ClientContact,
  EditableBlock,
  ManagerOption,
  PatchMeta,
  QuoteMeta,
} from "./types";

/** Вкладка «Документы»: счета, акты, договор по данным сметы. */
export function QuoteDocsPane({
  quoteId,
  meta,
  zones,
  blocks,
  amount,
  canEdit,
  managers,
  visibleContacts,
  templateNote,
  patchMeta,
  onEstimateDisclaimerChange,
}: {
  quoteId: string;
  meta: QuoteMeta;
  zones: ZoneTab[];
  blocks: EditableBlock[];
  amount: number;
  canEdit: boolean;
  managers: ManagerOption[];
  visibleContacts: ClientContact[];
  templateNote: string;
  patchMeta: PatchMeta;
  onEstimateDisclaimerChange: (value: string) => void;
}) {
  return (
    <QuoteDocumentsPanel
      quoteId={quoteId}
      proposalNumber={meta.proposalNumber}
      eventName={meta.eventName}
      eventDate={meta.date}
      venue={meta.place}
      clientName={meta.client}
      clientId={meta.clientId}
      amount={amount}
      zones={zones}
      blocks={blocks}
      canEdit={canEdit}
      onInvoiceSentChange={(sent) =>
        patchMeta((prev) => ({ ...prev, invoiceSent: sent || prev.paid }))
      }
      estimateDisclaimer={meta.estimateDisclaimer}
      templateNote={templateNote}
      onEstimateDisclaimerChange={onEstimateDisclaimerChange}
      exportMeta={{
        proposalNumber: meta.proposalNumber,
        eventName: meta.eventName,
        date: meta.date,
        time: meta.time,
        place: meta.place,
        client: meta.client,
        clientId: meta.clientId,
        ...exportContact(meta, visibleContacts),
        ownerId: meta.ownerId,
        requestContact: meta.requestContact,
        managerName: meta.managerName,
        managerPhone: managers.find((m) => m.id === meta.ownerId)?.phone || "",
        cashless: meta.cashless,
        cashlessPercent: meta.cashlessPercent,
        durationDays: meta.durationDays,
        discountPercent: meta.discountPercent,
        notes: meta.notes,
        estimateDisclaimer: resolveEstimateDisclaimer(
          meta.estimateDisclaimer,
          templateNote,
        ),
      }}
    />
  );
}
