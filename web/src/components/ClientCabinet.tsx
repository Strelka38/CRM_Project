"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { LayoutDensityToggle } from "@/components/LayoutDensityToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ClientEventChat } from "@/components/ClientEventChat";
import { Button } from "@/components/ui";
import { useLayoutDensity } from "@/components/LayoutDensityProvider";

type Contact = { id?: string; name: string; phone: string; email: string };

type QuoteRow = {
  id: string;
  eventName: string;
  date: string;
  clientBrief: string;
  preview: string;
  href: string | null;
};

type RequestRow = { id: string; title: string; when: string; body: string };

type Profile = {
  companyName: string;
  legalName: string;
  about: string;
  note: string;
  contacts: Contact[];
};

type Cabinet = {
  account: { name: string; email: string; eventChat: boolean };
  profile: Profile | null;
  quotes: QuoteRow[];
  requests: RequestRow[];
  chats: QuoteRow[];
};

type Tab = "profile" | "request" | "chats";

export function ClientCabinet({ onLogout }: { onLogout: () => void }) {
  const { showingDesktop } = useLayoutDensity();
  const [tab, setTab] = useState<Tab>("request");
  const [data, setData] = useState<Cabinet | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [legalName, setLegalName] = useState("");
  const [about, setAbout] = useState("");
  const [note, setNote] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [profileBusy, setProfileBusy] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventEndDate, setEventEndDate] = useState("");
  const [contact, setContact] = useState("");
  const [files, setFiles] = useState<FileList | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [briefFor, setBriefFor] = useState<QuoteRow | null>(null);
  const [briefText, setBriefText] = useState("");
  const [briefBusy, setBriefBusy] = useState(false);
  const [chat, setChat] = useState<{ id: string; title: string } | null>(null);
  const briefRef = useRef<HTMLTextAreaElement>(null);

  async function load() {
    const res = await fetch("/api/client/session");
    const payload = (await res.json()) as Cabinet;
    if (!payload.account) return;
    setData(payload);
    setLegalName(payload.profile?.legalName ?? "");
    setAbout(payload.profile?.about ?? "");
    setNote(payload.profile?.note ?? "");
    setContacts(payload.profile?.contacts ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!data) return;
    const id = new URLSearchParams(window.location.search).get("brief");
    if (!id) return;
    const quote = data.quotes.find((row) => row.id === id);
    if (!quote) return;
    setBriefFor(quote);
    setBriefText(quote.clientBrief || "");
  }, [data]);

  useEffect(() => {
    if (!briefFor) return;
    briefRef.current?.focus();
  }, [briefFor]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setProfileBusy(true);
    setError("");
    const res = await fetch("/api/client/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ legalName, about, note, contacts }),
    });
    setProfileBusy(false);
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(payload?.error || "Профиль не сохранился");
      return;
    }
    setMessage("Профиль сохранён");
    await load();
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError("");
    setMessage("");
    const form = new FormData();
    form.set("body", body);
    form.set("eventWhen", subject);
    form.set("eventDate", eventDate);
    form.set("eventEndDate", eventEndDate);
    form.set("contact", contact);
    if (files) {
      for (const file of Array.from(files)) form.append("file", file);
    }
    const res = await fetch("/api/client/requests", { method: "POST", body: form });
    setSending(false);
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(payload?.error || "Заявка не ушла");
      return;
    }
    setBody("");
    setSubject("");
    setEventDate("");
    setEventEndDate("");
    setContact("");
    setFiles(null);
    setFileKey((value) => value + 1);
    setMessage("Заявку отправили");
    await load();
  }

  function openBrief(quote: QuoteRow) {
    setBriefFor(quote);
    setBriefText(quote.clientBrief || "");
    setError("");
  }

  async function saveBrief() {
    if (!briefFor) return;
    setBriefBusy(true);
    setError("");
    const res = await fetch(`/api/client/quotes/${briefFor.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientBrief: briefText }),
    });
    setBriefBusy(false);
    if (!res.ok) {
      setError("ТЗ не сохранилось");
      return;
    }
    setData((prev) =>
      prev
        ? {
            ...prev,
            quotes: prev.quotes.map((quote) =>
              quote.id === briefFor.id ? { ...quote, clientBrief: briefText } : quote,
            ),
          }
        : prev,
    );
    setBriefFor(null);
  }

  if (!data) {
    return <p className="px-4 py-10 text-sm text-[var(--muted)]">Загрузка…</p>;
  }

  const title =
    tab === "profile" ? "Профиль" : tab === "request" ? "Заявка" : "Чаты";

  return (
    <div className={`mx-auto flex min-h-dvh w-full flex-col ${showingDesktop ? "max-w-3xl" : "max-w-lg"}`}>
      <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-5">
        <div className="min-w-0">
          <p className="truncate text-sm text-[var(--muted)]">
            {data.profile?.companyName || data.account.name || data.account.email}
          </p>
          <h1 className="text-[length:var(--fs-h1)] font-medium tracking-tight">{title}</h1>
        </div>
        <div className="flex items-center gap-1">
          <LayoutDensityToggle compact />
          <ThemeToggle variant="page" />
          <Button type="button" variant="ghost" size="sm" onClick={onLogout}>
            Выйти
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-24 pt-2">
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        {message ? <p className="text-sm text-[var(--muted)]">{message}</p> : null}

        {tab === "profile" ? (
          <ProfilePane
            linked={Boolean(data.profile)}
            legalName={legalName}
            about={about}
            note={note}
            contacts={contacts}
            quotes={data.quotes}
            busy={profileBusy}
            onLegalName={setLegalName}
            onAbout={setAbout}
            onNote={setNote}
            onContacts={setContacts}
            onSubmit={saveProfile}
            onBrief={openBrief}
          />
        ) : null}

        {tab === "request" ? (
          <RequestPane
            showingDesktop={showingDesktop}
            subject={subject}
            body={body}
            eventDate={eventDate}
            eventEndDate={eventEndDate}
            contact={contact}
            fileKey={fileKey}
            sending={sending}
            requests={data.requests}
            onSubject={setSubject}
            onBody={setBody}
            onEventDate={setEventDate}
            onEventEndDate={setEventEndDate}
            onContact={setContact}
            onFiles={setFiles}
            onSubmit={send}
          />
        ) : null}

        {tab === "chats" ? (
          <ChatPane
            enabled={data.account.eventChat}
            chats={data.chats}
            onOpen={(row) =>
              setChat({ id: row.id, title: row.eventName || "Мероприятие" })
            }
          />
        ) : null}
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--bg-elevated)]"
        aria-label="Разделы кабинета"
        style={{ paddingBottom: "max(0.4rem, env(safe-area-inset-bottom))" }}
      >
        <div className={`mx-auto flex ${showingDesktop ? "max-w-3xl" : "max-w-lg"}`}>
          <TabButton id="profile" current={tab} label="Профиль" onSelect={setTab}>
            <IconPerson />
          </TabButton>
          <TabButton id="request" current={tab} label="Заявка" onSelect={setTab}>
            <IconRequest />
          </TabButton>
          <TabButton id="chats" current={tab} label="Чаты" onSelect={setTab}>
            <IconChat />
          </TabButton>
        </div>
      </nav>

      {briefFor ? (
        <div className="fixed inset-0 z-40 flex items-end" role="dialog" aria-modal="true" aria-label="ТЗ">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Закрыть"
            onClick={() => setBriefFor(null)}
          />
          <div
            className={`relative mx-auto flex w-full flex-col gap-3 rounded-t-xl border border-[var(--line)] bg-[var(--panel)] px-4 pb-6 pt-4 ${
              showingDesktop ? "max-w-3xl" : "max-w-lg"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="min-w-0 truncate text-sm font-medium">
                ТЗ · {briefFor.eventName || "Мероприятие"}
              </h2>
              <button
                type="button"
                className="text-sm text-[var(--muted)]"
                onClick={() => setBriefFor(null)}
              >
                Закрыть
              </button>
            </div>
            <textarea
              ref={briefRef}
              className="field py-2 text-sm"
              style={{ minHeight: "9rem" }}
              maxLength={8000}
              value={briefText}
              onChange={(event) => setBriefText(event.target.value)}
            />
            <Button type="button" disabled={briefBusy} onClick={() => void saveBrief()}>
              {briefBusy ? "Сохранение…" : "Сохранить"}
            </Button>
          </div>
        </div>
      ) : null}

      {chat ? (
        <ClientEventChat
          quoteId={chat.id}
          title={chat.title}
          onClose={() => setChat(null)}
        />
      ) : null}
    </div>
  );
}

function ProfilePane({
  linked,
  legalName,
  about,
  note,
  contacts,
  quotes,
  busy,
  onLegalName,
  onAbout,
  onNote,
  onContacts,
  onSubmit,
  onBrief,
}: {
  linked: boolean;
  legalName: string;
  about: string;
  note: string;
  contacts: Contact[];
  quotes: QuoteRow[];
  busy: boolean;
  onLegalName: (value: string) => void;
  onAbout: (value: string) => void;
  onNote: (value: string) => void;
  onContacts: (value: Contact[]) => void;
  onSubmit: (event: FormEvent) => void;
  onBrief: (quote: QuoteRow) => void;
}) {
  if (!linked) {
    return (
      <p className="text-sm text-[var(--muted)]">
        Кабинет ещё не привязан к компании. Напишите менеджеру.
      </p>
    );
  }
  return (
    <>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Юридическое название
          <input
            className="field"
            value={legalName}
            onChange={(event) => onLegalName(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Описание
          <textarea
            className="field min-h-20 py-2"
            value={about}
            maxLength={2000}
            onChange={(event) => onAbout(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Оставить нам
          <textarea
            className="field min-h-20 py-2"
            value={note}
            maxLength={4000}
            placeholder="Любая информация, которую нужно держать под рукой"
            onChange={(event) => onNote(event.target.value)}
          />
        </label>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium">Контакты</h2>
            <button
              type="button"
              className="text-sm text-[var(--accent)]"
              onClick={() =>
                onContacts([...contacts, { name: "", phone: "", email: "" }])
              }
            >
              Добавить
            </button>
          </div>
          {contacts.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Пока нет контактов для связи</p>
          ) : null}
          {contacts.map((row, index) => (
            <div key={row.id || `new-${index}`} className="grid gap-2 border-t border-[var(--line)] pt-2">
              <input
                className="field"
                value={row.name}
                placeholder="Имя"
                onChange={(event) =>
                  onContacts(
                    contacts.map((item, i) =>
                      i === index ? { ...item, name: event.target.value } : item,
                    ),
                  )
                }
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  className="field"
                  value={row.phone}
                  placeholder="Телефон"
                  onChange={(event) =>
                    onContacts(
                      contacts.map((item, i) =>
                        i === index ? { ...item, phone: event.target.value } : item,
                      ),
                    )
                  }
                />
                <input
                  className="field"
                  value={row.email}
                  placeholder="Почта"
                  onChange={(event) =>
                    onContacts(
                      contacts.map((item, i) =>
                        i === index ? { ...item, email: event.target.value } : item,
                      ),
                    )
                  }
                />
              </div>
              <button
                type="button"
                className="self-start text-xs text-[var(--muted)]"
                onClick={() => onContacts(contacts.filter((_, i) => i !== index))}
              >
                Убрать
              </button>
            </div>
          ))}
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? "Сохранение…" : "Сохранить профиль"}
        </Button>
      </form>

      <section className="flex flex-col">
        <h2 className="mb-1 text-sm font-medium">Проекты</h2>
        {quotes.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Пока нет проектов</p>
        ) : null}
        {quotes.map((quote) => {
          const title = quote.eventName || "Без названия";
          return (
            <div
              key={quote.id}
              className="flex items-center gap-3 border-t border-[var(--line)] py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs tabular-nums text-[var(--muted)]">
                  {quote.date || "Дата не указана"}
                </p>
                {quote.href ? (
                  <a href={quote.href} className="block truncate text-sm">
                    {title}
                  </a>
                ) : (
                  <p className="truncate text-sm">{title}</p>
                )}
              </div>
              <button
                type="button"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm text-[var(--accent)] hover:bg-[var(--header-hover)]"
                aria-label={`ТЗ: ${title}`}
                onClick={() => onBrief(quote)}
              >
                <IconBrief filled={Boolean(quote.clientBrief.trim())} />
                ТЗ
              </button>
            </div>
          );
        })}
      </section>
    </>
  );
}

function RequestPane({
  showingDesktop,
  subject,
  body,
  eventDate,
  eventEndDate,
  contact,
  fileKey,
  sending,
  requests,
  onSubject,
  onBody,
  onEventDate,
  onEventEndDate,
  onContact,
  onFiles,
  onSubmit,
}: {
  showingDesktop: boolean;
  subject: string;
  body: string;
  eventDate: string;
  eventEndDate: string;
  contact: string;
  fileKey: number;
  sending: boolean;
  requests: RequestRow[];
  onSubject: (value: string) => void;
  onBody: (value: string) => void;
  onEventDate: (value: string) => void;
  onEventEndDate: (value: string) => void;
  onContact: (value: string) => void;
  onFiles: (value: FileList | null) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Тема
          <input
            className="field"
            value={subject}
            onChange={(event) => onSubject(event.target.value)}
            placeholder="Подключение, свет, звук"
          />
        </label>
        <div className={showingDesktop ? "grid grid-cols-2 gap-3" : "flex flex-col gap-3"}>
          <label className="flex flex-col gap-1 text-sm">
            С
            <input
              type="date"
              className="field"
              value={eventDate}
              onChange={(event) => onEventDate(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            По
            <input
              type="date"
              className="field"
              value={eventEndDate}
              min={eventDate || undefined}
              onChange={(event) => onEventEndDate(event.target.value)}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          Что нужно
          <textarea
            required
            className="field min-h-24 py-2"
            value={body}
            onChange={(event) => onBody(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Контакт для связи
          <input
            className="field"
            value={contact}
            onChange={(event) => onContact(event.target.value)}
            placeholder="Телефон или @telegram"
          />
        </label>
        <input
          key={fileKey}
          className="text-sm text-[var(--muted)]"
          type="file"
          multiple
          onChange={(event) => onFiles(event.target.files)}
        />
        <Button type="submit" disabled={sending}>
          {sending ? "Отправка…" : "Отправить"}
        </Button>
      </form>

      <section>
        <h2 className="mb-1 text-sm font-medium">Ещё не в проекте</h2>
        {requests.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Отправленных заявок без проекта нет</p>
        ) : null}
        {requests.map((request) => (
          <div key={request.id} className="border-t border-[var(--line)] py-2.5">
            <p className="text-sm">{request.title}</p>
            {request.when ? (
              <p className="text-xs tabular-nums text-[var(--muted)]">{request.when}</p>
            ) : null}
            <p className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{request.body}</p>
          </div>
        ))}
      </section>
    </>
  );
}

function ChatPane({
  enabled,
  chats,
  onOpen,
}: {
  enabled: boolean;
  chats: QuoteRow[];
  onOpen: (quote: QuoteRow) => void;
}) {
  if (!enabled) {
    return (
      <p className="text-sm text-[var(--muted)]">
        Чаты по мероприятиям пока закрыты. Их включает менеджер.
      </p>
    );
  }
  if (chats.length === 0) {
    return <p className="text-sm text-[var(--muted)]">Мероприятий с чатом пока нет</p>;
  }
  return (
    <div className="flex flex-col">
      {chats.map((chat) => (
        <button
          key={chat.id}
          type="button"
          className="border-t border-[var(--line)] py-2.5 text-left"
          onClick={() => onOpen(chat)}
        >
          <p className="text-sm">{chat.eventName || "Мероприятие"}</p>
          <p className="text-xs text-[var(--muted)]">
            {chat.date || "Без даты"}
            {chat.preview ? ` · ${chat.preview}` : ""}
          </p>
        </button>
      ))}
    </div>
  );
}

function TabButton({
  id,
  current,
  label,
  onSelect,
  children,
}: {
  id: Tab;
  current: Tab;
  label: string;
  onSelect: (tab: Tab) => void;
  children: ReactNode;
}) {
  const active = id === current;
  return (
    <button
      type="button"
      className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${
        active ? "text-[var(--accent)]" : "text-[var(--muted)]"
      }`}
      aria-current={active ? "page" : undefined}
      onClick={() => onSelect(id)}
    >
      {children}
      {label}
    </button>
  );
}

function IconPerson() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <circle cx="12" cy="8" r="3.2" />
      <path d="M5.5 19.2c1.2-2.6 3.4-3.7 6.5-3.7s5.3 1.1 6.5 3.7" strokeLinecap="round" />
    </svg>
  );
}

function IconRequest() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M7 4.5h7l4 4V19.5H7z" strokeLinejoin="round" />
      <path d="M14 4.5V9h4.5M9.5 13h5M9.5 16h3.5" strokeLinecap="round" />
    </svg>
  );
}

function IconChat() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M6 16.5 4 20l4.2-1.6A8 8 0 1 0 6 16.5Z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconBrief({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M6 4.5h8l4 4V19.5H6z" strokeLinejoin="round" />
      <path d="M14 4.5V9h4" strokeLinecap="round" />
      {filled ? <circle cx="17.5" cy="16.5" r="2" fill="currentColor" stroke="none" /> : null}
    </svg>
  );
}
