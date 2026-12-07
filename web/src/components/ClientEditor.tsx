"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useReturnTo } from "@/lib/use-return-to";
import { formatMoney } from "@/lib/format";
import { ClientContacts, type ClientContactRow } from "@/components/ClientContacts";
import { ClientLegalEntities, type ClientLegalEntityRow } from "@/components/ClientLegalEntities";
import { LegalCardImport } from "@/components/LegalCardImport";
import { lifecycleLabel, SortableTh, TableColumns, useTableSort, AutoTextarea } from "@/components/ui";
import { dateSortValue } from "@/lib/table-sort";

type ProjectRow = {
  id: string;
  proposalNumber: string;
  eventName: string;
  date: string;
  lifecycle: string;
  paid: boolean;
  revenue: number;
  laborCost: number;
  profit: number;
  countsForStats: boolean;
};

type ClientDetail = {
  id: string;
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  contacts: ClientContactRow[];
  comment: string;
  active: boolean;
  eventChat: boolean;
  cabinetAbout: string;
  cabinetNote: string;
  legalEntities: ClientLegalEntityRow[];
  stats: {
    projectCount: number;
    totalProjects: number;
    revenue: number;
    laborCost: number;
    profit: number;
    paidRevenue: number;
  };
  projects: ProjectRow[];
};

function clientProjectSortValue(p: ProjectRow, key: string) {
  switch (key) {
    case "number":
      return p.proposalNumber;
    case "event":
      return p.eventName;
    case "date":
      return dateSortValue(p.date);
    case "lifecycle":
      return lifecycleLabel(p.lifecycle);
    case "revenue":
      return p.revenue;
    case "labor":
      return p.laborCost;
    case "profit":
      return p.profit;
    default:
      return null;
  }
}

export function ClientEditor({ clientId }: { clientId: string }) {
  const back = useReturnTo({ href: "/clients", label: "Назад" });
  const [client, setClient] = useState<ClientDetail | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [portalEmail, setPortalEmail] = useState("");
  const [portalPassword, setPortalPassword] = useState("");
  const [portalOn, setPortalOn] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalNote, setPortalNote] = useState("");
  const projects = client?.projects ?? [];
  const { sorted, sort, onSort } = useTableSort(projects, clientProjectSortValue);

  async function applyClient(res: Response) {
    if (!res.ok) {
      setError("Клиент не найден");
      setClient(null);
      return;
    }
    setClient(await res.json());
  }

  async function applyPortal(res: Response) {
    if (!res.ok) return;
    const data = (await res.json()) as { account: { email: string } | null };
    setPortalOn(Boolean(data.account));
    setPortalEmail(data.account?.email ?? "");
    setPortalPassword("");
  }

  async function load() {
    await applyClient(await fetch(`/api/clients/${clientId}`));
  }

  async function loadPortal() {
    await applyPortal(await fetch(`/api/clients/${clientId}/portal`));
  }

  useEffect(() => {
    void fetch(`/api/clients/${clientId}`).then(applyClient);
    void fetch(`/api/clients/${clientId}/portal`).then(applyPortal);
  }, [clientId]);

  async function savePortal() {
    setPortalBusy(true);
    setPortalNote("");
    setError("");
    const res = await fetch(`/api/clients/${clientId}/portal`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: portalEmail, password: portalPassword }),
    });
    setPortalBusy(false);
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(data?.error || "Кабинет не сохранился");
      return;
    }
    setPortalNote(portalOn ? "Кабинет обновлён" : "Кабинет открыт");
    await loadPortal();
  }

  async function removePortal() {
    setPortalBusy(true);
    setPortalNote("");
    await fetch(`/api/clients/${clientId}/portal`, { method: "DELETE" });
    setPortalBusy(false);
    setPortalNote("Кабинет закрыт");
    await loadPortal();
  }

  async function saveProfile() {
    if (!client) return;
    setSaving(true);
    setError("");
    const res = await fetch(`/api/clients/${clientId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyName: client.companyName,
        comment: client.comment,
        active: client.active,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      setError("Не удалось сохранить профиль");
      return;
    }
    await load();
  }

  if (!client && !error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 text-[var(--muted)]">
        Загрузка…
      </div>
    );
  }

  if (!client) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 text-[var(--danger)]">{error}</div>
    );
  }

  const { stats } = client;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <button
          type="button"
          onClick={back.go}
          className="rounded-md border border-[var(--line)] px-3 py-1.5 text-sm hover:bg-[var(--header-hover)]"
        >
          ← {back.label}
        </button>
        <h1 className="font-display text-center text-2xl md:text-3xl">
          Профиль клиента
        </h1>
        <button
          type="button"
          disabled={saving}
          onClick={() => void saveProfile()}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {saving ? "Сохранение…" : "Сохранить"}
        </button>
      </header>

      {error && <p className="mb-4 text-sm text-[var(--danger)]">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] lg:col-span-2">
          <h2 className="border-b border-[var(--line)] bg-[var(--table-head)] px-4 py-2 text-sm font-medium">
            Основная информация
          </h2>
          <div className="grid gap-3 p-4 md:grid-cols-2">
            <label className="block text-sm md:col-span-2">
              <span className="text-[var(--muted)]">Название компании</span>
              <input
                className="field mt-1"
                value={client.companyName}
                onChange={(e) =>
                  setClient({ ...client, companyName: e.target.value })
                }
              />
              <span className="mt-1 block text-xs text-[var(--muted)]">
                Как вы называете компанию, не юридическое имя. Например, VIP Sound —
                а ООО и ИП живут в юрлицах ниже.
              </span>
            </label>
            <ClientContacts
              clientId={clientId}
              contacts={client.contacts || []}
              onSaved={load}
            />
            <label className="block text-sm md:col-span-2">
              <span className="text-[var(--muted)]">Комментарий</span>
              <AutoTextarea
                className="field mt-1"
                value={client.comment}
                onChange={(e) =>
                  setClient({ ...client, comment: e.target.value })
                }
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={client.active}
                onChange={(e) =>
                  setClient({ ...client, active: e.target.checked })
                }
              />
              Активен
            </label>
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <h2 className="border-b border-[var(--line)] bg-[var(--table-head)] px-4 py-2 text-sm font-medium">
              Кабинет
            </h2>
            <div className="space-y-3 p-4 text-sm">
              <p className="text-xs text-[var(--muted)]">
                {portalOn
                  ? "Клиент входит на странице /client этой почтой."
                  : "Логин и пароль задаёте вы. Клиент сам не регистрируется."}
              </p>
              <label className="block">
                <span className="text-[var(--muted)]">Почта для входа</span>
                <input
                  className="field mt-1"
                  type="email"
                  value={portalEmail}
                  onChange={(e) => setPortalEmail(e.target.value)}
                  placeholder={client.email || "client@mail.ru"}
                />
              </label>
              <label className="block">
                <span className="text-[var(--muted)]">
                  {portalOn ? "Новый пароль" : "Пароль"}
                </span>
                <input
                  className="field mt-1"
                  type="password"
                  value={portalPassword}
                  onChange={(e) => setPortalPassword(e.target.value)}
                  placeholder={portalOn ? "Оставьте пустым, чтобы не менять" : "От 6 символов"}
                />
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={client.eventChat}
                  onChange={(e) => {
                    const eventChat = e.target.checked;
                    setClient({ ...client, eventChat });
                    void fetch(`/api/clients/${clientId}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ eventChat }),
                    }).then((res) => {
                      if (!res.ok) {
                        setClient((prev) => (prev ? { ...prev, eventChat: !eventChat } : prev));
                        setError("Не удалось сохранить доступ к чату");
                      }
                    });
                  }}
                />
                <span>
                  Чат по мероприятиям
                  <span className="mt-0.5 block text-xs text-[var(--muted)]">
                    В кабинете чаты — отдельный раздел. После завершения писать нельзя,
                    через месяц остаются только тексты.
                  </span>
                </span>
              </label>
              {client.cabinetAbout || client.cabinetNote ? (
                <div className="space-y-2 border-t border-[var(--line)] pt-3">
                  {client.cabinetAbout ? (
                    <p className="whitespace-pre-wrap">
                      <span className="text-[var(--muted)]">Описание: </span>
                      {client.cabinetAbout}
                    </p>
                  ) : null}
                  {client.cabinetNote ? (
                    <p className="whitespace-pre-wrap">
                      <span className="text-[var(--muted)]">Оставили нам: </span>
                      {client.cabinetNote}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {portalNote ? <p className="text-xs text-[var(--muted)]">{portalNote}</p> : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={portalBusy}
                  onClick={() => void savePortal()}
                  className="rounded-md bg-[var(--accent)] px-3 py-2 text-sm text-white disabled:opacity-50"
                >
                  {portalOn ? "Сохранить вход" : "Открыть кабинет"}
                </button>
                {portalOn ? (
                  <button
                    type="button"
                    disabled={portalBusy}
                    onClick={() => void removePortal()}
                    className="rounded-md border border-[var(--line)] px-3 py-2 text-sm"
                  >
                    Закрыть кабинет
                  </button>
                ) : null}
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <h2 className="border-b border-[var(--line)] bg-[var(--table-head)] px-4 py-2 text-sm font-medium">
              Прибыльность
            </h2>
            <div className="space-y-3 p-4 text-sm">
              <div>
                <p className="text-xs text-[var(--muted)]">Выручка</p>
                <p className="font-display text-xl">
                  {formatMoney(stats.revenue)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--muted)]">Затраты (персонал)</p>
                <p className="font-display text-xl">
                  {formatMoney(stats.laborCost)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--muted)]">Прибыль</p>
                <p
                  className={`font-display text-2xl ${
                    stats.profit >= 0 ? "text-[var(--accent)]" : "text-[var(--danger)]"
                  }`}
                >
                  {formatMoney(stats.profit)}
                </p>
              </div>
              <div className="border-t border-[var(--line)] pt-3 text-xs text-[var(--muted)]">
                <p>
                  Проектов в статистике: {stats.projectCount} из{" "}
                  {stats.totalProjects}
                </p>
                <p className="mt-1">
                  Оплачено: {formatMoney(stats.paidRevenue)}
                </p>
                <p className="mt-2">
                  Учитываются подтверждённые и завершённые КП. Прибыль = выручка
                  − выплаты персоналу.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="mt-4">
        <ClientLegalEntities
          clientId={clientId}
          entities={client.legalEntities || []}
          onSaved={load}
        />
      </div>

      <div className="mt-4">
        <LegalCardImport
          confirmLabel="Добавить юрлицо"
          onConfirm={async (patch) => {
            const name = patch.companyName?.trim();
            if (!name) {
              throw new Error("В карточке нет наименования юрлица");
            }
            const res = await fetch(`/api/clients/${clientId}/legal-entities`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name,
                inn: patch.inn || "",
                legalAddress: patch.legalAddress || "",
                legalDetails: patch.legalDetails || "",
              }),
            });
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              throw new Error(
                typeof data.error === "string"
                  ? data.error
                  : "Не удалось записать юрлицо",
              );
            }
            const contact: Record<string, string> = {};
            if (patch.phone && !client.phone.trim()) contact.phone = patch.phone;
            if (patch.email && !client.email.trim()) contact.email = patch.email;
            if (Object.keys(contact).length > 0) {
              await fetch(`/api/clients/${clientId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(contact),
              });
            }
            await load();
          }}
        />
      </div>

      <section className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <h2 className="mb-2 font-display text-lg">Проекты</h2>
        {client.projects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            К этому клиенту ещё не привязаны сметы.
          </p>
        ) : (
          <TableColumns tableId="client.projects" className="data-table-shell overflow-x-auto">
            <table className="data-table w-full min-w-[720px] text-sm">
              <thead className="bg-[var(--table-head)] text-caption font-medium text-[var(--muted)]">
                <tr>
                  <SortableTh
                    label="КП"
                    sortKey="number"
                    state={sort}
                    onSort={onSort}
                    className="px-2 py-2"
                  />
                  <SortableTh
                    label="Мероприятие"
                    sortKey="event"
                    state={sort}
                    onSort={onSort}
                    className="px-2 py-2"
                  />
                  <SortableTh
                    label="Дата"
                    sortKey="date"
                    state={sort}
                    onSort={onSort}
                    className="px-2 py-2"
                  />
                  <SortableTh
                    label="Статус"
                    sortKey="lifecycle"
                    state={sort}
                    onSort={onSort}
                    className="px-2 py-2"
                  />
                  <SortableTh
                    label="Выручка"
                    sortKey="revenue"
                    state={sort}
                    onSort={onSort}
                    className="px-2 py-2"
                    align="right"
                  />
                  <SortableTh
                    label="ЗП"
                    sortKey="labor"
                    state={sort}
                    onSort={onSort}
                    className="px-2 py-2"
                    align="right"
                  />
                  <SortableTh
                    label="Прибыль"
                    sortKey="profit"
                    state={sort}
                    onSort={onSort}
                    className="px-2 py-2"
                    align="right"
                  />
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr
                    key={p.id}
                    className={`border-t border-[var(--line)] ${
                      p.countsForStats ? "" : "opacity-60"
                    }`}
                  >
                    <td data-col="number" className="px-2 py-2">
                      <Link
                        href={`/quotes/${p.id}`}
                        className="text-[var(--accent)] hover:underline"
                      >
                        № {p.proposalNumber || "—"}
                      </Link>
                    </td>
                    <td data-col="event" className="px-2 py-2">{p.eventName || "—"}</td>
                    <td data-col="date" className="px-2 py-2">{p.date || "—"}</td>
                    <td data-col="lifecycle" className="px-2 py-2">
                      {lifecycleLabel(p.lifecycle)}
                      {p.paid ? " · оплачено" : ""}
                    </td>
                    <td data-col="revenue" className="px-2 py-2 text-right tabular-nums">
                      {formatMoney(p.revenue)}
                    </td>
                    <td data-col="labor" className="px-2 py-2 text-right tabular-nums">
                      {formatMoney(p.laborCost)}
                    </td>
                    <td data-col="profit" className="px-2 py-2 text-right tabular-nums">
                      {formatMoney(p.profit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableColumns>
        )}
      </section>
    </div>
  );
}
