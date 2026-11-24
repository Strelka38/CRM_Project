"use client";

import { useEffect, useMemo, useState } from "react";
import { UsersDirectoryNav } from "@/components/UsersDirectoryNav";
import { cn } from "@/lib/cn";
import { roleLabelRu } from "@/lib/roles";
import { formatActivityTime, isOnline } from "@/lib/user-presence";

type ActivityUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  lastSeenAt: string | null;
  lastLoginAt: string | null;
  lastTimesheetAt: string | null;
  unreadBriefs: string[];
  unreadShifts: string[];
};

type ActivityEvent = {
  id: string;
  userId: string;
  userName: string;
  kind: string;
  summary: string;
  createdAt: string;
};

type Board = {
  users: ActivityUser[];
  events: ActivityEvent[];
};

type Filter = "all" | "online" | "brief" | "shift";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "Все" },
  { id: "online", label: "В сети" },
  { id: "brief", label: "Не прочитал ТЗ" },
  { id: "shift", label: "Не открыл смену" },
];

function preview(titles: string[], empty: string) {
  if (!titles.length) return empty;
  const head = titles.slice(0, 2).join(", ");
  const more = titles.length > 2 ? ` +${titles.length - 2}` : "";
  return `${titles.length} · ${head}${more}`;
}

export function UserActivityBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let stopped = false;
    async function load() {
      const res = await fetch("/api/users/activity");
      if (stopped) return;
      if (!res.ok) {
        setError("Не удалось загрузить активность");
        return;
      }
      setBoard((await res.json()) as Board);
      setError("");
      setNow(new Date());
    }
    void load();
    const timer = setInterval(() => void load(), 20_000);
    const clock = setInterval(() => setNow(new Date()), 15_000);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(clock);
    };
  }, []);

  const users = board?.users ?? [];
  const onlineCount = users.filter((user) => isOnline(user.lastSeenAt, now)).length;
  const listed = useMemo(() => {
    const rows = users.filter((user) => {
      if (filter === "online") return isOnline(user.lastSeenAt, now);
      if (filter === "brief") return user.unreadBriefs.length > 0;
      if (filter === "shift") return user.unreadShifts.length > 0;
      return true;
    });
    return [...rows].sort((a, b) => {
      const onlineA = isOnline(a.lastSeenAt, now);
      const onlineB = isOnline(b.lastSeenAt, now);
      if (onlineA !== onlineB) return onlineA ? -1 : 1;
      const unreadA = a.unreadBriefs.length + a.unreadShifts.length;
      const unreadB = b.unreadBriefs.length + b.unreadShifts.length;
      if (unreadA !== unreadB) return unreadB - unreadA;
      return a.name.localeCompare(b.name, "ru");
    });
  }, [users, filter, now]);

  const selected = users.find((user) => user.id === selectedId) ?? null;
  const events = (board?.events ?? []).filter((event) =>
    selected ? event.userId === selected.id : true,
  );

  function toggle(id: string) {
    setSelectedId((current) => (current === id ? null : id));
  }

  return (
    <div className="w-full px-4 py-6 md:px-6">
      <header className="mb-8">
        <p className="text-xs uppercase tracking-[0.15em] text-[var(--muted)]">
          База данных
        </p>
        <h1 className="mt-1 text-2xl font-medium tracking-tight md:text-3xl">
          Пользователи
        </h1>
        <p className="mt-1 max-w-prose text-sm text-[var(--muted)]">
          Кто сейчас в CRM, когда входил и прочитал ли последнее обновление в
          табеле. В сети — {onlineCount}. Часы — Иркутск.
        </p>
        <UsersDirectoryNav />
      </header>

      {error ? (
        <p className="mb-4 text-sm text-[var(--danger)]">{error}</p>
      ) : null}

      {!board ? (
        <p className="text-sm text-[var(--muted)]">Загрузка…</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-1">
            {FILTERS.map((item) => {
              const count =
                item.id === "online"
                  ? onlineCount
                  : item.id === "brief"
                    ? users.filter((user) => user.unreadBriefs.length > 0).length
                    : item.id === "shift"
                      ? users.filter((user) => user.unreadShifts.length > 0).length
                      : users.length;
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 text-sm",
                    active
                      ? "bg-[var(--header-active-bg)] font-medium text-[var(--ink)]"
                      : "text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]",
                  )}
                >
                  {item.label}
                  <span className="ml-1 tabular-nums text-[var(--muted)]">{count}</span>
                </button>
              );
            })}
          </div>
          <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <ul className="divide-y divide-[var(--line)] md:hidden">
              {listed.map((user) => (
                <li key={user.id}>
                  <UserLine
                    user={user}
                    now={now}
                    selected={selectedId === user.id}
                    onSelect={() => toggle(user.id)}
                  />
                </li>
              ))}
              {listed.length === 0 ? (
                <li className="px-4 py-6 text-sm text-[var(--muted)]">
                  Никого не попало в этот фильтр
                </li>
              ) : null}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--table-head)] text-xs uppercase text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Сотрудник</th>
                    <th className="px-3 py-2 font-medium">Сеть</th>
                    <th className="px-3 py-2 font-medium">Вход</th>
                    <th className="px-3 py-2 font-medium">Табель</th>
                    <th className="px-3 py-2 font-medium">ТЗ</th>
                    <th className="px-3 py-2 font-medium">Смены</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((user) => {
                    const online = isOnline(user.lastSeenAt, now);
                    const picked = selectedId === user.id;
                    return (
                      <tr
                        key={user.id}
                        aria-selected={picked}
                        onClick={() => toggle(user.id)}
                        className={cn(
                          "cursor-pointer border-t border-[var(--line)]",
                          picked && "bg-[var(--selected)]/40",
                        )}
                      >
                        <td className="px-3 py-2">
                          <div className="font-medium text-[var(--ink)]">{user.name}</div>
                          <div className="text-xs text-[var(--muted)]">
                            {roleLabelRu(user.role)} · {user.email}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <Presence online={online} at={user.lastSeenAt} now={now} />
                        </td>
                        <td className="px-3 py-2 text-[var(--muted)]">
                          {user.lastLoginAt
                            ? formatActivityTime(user.lastLoginAt, now)
                            : "нет записи"}
                        </td>
                        <td className="px-3 py-2 text-[var(--muted)]">
                          {user.lastTimesheetAt
                            ? formatActivityTime(user.lastTimesheetAt, now)
                            : "не открывал"}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2",
                            user.unreadBriefs.length
                              ? "font-medium text-[var(--ink)]"
                              : "text-[var(--muted)]",
                          )}
                        >
                          {preview(user.unreadBriefs, "прочитано")}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2",
                            user.unreadShifts.length
                              ? "font-medium text-[var(--ink)]"
                              : "text-[var(--muted)]",
                          )}
                        >
                          {preview(user.unreadShifts, "открыты")}
                        </td>
                      </tr>
                    );
                  })}
                  {listed.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-[var(--muted)]">
                        Никого не попало в этот фильтр
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            {selected ? (
              <div className="border-t border-[var(--line)] px-4 py-3 text-sm">
                <p className="font-medium text-[var(--ink)]">{selected.name}</p>
                <UnreadList
                  label="Не прочитал обновление"
                  titles={selected.unreadBriefs}
                  empty="Последнее ТЗ в табеле прочитано"
                />
                <UnreadList
                  label="Не открыл смену"
                  titles={selected.unreadShifts}
                  empty="Ближайшие смены в табеле открыты"
                />
              </div>
            ) : null}
          </section>

          <section className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <header className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
              <h2 className="text-sm font-medium text-[var(--ink)]">
                {selected ? `Журнал · ${selected.name}` : "Журнал"}
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Входы, возвращения в сеть и чтения табеля
              </p>
            </header>
            {events.length === 0 ? (
              <p className="px-4 py-6 text-sm text-[var(--muted)]">
                Записей пока нет. Они появятся со входа, открытия табеля и
                прочтения ТЗ.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {events.map((event) => (
                  <li
                    key={event.id}
                    className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[9.5rem_10rem_1fr] sm:items-baseline sm:gap-3"
                  >
                    <time className="tabular-nums text-[var(--muted)]">
                      {formatActivityTime(event.createdAt, now)}
                    </time>
                    <span className="truncate text-[var(--ink)]">{event.userName}</span>
                    <span className="text-[var(--muted)]">{event.summary}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Presence({
  online,
  at,
  now,
}: {
  online: boolean;
  at: string | null;
  now: Date;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          online ? "bg-[var(--accent)]" : "bg-[var(--line)]",
        )}
        aria-hidden
      />
      <span className={online ? "text-[var(--ink)]" : "text-[var(--muted)]"}>
        {online ? "в сети" : at ? formatActivityTime(at, now) : "не заходил"}
      </span>
    </span>
  );
}

function UserLine({
  user,
  now,
  selected,
  onSelect,
}: {
  user: ActivityUser;
  now: Date;
  selected: boolean;
  onSelect: () => void;
}) {
  const online = isOnline(user.lastSeenAt, now);
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "block w-full px-4 py-3 text-left",
        selected && "bg-[var(--selected)]/40",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate font-medium text-[var(--ink)]">{user.name}</span>
          <span className="block truncate text-xs text-[var(--muted)]">{user.email}</span>
        </span>
        <Presence online={online} at={user.lastSeenAt} now={now} />
      </div>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Вход: {user.lastLoginAt ? formatActivityTime(user.lastLoginAt, now) : "нет записи"}
        {" · "}
        Табель:{" "}
        {user.lastTimesheetAt
          ? formatActivityTime(user.lastTimesheetAt, now)
          : "не открывал"}
      </p>
      <p className="mt-1 text-xs text-[var(--ink)]">
        ТЗ: {preview(user.unreadBriefs, "прочитано")}
        {" · "}
        Смены: {preview(user.unreadShifts, "открыты")}
      </p>
    </button>
  );
}

function UnreadList({
  label,
  titles,
  empty,
}: {
  label: string;
  titles: string[];
  empty: string;
}) {
  return (
    <div className="mt-2">
      <p className="text-xs uppercase tracking-[0.08em] text-[var(--muted)]">{label}</p>
      {titles.length === 0 ? (
        <p className="mt-1 text-[var(--muted)]">{empty}</p>
      ) : (
        <ul className="mt-1 space-y-0.5 text-[var(--ink)]">
          {titles.map((title, index) => (
            <li key={`${title}:${index}`}>{title}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
