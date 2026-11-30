"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { CalendarEntryFormModal } from "@/components/CalendarEntryFormModal";
import { Button, PageHeader } from "@/components/ui";
import {
  normalizeOwners,
  OWNER_SHORT,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { OWNER_FILL } from "@/lib/event-color";

type RequestFile = { id: string; filename: string };
type RequestAuthor = {
  id: string;
  name: string;
  owners: CatalogOwnerValue[];
};
type RequestRow = {
  id: string;
  body: string;
  eventWhen: string;
  eventDate: string | null;
  eventEndDate: string | null;
  contact: string;
  seenAt: string | null;
  quoteId: string | null;
  calendarEntryId: string | null;
  createdAt: string;
  author: RequestAuthor | null;
  clientAccount: {
    name: string;
    email: string;
    client: { id: string; companyName: string } | null;
  } | null;
  files: RequestFile[];
};

type Manager = { id: string; name: string; owners: CatalogOwnerValue[] };

type Filter =
  | { kind: "all" }
  | { kind: "client"; key: string }
  | { kind: "manager"; id: string };

type ChatItem = {
  key: string;
  filter: Filter;
  title: string;
  owners: CatalogOwnerValue[];
  client: boolean;
  preview: string;
  at: string | null;
  unread: number;
  /** На телефоне чат без открытой заявки в список не попадает. */
  idle: boolean;
};

function ruDay(iso: string | null): string {
  if (!iso) return "";
  const [year, month, day] = iso.slice(0, 10).split("-");
  if (!year || !month || !day) return "";
  return `${day}.${month}.${year}`;
}

function dateSpan(start: string | null, end: string | null): string {
  const from = ruDay(start);
  const to = ruDay(end);
  if (from && to && to !== from) return `${from} — ${to}`;
  return from || to;
}

function dateKey(iso: string | null): string {
  return iso?.slice(0, 10) || "";
}

function inclusiveDays(start: string, end: string): number {
  const a = Date.parse(`${start.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${end.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 1;
  return Math.round((b - a) / 86_400_000) + 1;
}

function todayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function settled(row: RequestRow): boolean {
  return Boolean(row.seenAt || row.calendarEntryId || row.quoteId);
}

/** Открытая заявка: ещё не задача и не проект, дата мероприятия не прошла. */
function isOpenRequest(row: RequestRow): boolean {
  if (row.calendarEntryId || row.quoteId) return false;
  const end = dateKey(row.eventEndDate) || dateKey(row.eventDate);
  if (end && end < todayKey()) return false;
  return true;
}

function isClientRequest(row: RequestRow): boolean {
  return Boolean(row.clientAccount);
}

function previewLine(row: RequestRow): string {
  return (row.eventWhen.trim() || row.body).replace(/\s+/g, " ").trim();
}

function chatWhen(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}.${month}`;
}

function sameFilter(a: Filter, b: Filter): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "manager" && b.kind === "manager") return a.id === b.id;
  if (a.kind === "client" && b.kind === "client") return a.key === b.key;
  return true;
}

function clientCompanyTitle(account: NonNullable<RequestRow["clientAccount"]>): string {
  const company = account.client?.companyName?.trim();
  if (company) return company;
  const name = account.name?.trim();
  if (name) return name;
  return account.email.trim() || "Клиент";
}

/** Linked Client id when present, otherwise a normalized display name. */
function clientGroupKey(account: NonNullable<RequestRow["clientAccount"]>): string {
  const id = account.client?.id?.trim();
  if (id) return id;
  const label = clientCompanyTitle(account).replace(/\s+/g, " ").trim().toLocaleLowerCase("ru");
  return `name:${label}`;
}

function matchesFilter(row: RequestRow, filter: Filter): boolean {
  if (filter.kind === "all") return true;
  if (filter.kind === "client") {
    const account = row.clientAccount;
    return account != null && clientGroupKey(account) === filter.key;
  }
  return !isClientRequest(row) && row.author?.id === filter.id;
}

function byLatestOpenThenName(a: ChatItem, b: ChatItem): number {
  if (a.at && b.at && a.at !== b.at) return b.at.localeCompare(a.at);
  if (a.at && !b.at) return -1;
  if (!a.at && b.at) return 1;
  return a.title.localeCompare(b.title, "ru");
}

function buildChats(rows: RequestRow[], managers: Manager[]): ChatItem[] {
  const byId = new Map<
    string,
    {
      name: string;
      owners: CatalogOwnerValue[];
      latest: RequestRow | null;
      openLatest: RequestRow | null;
      unread: number;
      open: number;
    }
  >();
  for (const person of managers) {
    byId.set(person.id, {
      name: person.name,
      owners: normalizeOwners(person.owners),
      latest: null,
      openLatest: null,
      unread: 0,
      open: 0,
    });
  }
  const byClient = new Map<
    string,
    {
      name: string;
      latest: RequestRow | null;
      openLatest: RequestRow | null;
      unread: number;
      open: number;
    }
  >();
  let allOpenLatest: RequestRow | null = null;
  let allOpenUnread = 0;
  for (const row of rows) {
    const open = isOpenRequest(row);
    if (open) {
      if (!row.seenAt) allOpenUnread += 1;
      if (!allOpenLatest || row.createdAt > allOpenLatest.createdAt) allOpenLatest = row;
    }
    if (isClientRequest(row) && row.clientAccount) {
      const key = clientGroupKey(row.clientAccount);
      const slot = byClient.get(key) ?? {
        name: clientCompanyTitle(row.clientAccount),
        latest: null,
        openLatest: null,
        unread: 0,
        open: 0,
      };
      if (!slot.latest || row.createdAt > slot.latest.createdAt) slot.latest = row;
      const company = row.clientAccount.client?.companyName?.trim();
      if (company) slot.name = company;
      if (open) {
        slot.open += 1;
        if (!row.seenAt) slot.unread += 1;
        if (!slot.openLatest || row.createdAt > slot.openLatest.createdAt) slot.openLatest = row;
      }
      byClient.set(key, slot);
      continue;
    }
    const id = row.author?.id;
    if (!id) continue;
    const slot = byId.get(id) ?? {
      name: row.author?.name || "Менеджер",
      owners: normalizeOwners(row.author?.owners),
      latest: null,
      openLatest: null,
      unread: 0,
      open: 0,
    };
    if (!slot.latest || row.createdAt > slot.latest.createdAt) slot.latest = row;
    if (open) {
      slot.open += 1;
      if (!row.seenAt) slot.unread += 1;
      if (!slot.openLatest || row.createdAt > slot.openLatest.createdAt) slot.openLatest = row;
    }
    byId.set(id, slot);
  }

  const managersChats: ChatItem[] = [];
  for (const [id, slot] of byId) {
    // Нет ни одной заявки — человека в списке нет ни на десктопе, ни на телефоне.
    if (!slot.latest) continue;
    const shown = slot.openLatest ?? slot.latest;
    managersChats.push({
      key: id,
      filter: { kind: "manager", id },
      title: slot.name,
      owners: slot.owners,
      client: false,
      preview: previewLine(shown),
      at: slot.openLatest?.createdAt ?? null,
      unread: slot.unread,
      idle: slot.open === 0,
    });
  }
  managersChats.sort(byLatestOpenThenName);

  const clientChats: ChatItem[] = [];
  for (const [key, slot] of byClient) {
    if (!slot.latest) continue;
    const shown = slot.openLatest ?? slot.latest;
    clientChats.push({
      key: `client:${key}`,
      filter: { kind: "client", key },
      title: slot.name,
      owners: [],
      client: true,
      preview: previewLine(shown),
      at: slot.openLatest?.createdAt ?? null,
      unread: slot.unread,
      idle: slot.open === 0,
    });
  }
  clientChats.sort(byLatestOpenThenName);

  return [
    {
      key: "all",
      filter: { kind: "all" },
      title: "Все заявки",
      owners: [],
      client: false,
      preview: (allOpenLatest ?? rows[0]) ? previewLine((allOpenLatest ?? rows[0]) as RequestRow) : "Пока нет заявок",
      at: allOpenLatest?.createdAt ?? rows[0]?.createdAt ?? null,
      unread: allOpenUnread,
      idle: false,
    },
    ...managersChats,
    ...clientChats,
  ];
}

function chatInitials(chat: ChatItem): string {
  if (chat.filter.kind === "all") return "Все";
  const parts = chat.title.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "–";
}

function isPhoneLayout(): boolean {
  if (typeof document === "undefined") return false;
  const layout = document.documentElement.dataset.layout;
  if (layout === "desktop") return false;
  if (layout === "mobile") return true;
  return window.matchMedia("(max-width: 767px)").matches;
}

function chatStripe(chat: ChatItem): string {
  if (chat.client) return "var(--cal-green)";
  if (chat.filter.kind !== "manager") return "transparent";
  const first = chat.owners[0];
  return first ? OWNER_FILL[first] : "var(--line)";
}

function FirmMarks({ owners, soft = false }: { owners: CatalogOwnerValue[]; soft?: boolean }) {
  const list = normalizeOwners(owners);
  if (list.length === 0) return null;
  return (
    <span className="inline-flex shrink-0 flex-wrap gap-1">
      {list.map((owner) => (
        <span
          key={owner}
          className="requests-tag"
          style={
            soft
              ? {
                  color: OWNER_FILL[owner],
                  background: `color-mix(in srgb, ${OWNER_FILL[owner]} 18%, transparent)`,
                }
              : { background: OWNER_FILL[owner], color: "var(--accent-ink)" }
          }
        >
          {OWNER_SHORT[owner]}
        </span>
      ))}
    </span>
  );
}

function ClientMark({ soft = false }: { soft?: boolean }) {
  return (
    <span
      className="requests-tag"
      style={
        soft
          ? {
              color: "var(--cal-green)",
              background: "color-mix(in srgb, var(--cal-green) 18%, transparent)",
            }
          : { background: "var(--cal-green)", color: "var(--accent-ink)" }
      }
    >
      клиент
    </span>
  );
}

function taskSeed(row: RequestRow) {
  const start = dateKey(row.eventDate) || todayKey();
  const end = dateKey(row.eventEndDate) || start;
  return {
    title: row.eventWhen.trim() || row.body.split("\n")[0]?.trim().slice(0, 120) || "",
    note: row.body,
    dateKey: start,
    durationDays: inclusiveDays(start, end),
  };
}

export function RequestsView() {
  const router = useRouter();
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [managers, setManagers] = useState<Manager[]>([]);
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [pane, setPane] = useState<"list" | "feed">("feed");
  const [phone, setPhone] = useState(false);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    const sync = () => setPhone(isPhoneLayout());
    sync();
    const mq = window.matchMedia("(max-width: 767px)");
    mq.addEventListener("change", sync);
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-layout"],
    });
    return () => {
      mq.removeEventListener("change", sync);
      obs.disconnect();
    };
  }, []);
  const [body, setBody] = useState("");
  const [eventWhen, setEventWhen] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventEndDate, setEventEndDate] = useState("");
  const [contact, setContact] = useState("");
  const [files, setFiles] = useState<FileList | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [compose, setCompose] = useState(false);
  const [taskFor, setTaskFor] = useState<RequestRow | null>(null);
  const [openingProject, setOpeningProject] = useState(false);

  async function load() {
    await applyRequests(await fetch("/api/requests"));
  }

  async function applyRequests(res: Response) {
    if (!res.ok) return;
    const data = (await res.json()) as { requests: RequestRow[]; managers?: Manager[] };
    setRows(data.requests);
    setManagers(Array.isArray(data.managers) ? data.managers : []);
  }

  useEffect(() => {
    void fetch("/api/requests").then(applyRequests);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("body", body);
    form.set("eventWhen", eventWhen);
    form.set("eventDate", eventDate);
    form.set("eventEndDate", eventEndDate);
    form.set("contact", contact);
    if (files) {
      for (const file of Array.from(files)) form.append("file", file);
    }
    const res = await fetch("/api/requests", { method: "POST", body: form });
    setBusy(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Не удалось сохранить");
      return;
    }
    setBody("");
    setEventWhen("");
    setEventDate("");
    setEventEndDate("");
    setContact("");
    setFiles(null);
    setCompose(false);
    await load();
  }

  async function act(id: string, payload: Record<string, unknown>) {
    setError("");
    const res = await fetch(`/api/requests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      quoteId?: string;
    } | null;
    if (!res.ok) {
      setError(data?.error || "Не получилось");
      return null;
    }
    await load();
    return data;
  }

  const chats = buildChats(rows, managers);
  const visible = [...rows]
    .filter((row) => matchesFilter(row, filter))
    .sort((a, b) => {
      const rank = Number(settled(a)) - Number(settled(b));
      if (rank !== 0) return rank;
      return b.createdAt.localeCompare(a.createdAt);
    });

  function openChat(next: Filter) {
    setFilter(next);
    setPane("feed");
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!isPhoneLayout()) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest("input, textarea, select, a")) return;
    gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    gesture.current = null;
    if (!start || start.id !== event.pointerId || !isPhoneLayout()) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 350);
    setPane(dx < 0 ? "list" : "feed");
  }

  function onClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  const plus = (
    <button
      type="button"
      aria-label={compose ? "Скрыть форму" : "Новая заявка"}
      onClick={() => setCompose((open) => !open)}
      className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent)] text-xl leading-none text-[var(--accent-ink)]"
    >
      {compose ? "×" : "+"}
    </button>
  );

  return (
    <div
      className="requests-page"
      data-pane={pane}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        gesture.current = null;
      }}
      onClickCapture={onClickCapture}
    >
      <aside className="requests-chats" aria-label="Списки заявок" inert={phone && pane !== "list"}>
        <div className="requests-list-head px-4 pt-4">
          <PageHeader
            title="Чаты"
            actions={
              <button
                type="button"
                aria-label="Новая заявка"
                onClick={() => {
                  setFilter({ kind: "all" });
                  setCompose(true);
                  setPane("feed");
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent)] text-xl leading-none text-[var(--accent-ink)]"
              >
                +
              </button>
            }
          />
        </div>
        <ul className="flex flex-col">
          {chats.map((chat) => {
            const on = sameFilter(chat.filter, filter);
            const stripe = chatStripe(chat);
            const avatarBg = chat.client
              ? "var(--cal-green)"
              : chat.filter.kind === "manager" && chat.owners[0]
                ? OWNER_FILL[chat.owners[0]]
                : "var(--panel-muted)";
            const avatarInk =
              chat.client || (chat.filter.kind === "manager" && chat.owners[0])
                ? "var(--accent-ink)"
                : "var(--ink)";
            return (
              <li key={chat.key} className="requests-chat-row" data-idle={chat.idle ? "true" : undefined}>
                <button
                  type="button"
                  className={`requests-chat${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  onClick={() => openChat(chat.filter)}
                >
                  <span
                    className={`requests-avatar${chat.filter.kind === "all" ? " is-word" : ""}`}
                    style={{ background: avatarBg, color: avatarInk }}
                    aria-hidden="true"
                  >
                    {chatInitials(chat)}
                  </span>
                  <span className="requests-chat-body">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium">{chat.title}</span>
                      <span className="shrink-0 text-caption text-[var(--muted)]">
                        {chatWhen(chat.at)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm text-[var(--muted)]">
                        {chat.preview}
                      </span>
                      {chat.unread > 0 ? (
                        <span
                          className="requests-unread"
                          style={{
                            background: chat.filter.kind === "all" ? "var(--solid)" : stripe,
                            color: chat.filter.kind === "all" ? "var(--on-solid)" : "var(--accent-ink)",
                          }}
                        >
                          {chat.unread}
                        </span>
                      ) : null}
                    </span>
                    {chat.client || chat.owners.length > 0 ? (
                      <span className="mt-1 flex">
                        {chat.client ? <ClientMark soft /> : <FirmMarks owners={chat.owners} soft />}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <div className="requests-feed" inert={phone && pane !== "feed"}>
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
      <button
        type="button"
        className="requests-back items-center gap-1 text-sm text-[var(--muted)]"
        onClick={() => setPane("list")}
      >
        <span aria-hidden="true">‹</span>
        Чаты
      </button>
      <PageHeader
        title="Заявки"
        subtitle="Дата, текст и контакт. Менеджеры видят ленту, клиент присылает отсюда же."
        actions={plus}
      />

      {compose ? (
      <form
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-4"
      >
        <label className="flex flex-col gap-1 text-sm">
          Тема
          <input
            className="h-10 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-3"
            value={eventWhen}
            onChange={(event) => setEventWhen(event.target.value)}
            placeholder="Подключение, свет, звук"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm">
            С
            <input
              type="date"
              className="h-10 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-3"
              value={eventDate}
              onChange={(event) => setEventDate(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            По
            <input
              type="date"
              className="h-10 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-3"
              value={eventEndDate}
              min={eventDate || undefined}
              onChange={(event) => setEventEndDate(event.target.value)}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          Контакт для связи
          <input
            className="h-10 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-3"
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            placeholder="Телефон или @telegram"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Заявка
          <textarea
            required
            className="min-h-24 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-3 py-2"
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </label>
        <input type="file" multiple onChange={(event) => setFiles(event.target.files)} />
        <Button type="submit" disabled={busy}>
          {busy ? "Сохраняю…" : "Добавить заявку"}
        </Button>
      </form>
      ) : null}

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      {visible.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          {filter.kind === "client"
            ? "Заявок этой компании пока нет."
            : filter.kind === "manager"
              ? "У этого менеджера пока нет заявок."
              : "Заявок пока нет."}
        </p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {visible.map((row) => {
          const who = row.clientAccount
            ? [row.clientAccount.client?.companyName, row.clientAccount.email]
                .filter(Boolean)
                .join(" · ")
            : row.author?.name || "Менеджер";
          return (
            <li
              key={row.id}
              className={`rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-4 ${
                settled(row) ? "opacity-50" : ""
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{who}</span>
                  {row.clientAccount ? (
                    <ClientMark />
                  ) : (
                    <FirmMarks owners={row.author?.owners ?? []} />
                  )}
                </span>
                <span className="shrink-0">{row.seenAt ? "прочитано" : "новое"}</span>
              </div>
              {row.eventWhen ? <p className="mb-1 text-sm font-medium">{row.eventWhen}</p> : null}
              <p className="whitespace-pre-wrap text-sm">{row.body}</p>
              {dateSpan(row.eventDate, row.eventEndDate) ? (
                <p className="mt-2 text-xs text-[var(--muted)]">
                  {dateSpan(row.eventDate, row.eventEndDate)}
                </p>
              ) : null}
              {row.contact ? (
                <div className="mt-2 flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 break-all">{row.contact}</span>
                  <button
                    type="button"
                    aria-label="Удалить контакт"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-base leading-none text-[var(--muted)]"
                    onClick={() => void act(row.id, { clearContact: true })}
                  >
                    ×
                  </button>
                </div>
              ) : null}
              {row.files.length > 0 ? (
                <ul className="mt-2 text-xs">
                  {row.files.map((file) => (
                    <li key={file.id}>
                      <a className="text-[var(--accent)]" href={`/api/requests/files/${file.id}`}>
                        {file.filename}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {!row.seenAt ? (
                  <Button size="sm" variant="secondary" onClick={() => void act(row.id, { seen: true })}>
                    Прочитано
                  </Button>
                ) : null}
                {!row.calendarEntryId ? (
                  <Button size="sm" variant="secondary" onClick={() => setTaskFor(row)}>
                    В задачу
                  </Button>
                ) : null}
                {row.eventDate && !row.quoteId ? (
                  <Button
                    size="sm"
                    disabled={openingProject}
                    onClick={() => {
                      if (openingProject) return;
                      setOpeningProject(true);
                      void act(row.id, { kind: "project" }).then((data) => {
                        if (data?.quoteId) {
                          router.push(`/quotes/${data.quoteId}?tab=main`);
                          return;
                        }
                        setOpeningProject(false);
                      });
                    }}
                  >
                    В проект
                  </Button>
                ) : null}
                {row.quoteId ? (
                  <Link href={`/quotes/${row.quoteId}`} className="text-sm text-[var(--accent)]">
                    Открыть проект
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {taskFor ? (
        <CalendarEntryFormModal
          open
          kind="TASK"
          dateKey={taskSeed(taskFor).dateKey}
          initialTitle={taskSeed(taskFor).title}
          initialNote={taskSeed(taskFor).note}
          initialDurationDays={taskSeed(taskFor).durationDays}
          allowRange
          onClose={() => setTaskFor(null)}
          onSaved={(entry) => {
            if (entry?.id) void act(taskFor.id, { linkEntryId: entry.id });
          }}
        />
      ) : null}
    </div>
      </div>
    </div>
  );
}
