"use client";

import { useEffect, useMemo, useState } from "react";
import {
  allocateLaborByEmployeeOwners,
  CATALOG_OWNERS,
  ownerShorts,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { formatMoney } from "@/lib/format";
import { TableColumns } from "@/components/ui";
import type { calcByZones } from "@/lib/quote-calc";

type ZoneCalc = ReturnType<typeof calcByZones>;

type LaborRow = {
  id: string;
  pay: number;
  payMode: "SHIFT" | "HOURLY";
  hours: number | null;
  isFreelancer?: boolean;
  owners?: CatalogOwnerValue[] | null;
  user: {
    id: string;
    name: string;
    owners?: CatalogOwnerValue[] | null;
  };
  specialty: { id: string; name: string };
};

function FirmBadges({ owners }: { owners?: CatalogOwnerValue[] | null }) {
  const list = owners?.length
    ? CATALOG_OWNERS.filter((o) => owners.includes(o.value))
    : [];
  if (list.length === 0) {
    return (
      <span className="text-xs text-[var(--muted)]" title="Без тега фирмы">
        —
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap gap-1">
      {list.map((o) => (
        <span
          key={o.value}
          title={o.label}
          className="rounded border border-[var(--solid)] bg-[var(--solid)] px-1.5 py-0.5 text-caption font-medium uppercase text-[var(--on-solid)]"
        >
          {o.short}
        </span>
      ))}
    </span>
  );
}

export function QuoteSummary({
  quoteId,
  summary,
  discountPercent,
  onDiscountPercentChange,
  cashlessPercent,
  onCashlessPercentChange,
  cashless,
  canEdit,
  laborKey = 0,
}: {
  quoteId: string;
  summary: ZoneCalc;
  discountPercent: number;
  onDiscountPercentChange: (v: number) => void;
  cashlessPercent: number;
  onCashlessPercentChange: (v: number) => void;
  cashless: boolean;
  canEdit: boolean;
  /** Bump when assignments change so ФОТ refreshes. */
  laborKey?: number;
}) {
  const [labor, setLabor] = useState<LaborRow[]>([]);
  const laborFetchKey = `${quoteId}:${laborKey}`;
  const [laborDoneKey, setLaborDoneKey] = useState<string | null>(null);
  const laborLoading = laborDoneKey !== laborFetchKey;

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/quotes/${quoteId}/assignments`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setLabor(data);
      })
      .finally(() => {
        if (!cancelled) setLaborDoneKey(laborFetchKey);
      });
    return () => {
      cancelled = true;
    };
  }, [quoteId, laborKey, laborFetchKey]);

  const money = (value: number) => formatMoney(value, cashless ? 2 : 0);

  const laborAlloc = useMemo(
    () =>
      allocateLaborByEmployeeOwners(
        labor.map((a) => ({
          pay: a.pay,
          owners: a.owners?.length ? a.owners : a.user.owners,
        })),
      ),
    [labor],
  );

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">Сводная ведомость</h2>
            <p className="text-sm text-[var(--muted)]">
              Итоги по зонам: оборудование, услуги, скидка
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="text-[var(--muted)]">Начисление %</span>
              <input
                type="number"
                min={0}
                max={99}
                step={0.1}
                className="field mt-1 w-28"
                disabled={!canEdit}
                value={cashlessPercent}
                onChange={(e) =>
                  onCashlessPercentChange(
                    Math.min(99, Math.max(0, Number(e.target.value) || 0)),
                  )
                }
              />
            </label>
            <label className="text-sm">
              <span className="text-[var(--muted)]">Скидка %</span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.1}
                className="field mt-1 w-28"
                disabled={!canEdit}
                value={discountPercent}
                onChange={(e) =>
                  onDiscountPercentChange(
                    Math.max(0, Number(e.target.value) || 0),
                  )
                }
              />
            </label>
          </div>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Режим: {cashless ? "безнал" : "наличные"}. Начисление {cashlessPercent.toLocaleString("ru-RU")}%
          применяется к безналичной цене позиций (база — наличные).
        </p>

        <TableColumns tableId="quote.summary.zones" className="data-table-shell">
          <table className="data-table w-full min-w-[680px] text-sm">
            <thead className="bg-[var(--table-head)] text-caption font-medium text-[var(--muted)]">
              <tr>
                <th data-col="num" data-label="№" className="px-3 py-2 text-left">№</th>
                <th data-col="zone" data-label="Зона" className="px-3 py-2 text-left">Зона</th>
                <th data-col="equipment" data-label="Оборудование" className="px-3 py-2 text-right">Оборудование</th>
                <th data-col="services" data-label="Услуги" className="px-3 py-2 text-right">Услуги</th>
                <th data-col="subtotal" data-label="Итого" className="px-3 py-2 text-right">Итого</th>
                <th data-col="discount" data-label="Скидка" className="px-3 py-2 text-right">Скидка</th>
                <th data-col="payable" data-label="К оплате" className="px-3 py-2 text-right">К оплате</th>
              </tr>
            </thead>
            <tbody>
              {summary.zones.map((z, i) => (
                <tr
                  key={z.zoneId}
                  className={`border-t border-[var(--line)] ${
                    z.active === false ? "opacity-50" : ""
                  }`}
                >
                  <td data-col="num" className="px-3 py-2 text-[var(--muted)]">{i + 1}</td>
                  <td data-col="zone" className="px-3 py-2 font-medium">
                    {z.name}
                    {z.active === false ? (
                      <span className="ml-2 text-caption font-normal text-[var(--muted)]">
                        выкл.
                      </span>
                    ) : null}
                  </td>
                  <td data-col="equipment" className="px-3 py-2 text-right tabular-nums">
                    {money(z.equipmentTotal + z.consumablesTotal)}
                  </td>
                  <td data-col="services" className="px-3 py-2 text-right tabular-nums">
                    {money(z.servicesTotal)}
                  </td>
                  <td data-col="subtotal" className="px-3 py-2 text-right tabular-nums">
                    {money(z.subtotal)}
                  </td>
                  <td data-col="discount" className="px-3 py-2 text-right text-xs text-[var(--muted)]">
                    {discountPercent.toLocaleString("ru-RU")}% ·{" "}
                    {money(z.discount)}
                  </td>
                  <td data-col="payable" className="px-3 py-2 text-right font-medium tabular-nums">
                    {money(z.payable)}
                    {z.tax > 0 ? (
                      <span className="mt-0.5 block text-caption font-normal text-[var(--muted)]">
                        налоги {money(z.tax)}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-[var(--ink)]/20 bg-[var(--selected)]/30">
                <td className="px-3 py-3" colSpan={2}>
                  <span className="font-medium">Итого клиенту</span>
                </td>
                <td data-col="equipment" className="px-3 py-3 text-right font-medium tabular-nums">
                  {money(summary.equipmentTotal + summary.consumablesTotal)}
                </td>
                <td data-col="services" className="px-3 py-3 text-right font-medium tabular-nums">
                  {money(summary.servicesTotal)}
                </td>
                <td data-col="subtotal" className="px-3 py-3 text-right font-medium tabular-nums">
                  {money(summary.subtotal)}
                </td>
                <td data-col="discount" className="px-3 py-3 text-right font-medium tabular-nums">
                  {money(summary.discount)}
                </td>
                <td data-col="payable" className="px-3 py-3 text-right font-display text-lg tabular-nums">
                  {money(summary.payable)}
                </td>
              </tr>
            </tbody>
          </table>
        </TableColumns>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">Фонд оплаты труда</h2>
            <p className="text-sm text-[var(--muted)]">
              Назначенные сотрудники: оплата смены/часов по ставке, учёт по
              фирмам (тегам) сотрудника
            </p>
          </div>
          <div className="text-right">
            <p className="ui-label">ФОТ всего</p>
            <p className="font-display text-2xl tabular-nums">
              {formatMoney(laborAlloc.total)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {CATALOG_OWNERS.map((o) => {
            const amount = laborAlloc.byCompany[o.value] || 0;
            if (amount <= 0) return null;
            return (
              <div
                key={o.value}
                className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-sm"
              >
                <span className="mr-2 rounded border border-[var(--solid)] bg-[var(--solid)] px-1.5 py-0.5 text-caption font-medium uppercase text-[var(--on-solid)]">
                  {o.short}
                </span>
                <span className="text-[var(--muted)]">{o.label}: </span>
                <span className="font-medium tabular-nums">
                  {formatMoney(amount)}
                </span>
              </div>
            );
          })}
          {laborAlloc.untagged > 0 && (
            <div className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-sm">
              <span className="text-[var(--muted)]">Без тега фирмы: </span>
              <span className="font-medium tabular-nums">
                {formatMoney(laborAlloc.untagged)}
              </span>
            </div>
          )}
        </div>

        <TableColumns tableId="quote.summary.labor" className="data-table-shell">
          <table className="data-table w-full min-w-[600px] text-sm">
            <thead className="bg-[var(--table-head)] text-caption font-medium text-[var(--muted)]">
              <tr>
                <th data-col="person" data-label="Сотрудник" className="px-3 py-2 text-left">Сотрудник</th>
                <th data-col="role" data-label="Должность" className="px-3 py-2 text-left">Должность</th>
                <th data-col="firm" data-label="Фирма" className="px-3 py-2 text-left">Фирма</th>
                <th data-col="mode" data-label="Режим" className="px-3 py-2 text-left">Режим</th>
                <th data-col="pay" data-label="К выплате" className="px-3 py-2 text-right">К выплате</th>
              </tr>
            </thead>
            <tbody>
              {laborLoading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-center text-[var(--muted)]"
                  >
                    Загрузка назначений…
                  </td>
                </tr>
              ) : labor.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-center text-[var(--muted)]"
                  >
                    Сотрудники на мероприятие ещё не назначены — ФОТ = 0
                  </td>
                </tr>
              ) : (
                labor.map((a) => (
                  <tr key={a.id} className="border-t border-[var(--line)]">
                    <td data-col="person" className="px-3 py-2 font-medium">
                      {a.user.name}
                      {a.isFreelancer ? (
                        <span className="ml-1 text-caption font-normal text-[var(--muted)]">
                          фр.
                        </span>
                      ) : null}
                    </td>
                    <td data-col="role" className="px-3 py-2">{a.specialty.name}</td>
                    <td data-col="firm" className="px-3 py-2">
                      <FirmBadges
                        owners={a.owners?.length ? a.owners : a.user.owners}
                      />
                      <span className="sr-only">
                        {ownerShorts(
                          a.owners?.length ? a.owners : a.user.owners,
                        )}
                      </span>
                    </td>
                    <td data-col="mode" className="px-3 py-2 text-[var(--muted)]">
                      {a.payMode === "HOURLY"
                        ? `${a.hours ?? 0} ч`
                        : "Смена"}
                    </td>
                    <td data-col="pay" className="px-3 py-2 text-right font-medium tabular-nums">
                      {formatMoney(a.pay)}
                    </td>
                  </tr>
                ))
              )}
              {labor.length > 0 && (
                <tr className="border-t-2 border-[var(--ink)]/20 bg-[var(--selected)]/30">
                  <td className="px-3 py-3 font-medium" colSpan={4}>
                    Итого ФОТ на мероприятие
                  </td>
                  <td data-col="pay" className="px-3 py-3 text-right font-display text-lg tabular-nums">
                    {formatMoney(laborAlloc.total)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </TableColumns>

        {laborAlloc.total > 0 && summary.payable > 0 && (
          <p className="text-xs text-[var(--muted)]">
            ФОТ {formatMoney(laborAlloc.total)} ·{" "}
            {(
              (laborAlloc.total / summary.payable) *
              100
            ).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}
            % от суммы к оплате клиентом ({formatMoney(summary.payable)})
          </p>
        )}
      </div>
    </div>
  );
}
