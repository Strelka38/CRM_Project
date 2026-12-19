"use client";

import { useState } from "react";
import Link from "next/link";
import { ClientQuickSearch } from "@/components/ClientQuickSearch";
import { DateRangePicker } from "@/components/DateRangePicker";
import { EventColorField } from "@/components/EventColorField";
import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import { QuoteFilesField } from "@/components/QuoteFilesField";
import { VenueQuickSearch } from "@/components/VenueQuickSearch";
import { AutoTextarea, DraftNumberInput, PaymentFlags } from "@/components/ui";
import { ownerShorts, type CatalogOwnerValue } from "@/lib/catalog-owner";
import { formatIsoRuDate } from "@/lib/dates";
import { applyAutoMountDemount, quoteTimeOptions } from "@/lib/quote-schedule";
import { contactOptionLabel } from "./quote-data";
import { LIFE_OPTS } from "./lifecycle-options";
import {
  QuoteClientCreateModal,
  QuoteVenueCreateModal,
} from "./QuoteDirectoryCreateModals";
import type {
  ClientContact,
  Lifecycle,
  ManagerOption,
  PatchMeta,
  QuoteMeta,
  UpdateMeta,
} from "./types";

/** Вкладка «Основное»: статус, даты, площадка, заказчик, ТЗ. */
export function QuoteMainPane({
  quoteId,
  meta,
  patchMeta,
  updateMeta,
  isManager,
  editSchedule,
  editBrief,
  canManageAttachments,
  canCreateClient = false,
  canCreateVenue = false,
  managers,
  managerCalendarOwners,
  visibleContacts,
}: {
  quoteId: string;
  meta: QuoteMeta;
  patchMeta: PatchMeta;
  updateMeta: UpdateMeta;
  isManager: boolean;
  editSchedule: boolean;
  editBrief: boolean;
  canManageAttachments: boolean;
  canCreateClient?: boolean;
  canCreateVenue?: boolean;
  managers: ManagerOption[];
  managerCalendarOwners: CatalogOwnerValue[];
  visibleContacts: ClientContact[];
}) {
  const [clientCreateOpen, setClientCreateOpen] = useState(false);
  const [venueCreateOpen, setVenueCreateOpen] = useState(false);

  return (
    <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3 [&_.field]:px-2.5 [&_.field]:py-1.5">
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(22rem,0.85fr)]">
        <div className="grid gap-2.5">
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end md:gap-x-3">
            <label className="min-w-0 text-caption text-[var(--muted)] md:w-[11.5rem]">
              Статус КП
              <select
                className="field mt-0.5 text-sm"
                value={meta.lifecycle}
                aria-label="Статус сметы"
                disabled={!isManager}
                onChange={(e) =>
                  updateMeta("lifecycle", e.target.value as Lifecycle)
                }
              >
                {LIFE_OPTS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-x-4 gap-y-1 md:contents">
              <label className="min-w-0 text-caption text-[var(--muted)] md:w-[8.5rem]">
                Создана
                <p className="mt-0.5 text-sm tabular-nums text-[var(--ink)]">
                  {formatIsoRuDate(meta.createdAt)}
                </p>
              </label>
              <div className="min-w-0 md:ml-auto">
                <div className="mb-0.5 text-caption text-[var(--muted)]">
                  Оплата
                </div>
                <PaymentFlags
                  invoiceSent={meta.invoiceSent}
                  paid={meta.paid}
                  paymentComment={meta.paymentComment}
                  disabled={!isManager}
                  onChange={(patch) => {
                    patchMeta((prev) => ({ ...prev, ...patch }), "meta:payment");
                  }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            <DateRangePicker
              dense
              date={meta.date}
              durationDays={meta.durationDays}
              disabled={!editSchedule}
              onChange={(date, durationDays) => {
                patchMeta((prev) => {
                  const auto = applyAutoMountDemount({
                    prevDate: prev.date,
                    prevDurationDays: prev.durationDays,
                    nextDate: date,
                    nextDurationDays: durationDays,
                    mountDate: prev.mountDate,
                    demountDate: prev.demountDate,
                  });
                  return { ...prev, date, durationDays, ...auto };
                });
              }}
            />
            <DateRangePicker
              dense
              label="Монтаж"
              emptyLabel="Не указан"
              date={meta.mountDate}
              durationDays={meta.mountDurationDays}
              disabled={!editSchedule}
              onChange={(mountDate, mountDurationDays) => {
                patchMeta((prev) => ({ ...prev, mountDate, mountDurationDays }));
              }}
            />
            <label className="text-caption text-[var(--muted)]">
              Время
              <select
                className="field mt-0.5 text-sm"
                value={meta.time}
                disabled={!editSchedule}
                onChange={(e) => updateMeta("time", e.target.value)}
              >
                <option value="">Не указано</option>
                {quoteTimeOptions(meta.time).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <DateRangePicker
              dense
              label="Демонтаж"
              emptyLabel="Не указан"
              date={meta.demountDate}
              durationDays={meta.demountDurationDays}
              disabled={!editSchedule}
              onChange={(demountDate, demountDurationDays) => {
                patchMeta((prev) => ({
                  ...prev,
                  demountDate,
                  demountDurationDays,
                }));
              }}
            />
            <div className="col-span-2 text-caption text-[var(--muted)] sm:col-span-1">
              <span className="flex items-baseline justify-between gap-2">
                Площадка
                {meta.venueId && isManager ? (
                  <button
                    type="button"
                    className="text-caption text-[var(--accent)] hover:underline"
                    onClick={() =>
                      patchMeta((prev) => ({ ...prev, place: "", venueId: null }))
                    }
                  >
                    Сменить
                  </button>
                ) : isManager && canCreateVenue ? (
                  <button
                    type="button"
                    className="text-caption text-[var(--accent)] hover:underline"
                    onClick={() => setVenueCreateOpen(true)}
                  >
                    Добавить
                  </button>
                ) : null}
              </span>
              <VenueQuickSearch
                compact
                value={meta.place}
                selectedId={meta.venueId}
                disabled={!isManager}
                onChange={(text) =>
                  patchMeta(
                    (prev) => ({ ...prev, place: text, venueId: null }),
                    "meta:place",
                  )
                }
                onPick={(v) =>
                  patchMeta((prev) => ({
                    ...prev,
                    place: v.name,
                    venueId: v.id,
                  }))
                }
                onClear={() =>
                  patchMeta((prev) => ({ ...prev, place: "", venueId: null }))
                }
              />
            </div>
            <label className="col-span-2 text-caption text-[var(--muted)] sm:col-span-1">
              Менеджер
              {isManager && managers.length > 0 ? (
                <select
                  className="field mt-0.5 text-sm"
                  value={meta.ownerId}
                  onChange={(e) => {
                    const ownerId = e.target.value;
                    const m = managers.find((x) => x.id === ownerId);
                    patchMeta((prev) => ({
                      ...prev,
                      ownerId,
                      managerName: m?.name || prev.managerName,
                    }));
                  }}
                >
                  {!managers.some((m) => m.id === meta.ownerId) &&
                  meta.ownerId ? (
                    <option value={meta.ownerId}>{meta.managerName}</option>
                  ) : null}
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="field mt-0.5 text-sm"
                  value={meta.managerName}
                  disabled
                  readOnly
                />
              )}
            </label>
            <div className="col-span-2 text-caption text-[var(--muted)] sm:col-span-1">
              Календарь
              <div className="mt-0.5">
                <OwnerTagsPicker
                  label=""
                  colored
                  disabled={!isManager}
                  value={meta.calendarOwners}
                  onChange={(calendarOwners) =>
                    updateMeta("calendarOwners", calendarOwners)
                  }
                />
              </div>
              {meta.calendarOwners.length === 0 ? (
                <p className="mt-1 text-caption text-[var(--muted)]">
                  {managerCalendarOwners.length > 0
                    ? `Как у менеджера: ${ownerShorts(managerCalendarOwners)}`
                    : "Без тега событие видно при любом фильтре конторы"}
                </p>
              ) : null}
            </div>
            <div className="col-span-2 text-caption text-[var(--muted)] sm:col-span-1">
              <EventColorField
                className="text-caption"
                label="Цвет в календаре"
                clearLabel="Как у менеджера"
                disabled={!isManager}
                value={meta.eventColor}
                owners={managerCalendarOwners}
                emptyHint="Цвет из профиля менеджера. Подтверждённые — заливка, посчитанные — обводка."
                onChange={(eventColor) => updateMeta("eventColor", eventColor)}
              />
            </div>
            <div className="col-span-2 text-caption text-[var(--muted)] sm:col-span-1">
              <span className="flex items-baseline justify-between gap-2">
                Заказчик
                {isManager && canCreateClient ? (
                  <button
                    type="button"
                    className="text-caption text-[var(--accent)] hover:underline"
                    onClick={() => setClientCreateOpen(true)}
                  >
                    Добавить
                  </button>
                ) : null}
              </span>
              <ClientQuickSearch
                value={meta.client}
                disabled={!isManager}
                onChange={(text) =>
                  patchMeta(
                    (prev) => ({
                      ...prev,
                      client: text,
                      clientId: null,
                      contactId: null,
                    }),
                    "meta:client",
                  )
                }
                onPick={(c) =>
                  patchMeta((prev) => ({
                    ...prev,
                    client: c.companyName,
                    clientId: c.id,
                    contactId: null,
                  }))
                }
              />
            </div>
            <label className="col-span-2 text-caption text-[var(--muted)] sm:col-span-1">
              <span className="flex items-baseline justify-between gap-2">
                Контактное лицо
                {meta.clientId ? (
                  <Link
                    href={`/clients/${meta.clientId}`}
                    target="_blank"
                    className="text-caption text-[var(--accent)] hover:underline"
                  >
                    Добавить
                  </Link>
                ) : null}
              </span>
              <select
                className="field mt-0.5 text-sm"
                value={meta.contactId || ""}
                disabled={!isManager || !meta.clientId}
                onChange={(e) => updateMeta("contactId", e.target.value || null)}
              >
                <option value="">
                  {meta.clientId
                    ? visibleContacts.length
                      ? "Основной контакт"
                      : "В карточке нет контактов"
                    : "Сначала выберите заказчика"}
                </option>
                {visibleContacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contactOptionLabel(contact)}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 text-caption text-[var(--muted)] sm:col-span-1">
              Контактная информация
              <input
                className="field mt-0.5 text-sm"
                value={meta.requestContact}
                disabled={!isManager}
                maxLength={1000}
                placeholder="Телефон, Telegram или примечание"
                onChange={(e) => updateMeta("requestContact", e.target.value)}
              />
            </label>
            <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_4.75rem] items-end gap-2">
              <label className="field flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={meta.cashless}
                  disabled={!isManager}
                  onChange={(e) => updateMeta("cashless", e.target.checked)}
                />
                Безнал
              </label>
              <label
                className="text-caption text-[var(--muted)]"
                title="К безналу от наличной цены (стандарт 10%). Наличные без начисления; безнал = нал / (1 − %/100)."
              >
                %
                <DraftNumberInput
                  aria-label="Начисление безнала, %"
                  min={0}
                  max={99}
                  className="mt-0.5 text-sm"
                  disabled={!isManager}
                  value={meta.cashlessPercent}
                  onChange={(next) =>
                    updateMeta("cashlessPercent", Math.min(99, Math.max(0, next ?? 0)))
                  }
                />
              </label>
            </div>
          </div>

          <QuoteFilesField
            quoteId={quoteId}
            canEdit={isManager || canManageAttachments}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-2.5">
          {meta.clientBrief.trim() && !meta.clientBriefHidden ? (
            <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-[var(--muted)]">
                  ТЗ от заказчика
                </span>
                {isManager ? (
                  <button
                    type="button"
                    className="text-caption text-[var(--muted)] hover:text-[var(--ink)]"
                    onClick={() => updateMeta("clientBriefHidden", true)}
                  >
                    Скрыть
                  </button>
                ) : null}
              </div>
              <AutoTextarea
                className="field mt-1 text-sm"
                disabled={!isManager}
                value={meta.clientBrief}
                onChange={(e) => updateMeta("clientBrief", e.target.value)}
              />
            </div>
          ) : null}
          {meta.clientBrief.trim() && meta.clientBriefHidden && isManager ? (
            <button
              type="button"
              className="self-start text-caption text-[var(--accent)] hover:underline"
              onClick={() => updateMeta("clientBriefHidden", false)}
            >
              ТЗ от заказчика
            </button>
          ) : null}
          <label className="flex min-w-0 flex-col text-caption text-[var(--muted)]">
            ТЗ для календаря
            <AutoTextarea
              className="field mt-0.5 text-sm"
              placeholder="Кратко опишите задачу…"
              disabled={!editBrief}
              value={meta.brief}
              onChange={(e) => updateMeta("brief", e.target.value)}
            />
          </label>
        </div>
      </div>
      {clientCreateOpen && canCreateClient ? (
        <QuoteClientCreateModal
          open
          initialName={meta.client}
          onClose={() => setClientCreateOpen(false)}
          onCreated={(client) => {
            patchMeta((prev) => ({
              ...prev,
              client: client.companyName,
              clientId: client.id,
              contactId: client.contactId,
            }));
          }}
        />
      ) : null}
      {venueCreateOpen && canCreateVenue ? (
        <QuoteVenueCreateModal
          open
          initialName={meta.place}
          onClose={() => setVenueCreateOpen(false)}
          onCreated={(venue) => {
            patchMeta((prev) => ({
              ...prev,
              place: venue.name,
              venueId: venue.id,
            }));
          }}
        />
      ) : null}
    </section>
  );
}
