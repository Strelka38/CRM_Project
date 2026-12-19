"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  asDirectoryRows,
  clientCommentFromFields,
  directoryApiError,
  directoryCreateName,
  findExactNamed,
  pickCreatedContactId,
} from "@/lib/quote-directory-create";

export type CreatedQuoteClient = {
  id: string;
  companyName: string;
  contactId: string | null;
};

export type CreatedQuoteVenue = {
  id: string;
  name: string;
};

type ClientHit = { id: string; companyName: string };
type VenueHit = { id: string; name: string };
type ContactHit = { id: string };

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block text-caption text-[var(--muted)]">
      {label}
      {children}
    </label>
  );
}

export function QuoteClientCreateModal({
  open,
  initialName,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialName: string;
  onClose: () => void;
  onCreated: (client: CreatedQuoteClient) => void;
}) {
  const [companyName, setCompanyName] = useState(initialName);
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [telegram, setTelegram] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<ClientHit | null>(null);

  function closeIfIdle() {
    if (busy) return;
    onClose();
  }

  async function selectExisting(hit: ClientHit) {
    onCreated({ id: hit.id, companyName: hit.companyName, contactId: null });
    onClose();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = directoryCreateName(companyName);
    if (!name) {
      setError("Укажите название компании");
      return;
    }
    setBusy(true);
    setError("");
    setDuplicate(null);
    try {
      const search = await fetch(`/api/clients?${new URLSearchParams({ q: name })}`);
      if (search.ok) {
        const hits = asDirectoryRows<ClientHit>(await search.json().catch(() => []));
        const existing = findExactNamed(hits, name, (row) => row.companyName);
        if (existing) {
          setDuplicate(existing);
          setError("Заказчик с таким названием уже есть");
          return;
        }
      }
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: name,
          contactName: contactName.trim(),
          phone: phone.trim(),
          comment: clientCommentFromFields(telegram, comment),
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data !== "object" || !("id" in data)) {
        setError(directoryApiError(data, "Не удалось создать заказчика"));
        return;
      }
      const created = data as { id: string; companyName?: string };
      let contactId: string | null = null;
      if (contactName.trim() || phone.trim()) {
        const contactsRes = await fetch(`/api/clients/${created.id}/contacts`);
        const contacts = contactsRes.ok
          ? asDirectoryRows<ContactHit>(await contactsRes.json().catch(() => []))
          : [];
        contactId = pickCreatedContactId(contacts, { contactName, phone });
      }
      onCreated({
        id: created.id,
        companyName: created.companyName?.trim() || name,
        contactId,
      });
      onClose();
    } catch {
      setError("Не удалось создать заказчика");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={closeIfIdle}
      title="Новый заказчик"
      className="max-w-md"
      footer={
        <>
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={closeIfIdle}>
            Отмена
          </Button>
          {duplicate ? (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void selectExisting(duplicate)}
            >
              Выбрать существующего
            </Button>
          ) : (
            <Button type="submit" form="quote-client-create" size="sm" disabled={busy}>
              {busy ? "Создание…" : "Создать и выбрать"}
            </Button>
          )}
        </>
      }
    >
      <form id="quote-client-create" className="grid gap-3" onSubmit={(e) => void submit(e)}>
        <Field label="Название компании">
          <input
            className="field mt-0.5 w-full text-sm"
            value={companyName}
            data-autofocus
            required
            disabled={busy}
            autoComplete="off"
            onChange={(e) => {
              setCompanyName(e.target.value);
              setDuplicate(null);
            }}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Контакт">
            <input
              className="field mt-0.5 w-full text-sm"
              value={contactName}
              disabled={busy}
              autoComplete="off"
              onChange={(e) => setContactName(e.target.value)}
            />
          </Field>
          <Field label="Телефон">
            <input
              className="field mt-0.5 w-full text-sm"
              value={phone}
              disabled={busy}
              autoComplete="off"
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Telegram">
          <input
            className="field mt-0.5 w-full text-sm"
            value={telegram}
            disabled={busy}
            autoComplete="off"
            placeholder="@username"
            onChange={(e) => setTelegram(e.target.value)}
          />
        </Field>
        <Field label="Комментарий">
          <textarea
            className="field mt-0.5 min-h-[4.5rem] w-full text-sm"
            value={comment}
            disabled={busy}
            onChange={(e) => setComment(e.target.value)}
          />
        </Field>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </form>
    </Modal>
  );
}

export function QuoteVenueCreateModal({
  open,
  initialName,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialName: string;
  onClose: () => void;
  onCreated: (venue: CreatedQuoteVenue) => void;
}) {
  const [name, setName] = useState(initialName);
  const [address, setAddress] = useState("");
  const [mapUrl, setMapUrl] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<VenueHit | null>(null);

  function closeIfIdle() {
    if (busy) return;
    onClose();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const venueName = directoryCreateName(name);
    if (!venueName) {
      setError("Укажите название площадки");
      return;
    }
    setBusy(true);
    setError("");
    setDuplicate(null);
    try {
      const search = await fetch(`/api/venues?${new URLSearchParams({ q: venueName })}`);
      if (search.ok) {
        const hits = asDirectoryRows<VenueHit>(await search.json().catch(() => []));
        const existing = findExactNamed(hits, venueName, (row) => row.name);
        if (existing) {
          setDuplicate(existing);
          setError("Площадка с таким названием уже есть");
          return;
        }
      }
      const res = await fetch("/api/venues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: venueName,
          address: address.trim(),
          mapUrl: mapUrl.trim(),
          comment: comment.trim(),
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data !== "object" || !("id" in data)) {
        setError(directoryApiError(data, "Не удалось создать площадку"));
        return;
      }
      const created = data as { id: string; name?: string };
      onCreated({
        id: created.id,
        name: created.name?.trim() || venueName,
      });
      onClose();
    } catch {
      setError("Не удалось создать площадку");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={closeIfIdle}
      title="Новая площадка"
      className="max-w-md"
      footer={
        <>
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={closeIfIdle}>
            Отмена
          </Button>
          {duplicate ? (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => {
                onCreated({ id: duplicate.id, name: duplicate.name });
                onClose();
              }}
            >
              Выбрать существующую
            </Button>
          ) : (
            <Button type="submit" form="quote-venue-create" size="sm" disabled={busy}>
              {busy ? "Создание…" : "Создать и выбрать"}
            </Button>
          )}
        </>
      }
    >
      <form id="quote-venue-create" className="grid gap-3" onSubmit={(e) => void submit(e)}>
        <Field label="Название">
          <input
            className="field mt-0.5 w-full text-sm"
            value={name}
            data-autofocus
            required
            disabled={busy}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value);
              setDuplicate(null);
            }}
          />
        </Field>
        <Field label="Адрес">
          <input
            className="field mt-0.5 w-full text-sm"
            value={address}
            disabled={busy}
            autoComplete="off"
            onChange={(e) => setAddress(e.target.value)}
          />
        </Field>
        <Field label="Ссылка на карту">
          <input
            className="field mt-0.5 w-full text-sm"
            value={mapUrl}
            disabled={busy}
            autoComplete="off"
            onChange={(e) => setMapUrl(e.target.value)}
          />
        </Field>
        <Field label="Комментарий">
          <textarea
            className="field mt-0.5 min-h-[4.5rem] w-full text-sm"
            value={comment}
            disabled={busy}
            onChange={(e) => setComment(e.target.value)}
          />
        </Field>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </form>
    </Modal>
  );
}
