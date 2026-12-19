"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import {
  STANDARD_TEMPLATE_ID,
  baseTemplateNote,
  parseExportTemplates,
  resolveExportTemplateId,
} from "@/lib/export/export-templates";
import { managerOptions, parseClientContacts, type ApiUser } from "./quote-data";
import type { ClientContact, ManagerOption, QuoteMeta } from "./types";

export function useQuoteManagers(isManager: boolean) {
  const [managers, setManagers] = useState<ManagerOption[]>([]);
  useEffect(() => {
    if (!isManager) return;
    void fetch("/api/users")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: ApiUser[]) => {
        if (!Array.isArray(list)) return;
        setManagers(managerOptions(list));
      })
      .catch(() => {});
  }, [isManager]);
  return managers;
}

/**
 * Контакты заказчика для выпадающего списка. Если выбранного контакта
 * в карточке больше нет — сбрасываем его в смете.
 */
export function useClientContacts(
  clientId: string | null | undefined,
  setMeta: Dispatch<SetStateAction<QuoteMeta | null>>,
): ClientContact[] {
  const [clientContacts, setClientContacts] = useState<ClientContact[]>([]);
  const [contactsClientId, setContactsClientId] = useState<string | null>(null);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    void fetch(`/api/clients/${clientId}/contacts`)
      .then(async (res) => (res.ok ? res.json() : []))
      .then((data: unknown) => {
        if (cancelled) return;
        const list = parseClientContacts(data);
        setClientContacts(list);
        setContactsClientId(clientId);
        setMeta((prev) => {
          if (!prev || prev.clientId !== clientId || !prev.contactId) return prev;
          if (list.some((item) => item.id === prev.contactId)) return prev;
          return { ...prev, contactId: null };
        });
      })
      .catch(() => {
        if (!cancelled) setClientContacts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, setMeta]);

  return clientId && contactsClientId === clientId ? clientContacts : [];
}

/** Примечание под сметой из шаблона экспорта по умолчанию. */
export function useTemplateNote() {
  const [templateNote, setTemplateNote] = useState("");
  useEffect(() => {
    void fetch("/api/export-templates")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { templates?: unknown; defaultTemplateId?: string } | null) => {
        if (!data) return;
        const list = parseExportTemplates(data.templates);
        const id = resolveExportTemplateId(
          data.defaultTemplateId || STANDARD_TEMPLATE_ID,
          list,
        );
        const found = list.find((item) => item.id === id);
        const fromDefault =
          id !== STANDARD_TEMPLATE_ID ? found?.note?.trim() || "" : "";
        setTemplateNote(fromDefault || baseTemplateNote(list));
      })
      .catch(() => {});
  }, []);
  return templateNote;
}
