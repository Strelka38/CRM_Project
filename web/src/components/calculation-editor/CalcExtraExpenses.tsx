"use client";

import { formatMoney } from "@/lib/format";
import { CATALOG_OWNERS } from "@/lib/catalog-owner";
import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import {
  DirectoryAddButton,
  DirectoryIconButton,
  IconPlusDoc,
  IconSave,
  IconTrash,
} from "@/components/DirectoryToolbar";
import { Button, Card, TableColumns } from "@/components/ui";
import {
  expenseAmountSum,
  expenseToAmountMode,
  expenseWithOwners,
} from "./rows";
import type { ExpensePayee, ExpenseRow, StaffPerson } from "./types";

type UpdateExpense = (idx: number, update: (row: ExpenseRow) => ExpenseRow) => void;

const modeButton = (active: boolean) =>
  `rounded px-2 py-0.5 ${
    active
      ? "bg-[var(--solid)] text-[var(--on-solid)]"
      : "text-[var(--muted)] hover:text-[var(--ink)]"
  }`;

function ExpenseRowView({
  e,
  idx,
  staffPeople,
  onUpdate,
  onRemove,
}: {
  e: ExpenseRow;
  idx: number;
  staffPeople: StaffPerson[];
  onUpdate: UpdateExpense;
  onRemove: (idx: number) => void;
}) {
  const amountSum = expenseAmountSum(e);
  return (
    <tr className="border-t border-[var(--line)] align-top">
      <td data-col="name" className="px-4 py-2">
        <input
          className="field"
          placeholder="Например, транспорт"
          value={e.name}
          onChange={(ev) =>
            onUpdate(idx, (row) => ({ ...row, name: ev.target.value }))
          }
        />
        <select
          className="field mt-1"
          value={e.payeeKind}
          onChange={(ev) =>
            onUpdate(idx, (row) => ({
              ...row,
              payeeKind: ev.target.value as ExpensePayee,
              userId: ev.target.value === "NONE" ? null : row.userId,
            }))
          }
        >
          <option value="NONE">Подрядчику</option>
          <option value="RENTAL">Аренда</option>
          <option value="COMPENSATION">
            Компенсация расходов
          </option>
        </select>
        {e.payeeKind !== "NONE" ? (
          <select
            className="field mt-1"
            value={e.userId ?? ""}
            onChange={(ev) =>
              onUpdate(idx, (row) => ({
                ...row,
                userId: ev.target.value || null,
              }))
            }
          >
            <option value="">Сотрудник</option>
            {staffPeople.map((p) => {
              const same = staffPeople.filter((x) => x.name === p.name).length;
              return (
                <option key={p.id} value={p.id}>
                  {same > 1 && p.email ? `${p.name} · ${p.email}` : p.name}
                </option>
              );
            })}
          </select>
        ) : null}
      </td>
      <td className="px-4 py-2">
        {e.mode === "SHARE" ? (
          <input
            type="number"
            min={0}
            className="field"
            value={e.amount}
            onChange={(ev) =>
              onUpdate(idx, (row) => ({
                ...row,
                amount: Number(ev.target.value) || 0,
              }))
            }
          />
        ) : (
          <div className="pt-1 text-right tabular-nums text-[var(--muted)]">
            {formatMoney(amountSum)}
          </div>
        )}
      </td>
      <td className="px-4 py-2">
        <div className="mb-2 inline-flex rounded-md border border-[var(--line)] p-0.5 text-caption">
          <button
            type="button"
            className={modeButton(e.mode === "SHARE")}
            onClick={() => onUpdate(idx, (row) => ({ ...row, mode: "SHARE" }))}
          >
            Доли
          </button>
          <button
            type="button"
            className={modeButton(e.mode === "AMOUNT")}
            onClick={() =>
              onUpdate(idx, (row) => expenseToAmountMode(row, amountSum))
            }
          >
            Суммы
          </button>
        </div>

        {e.mode === "SHARE" ? (
          <div>
            <OwnerTagsPicker
              label=""
              compact
              value={e.owners}
              onChange={(owners) =>
                onUpdate(idx, (row) => expenseWithOwners(row, owners))
              }
            />
            <p className="mt-1 text-caption text-[var(--muted)]">
              {e.owners.length === 0
                ? "Без тегов — по долям выручки сметы"
                : `Поровну между ${e.owners.length}`}
            </p>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {CATALOG_OWNERS.map((c) => (
              <label key={c.value} className="block text-xs">
                <span className="text-[var(--muted)]">
                  {c.short}
                </span>
                <input
                  type="number"
                  min={0}
                  className="field mt-0.5"
                  value={e.amounts[c.value]}
                  onChange={(ev) =>
                    onUpdate(idx, (row) => ({
                      ...row,
                      mode: "AMOUNT",
                      amounts: {
                        ...row.amounts,
                        [c.value]: Number(ev.target.value) || 0,
                      },
                    }))
                  }
                />
              </label>
            ))}
          </div>
        )}
      </td>
      <td className="px-4 py-2">
        <DirectoryIconButton
          title="Удалить"
          danger
          onClick={() => onRemove(idx)}
        >
          <IconTrash />
        </DirectoryIconButton>
      </td>
    </tr>
  );
}

/** Доп. расходы: доли по тегам фирм или натуральные суммы на компании. */
export function CalcExtraExpenses({
  expenses,
  staffPeople,
  saving,
  onAdd,
  onUpdate,
  onRemove,
  onSave,
}: {
  expenses: ExpenseRow[];
  staffPeople: StaffPerson[];
  saving: boolean;
  onAdd: () => void;
  onUpdate: UpdateExpense;
  onRemove: (idx: number) => void;
  onSave: () => void;
}) {
  return (
    <section className="mb-6 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">Дополнительные расходы</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Режим «Доли»: без тегов — по долям выручки; с тегами ШМ/ДК/NE —
            поровну между выбранными. Режим «Суммы» — натуральные суммы на
            компании.
          </p>
        </div>
        <DirectoryAddButton
          title="Добавить расход"
          icon={<IconPlusDoc />}
          onClick={onAdd}
        />
      </div>

      <Card>
        {expenses.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-[var(--muted)]">
            Доп. расходов пока нет
          </p>
        ) : (
          <TableColumns tableId="calc.expenses" className="data-table-shell">
            <table className="data-table data-table--editable w-full min-w-[600px] text-left text-sm">
              <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                <tr>
                  <th data-col="name" data-label="Название" className="px-4 py-3">Название</th>
                  <th data-col="amount" data-label="Сумма" className="px-4 py-3 w-28">Сумма</th>
                  <th data-col="split" data-label="Распределение" className="px-4 py-3">Распределение</th>
                  <th className="px-4 py-3 w-20" />
                </tr>
              </thead>
              <tbody>
                {expenses.map((e, idx) => (
                  <ExpenseRowView
                    key={e.id ?? `new-${idx}`}
                    e={e}
                    idx={idx}
                    staffPeople={staffPeople}
                    onUpdate={onUpdate}
                    onRemove={onRemove}
                  />
                ))}
              </tbody>
            </table>
          </TableColumns>
        )}
        <div className="flex justify-end border-t border-[var(--line)] px-4 py-3">
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={onSave}
          >
            <IconSave />
            Сохранить расходы
          </Button>
        </div>
      </Card>
    </section>
  );
}
