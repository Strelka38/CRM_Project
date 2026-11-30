"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { EventChat } from "@/components/EventChat";
import { useLayoutDensity } from "@/components/LayoutDensityProvider";
import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import { ENTRY_KIND_COLORS } from "@/lib/calendar-entries";
import {
  CATALOG_OWNER_VALUES,
  OWNER_SHORT,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { cn } from "@/lib/cn";
import { OWNER_FILL } from "@/lib/event-color";
import {
  eventChatPassesFilters,
  mergeCalendarChatFilters,
  type CalendarChatFilters,
  type CalendarEntryKind,
  type EventChatRow,
} from "@/lib/event-chat-inbox";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";

const FILTERS_KEY = "chats.filters";
const KIND_FILTERS = ["RENTAL", "TASK"] as const satisfies readonly CalendarEntryKind[];
const KIND_LABELS: Record<(typeof KIND_FILTERS)[number], string> = {
  RENTAL: "Аренда",
  TASK: "Задача",
};

type Focus = { id: string; kind: "quote" | "task"; title: string };

function chatWhen(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}.${month}`;
}

function initials(title: string) {
  const parts = title.trim().split(/\s+/).filter(Boolean);
  const letters = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
  return letters || "–";
}

function FilterChip({
  label,
  color,
  active,
  onToggle,
  showLabel,
  outlined,
}: {
  label: string;
  color: string;
  active: boolean;
  onToggle: () => void;
  showLabel: boolean;
  outlined?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={showLabel ? undefined : label}
      title={label}
      onClick={onToggle}
      className={cn(
        "inline-flex items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--ink)]",
        showLabel ? "gap-1.5 px-1 py-0.5 text-caption" : "size-7",
        active ? "" : "opacity-50",
      )}
    >
      <span
        className={cn("inline-block shrink-0 rounded-full", showLabel ? "size-2.5" : "size-3")}
        style={
          outlined
            ? showLabel || active
              ? {
                  background: "var(--panel)",
                  boxShadow: "inset 0 0 0 1px var(--bg), 0 0 0 1px var(--ink)",
                }
              : { boxShadow: "inset 0 0 0 1.5px var(--ink)" }
            : showLabel || active
              ? { background: color }
              : { boxShadow: `inset 0 0 0 1.5px ${color}` }
        }
      />
      {showLabel ? label : null}
    </button>
  );
}

export function ChatsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showingDesktop } = useLayoutDensity();
  const quoteParam = searchParams.get("quote");
  const taskParam = searchParams.get("task");
  const [rows, setRows] = useState<EventChatRow[]>([]);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [filters, setFilters] = useState<CalendarChatFilters>(() =>
    mergeCalendarChatFilters(readViewMemory<CalendarChatFilters>(FILTERS_KEY)),
  );
  const [error, setError] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [movingId, setMovingId] = useState("");

  const fetchChats = useCallback(() => {
    const params = new URLSearchParams();
    if (quoteParam) params.set("quote", quoteParam);
    if (taskParam) params.set("task", taskParam);
    if (archiveOpen) params.set("archive", "1");
    const qs = params.toString();
    return fetch(qs ? `/api/chats?${qs}` : "/api/chats");
  }, [quoteParam, taskParam, archiveOpen]);

  const applyChats = useCallback(async (res: Response) => {
    if (res.status === 401) {
      router.push("/login?callbackUrl=/chats");
      return;
    }
    if (!res.ok) {
      setError("Чаты не загрузились");
      return;
    }
    const data = (await res.json()) as { chats: EventChatRow[]; focus: Focus | null };
    setRows(Array.isArray(data.chats) ? data.chats : []);
    setFocus(data.focus ?? null);
    setError("");
  }, [router]);

  const load = useCallback(
    () => fetchChats().then(applyChats),
    [fetchChats, applyChats],
  );

  useEffect(() => {
    const poll = () => void fetchChats().then(applyChats);
    poll();
    const timer = window.setInterval(poll, 8000);
    return () => window.clearInterval(timer);
  }, [fetchChats, applyChats]);

  function persist(next: CalendarChatFilters) {
    writeViewMemory(FILTERS_KEY, next);
    setFilters(next);
  }

  function toggleKind(kind: CalendarEntryKind) {
    persist({
      ...filters,
      kinds: { ...filters.kinds, [kind]: !filters.kinds[kind] },
    });
  }

  function setCompanies(owners: CatalogOwnerValue[]) {
    const companies = { ...filters.companies };
    for (const value of CATALOG_OWNER_VALUES) companies[value] = owners.includes(value);
    persist({ ...filters, companies });
  }

  const visible = rows.filter((row) => eventChatPassesFilters(row, filters));
  const selected: Focus | null = quoteParam
    ? {
        id: quoteParam,
        kind: "quote",
        title:
          rows.find((row) => row.kind === "quote" && row.id === quoteParam)?.title ||
          (focus?.kind === "quote" && focus.id === quoteParam ? focus.title : "Мероприятие"),
      }
    : taskParam
      ? {
          id: taskParam,
          kind: "task",
          title:
            rows.find((row) => row.kind === "task" && row.id === taskParam)?.title ||
            (focus?.kind === "task" && focus.id === taskParam ? focus.title : "Задача"),
        }
      : null;

  function openRow(row: EventChatRow) {
    const params = new URLSearchParams();
    params.set(row.kind === "quote" ? "quote" : "task", row.id);
    router.replace(`/chats?${params.toString()}`, { scroll: false });
  }

  function closeThread() {
    router.replace("/chats", { scroll: false });
  }

  async function moveChat(row: EventChatRow, action: "archive" | "restore") {
    if (row.kind !== "quote" || movingId) return;
    setMovingId(row.id);
    setError("");
    try {
      const res = await fetch("/api/chats/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteId: row.id, action }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || "Не удалось убрать чат");
        return;
      }
      if (selected?.id === row.id && selected.kind === row.kind) closeThread();
      await load();
    } catch {
      setError("Не удалось убрать чат");
    } finally {
      setMovingId("");
    }
  }

  return (
    <div className="chats-page" data-open={selected ? "1" : "0"}>
      <aside className="chats-list" aria-label="Список чатов">
        <div className="chats-filters" role="group" aria-label="Фильтры чатов">
          <OwnerTagsPicker
            label=""
            compact
            value={CATALOG_OWNER_VALUES.filter((value) => filters.companies[value])}
            onChange={setCompanies}
          />
          <span className="mx-0.5 h-3 w-px shrink-0 bg-[var(--line)]" aria-hidden />
          {KIND_FILTERS.map((kind) => (
            <FilterChip
              key={kind}
              label={KIND_LABELS[kind]}
              color={ENTRY_KIND_COLORS[kind]}
              active={filters.kinds[kind]}
              onToggle={() => toggleKind(kind)}
              showLabel={showingDesktop}
            />
          ))}
          <button
            type="button"
            className={cn("chats-archive-toggle", archiveOpen && "is-on")}
            aria-pressed={archiveOpen}
            onClick={() => setArchiveOpen((open) => !open)}
          >
            Архив
          </button>
        </div>
        <div className="chats-list-scroll">
          {error ? <p className="px-4 py-6 text-sm text-[var(--danger)]">{error}</p> : null}
          {visible.length === 0 && !error ? (
            <p className="px-4 py-8 text-sm text-[var(--muted)]">
              {archiveOpen
                ? "В архиве пусто."
                : "Чатов пока нет. Строка появляется, когда в мероприятии или задаче есть сообщение."}
            </p>
          ) : (
            <ul>
              {visible.map((row) => {
                const on = selected?.id === row.id && selected.kind === row.kind;
                const cancelled = row.kind === "quote" && row.lifecycle === "CANCELLED";
                const fill = cancelled
                  ? "var(--panel-muted)"
                  : row.kind === "task"
                    ? "var(--cal-task)"
                    : row.companies[0]
                      ? OWNER_FILL[row.companies[0]]
                      : "var(--panel-muted)";
                const ink = cancelled
                  ? "var(--muted)"
                  : row.kind === "task" || row.companies[0]
                    ? "var(--accent-ink)"
                    : "var(--ink)";
                const action =
                  row.kind === "quote" && (archiveOpen || cancelled)
                    ? archiveOpen
                      ? "restore"
                      : "archive"
                    : null;
                return (
                  <li key={`${row.kind}:${row.id}`} className={cn("chats-item", cancelled && "is-cancelled")}>
                    <button
                      type="button"
                      className={cn("chats-row", on && "is-on")}
                      aria-pressed={on}
                      onClick={() => openRow(row)}
                    >
                      <span className="chats-avatar" style={{ background: fill, color: ink }} aria-hidden>
                        {initials(row.title)}
                      </span>
                      <span className="chats-row-body">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-medium">{row.title}</span>
                          <span className="shrink-0 text-caption tabular-nums text-[var(--muted)]">
                            {chatWhen(row.at)}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm text-[var(--muted)]">
                            {row.preview}
                          </span>
                          {row.unread > 0 ? (
                            <span className="chats-unread">{row.unread > 99 ? "99+" : row.unread}</span>
                          ) : null}
                        </span>
                        {row.companies.length > 0 ? (
                          <span className="mt-1 flex gap-1">
                            {row.companies.map((owner) => (
                              <span
                                key={owner}
                                className="chats-firm"
                                style={{ background: OWNER_FILL[owner] }}
                                title={OWNER_SHORT[owner]}
                              >
                                {OWNER_SHORT[owner]}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    {action ? (
                      <button
                        type="button"
                        className="chats-row-action"
                        disabled={movingId === row.id}
                        onClick={() => void moveChat(row, action)}
                      >
                        {action === "restore" ? "Вернуть" : "В архив"}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
      <section className="chats-thread" aria-label={selected ? selected.title : "Чат"}>
        {selected ? (
          <EventChat
            key={`${selected.kind}:${selected.id}`}
            quoteId={selected.kind === "quote" ? selected.id : undefined}
            entryId={selected.kind === "task" ? selected.id : undefined}
            title={selected.title}
            audience="staff"
            presentation="pane"
            showBack={!showingDesktop}
            onClose={closeThread}
            onActivity={() => void load()}
          />
        ) : (
          <p className="chats-empty">Выберите чат</p>
        )}
      </section>
    </div>
  );
}
