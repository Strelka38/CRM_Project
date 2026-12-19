"use client";

import { useMemo, useState } from "react";
import { Button, Card, DraftNumberInput } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import {
  assignedAllocationSum,
  totalsBySubcontractor,
} from "@/lib/calc-subcontract";
import { lineCost, lineSubIncome } from "./totals";
import type { LineRow, SubcontractorOption } from "./types";

export function CalcSubcontractLines({
  lines,
  subcontractors,
  canAddToDirectory = false,
  onChangeAllocations,
  onAddSubcontractor,
  discountScale = 1,
}: {
  lines: LineRow[];
  subcontractors: SubcontractorOption[];
  canAddToDirectory?: boolean;
  onChangeAllocations: (
    id: string,
    allocations: NonNullable<LineRow["subAllocations"]>,
  ) => void;
  onAddSubcontractor: (input: {
    name: string;
    contact: string;
    phone: string;
    comment: string;
  }) => Promise<SubcontractorOption | null>;
  discountScale?: number;
}) {
  const subLines = lines.filter((line) => line.toSub);
  const byId = useMemo(
    () => new Map(subcontractors.map((row) => [row.id, row])),
    [subcontractors],
  );
  const totals = totalsBySubcontractor(subLines);
  const income = subLines.reduce(
    (sum, line) => sum + lineSubIncome(line, discountScale),
    0,
  );
  const expense = subLines.reduce((sum, line) => sum + lineCost(line), 0);
  const remainder = income - expense;
  const [newName, setNewName] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newComment, setNewComment] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  async function addToDirectory() {
    setAddError("");
    if (!newName.trim()) {
      setAddError("Укажите название");
      return;
    }
    setAdding(true);
    try {
      const created = await onAddSubcontractor({
        name: newName,
        contact: newContact,
        phone: newPhone,
        comment: newComment,
      });
      if (!created) {
        setAddError("Не удалось добавить в базу");
        return;
      }
      setNewName("");
      setNewContact("");
      setNewPhone("");
      setNewComment("");
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="mb-6 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">Субподряд</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Доход — рассчитанная доля позиции. Расход — суммы подрядчикам.
            Разница остаётся в общем результате отдельно от фирм.
          </p>
        </div>
        <p className="text-sm tabular-nums text-[var(--muted)]">
          Доход {formatMoney(income)} · Расход {formatMoney(expense)} · Разница{" "}
          {formatMoney(remainder)}
        </p>
      </div>

      <Card>
        {subLines.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
            Отметьте «Суб.» у позиции в смете
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {subLines.map((line) => {
              const allocations = line.subAllocations ?? [];
              const assigned = allocations.filter((row) => row.subcontractorId);
              const sum = assignedAllocationSum(allocations);
              const lineIncome = lineSubIncome(line, discountScale);
              const lineExpense = lineCost(line);
              return (
                <li key={line.id} className="space-y-2 px-3 py-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="min-w-0 font-medium">{line.name}</p>
                    <p className="text-caption tabular-nums text-[var(--muted)]">
                      Доход {formatMoney(lineIncome)} · Расход{" "}
                      {formatMoney(lineExpense)} · Разница{" "}
                      {formatMoney(lineIncome - lineExpense)}
                    </p>
                  </div>
                  {allocations.map((row, idx) => (
                    <div
                      key={`${line.id}-${idx}`}
                      className="grid grid-cols-[minmax(0,1fr)_6.5rem_auto] items-center gap-1"
                    >
                      <select
                        className="field py-1 text-sm"
                        aria-label="Субподрядчик"
                        value={row.subcontractorId}
                        onChange={(e) => {
                          const next = allocations.map((item, i) =>
                            i === idx
                              ? { ...item, subcontractorId: e.target.value }
                              : item,
                          );
                          onChangeAllocations(line.id, next);
                        }}
                      >
                        <option value="">Выберите</option>
                        {subcontractors
                          .filter(
                            (opt) =>
                              opt.active || opt.id === row.subcontractorId,
                          )
                          .map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.name}
                              {opt.active ? "" : " (архив)"}
                            </option>
                          ))}
                      </select>
                      <DraftNumberInput
                        aria-label="Расход"
                        min={0}
                        className="w-full py-1 text-right text-sm"
                        value={row.amount}
                        onChange={(next) => {
                          const copy = allocations.map((item, i) =>
                            i === idx
                              ? { ...item, amount: Math.max(0, next ?? 0) }
                              : item,
                          );
                          onChangeAllocations(line.id, copy);
                        }}
                      />
                      <button
                        type="button"
                        className="px-1 text-caption text-[var(--muted)] hover:underline"
                        onClick={() =>
                          onChangeAllocations(
                            line.id,
                            allocations.filter((_, i) => i !== idx),
                          )
                        }
                      >
                        Удалить
                      </button>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      className="text-caption text-[var(--accent-deep)] hover:underline"
                      onClick={() =>
                        onChangeAllocations(line.id, [
                          ...allocations,
                          { subcontractorId: "", amount: 0 },
                        ])
                      }
                    >
                      Добавить субподрядчика
                    </button>
                    {assigned.length > 0 ? (
                      <span className="text-caption tabular-nums text-[var(--muted)]">
                        итого {formatMoney(sum)}
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {totals.length > 0 ? (
          <div className="border-t border-[var(--line)] px-3 py-2 text-sm">
            <p className="mb-1 text-caption text-[var(--muted)]">По подрядчику</p>
            <ul className="space-y-0.5">
              {totals.map((row) => (
                <li
                  key={row.subcontractorId}
                  className="flex justify-between gap-2"
                >
                  <span>{byId.get(row.subcontractorId)?.name ?? "Субподрядчик"}</span>
                  <span className="tabular-nums">{formatMoney(row.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {canAddToDirectory ? (
          <div className="space-y-2 border-t border-[var(--line)] px-3 py-2.5">
            <p className="text-caption text-[var(--muted)]">Добавить в базу</p>
            <div className="grid gap-1 md:grid-cols-4">
              <input
                className="field py-1 text-sm"
                placeholder="Название"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <input
                className="field py-1 text-sm"
                placeholder="Контакт"
                value={newContact}
                onChange={(e) => setNewContact(e.target.value)}
              />
              <input
                className="field py-1 text-sm"
                placeholder="Телефон"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
              />
              <input
                className="field py-1 text-sm"
                placeholder="Комментарий"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
              />
            </div>
            {addError ? (
              <p className="text-caption text-[var(--danger)]">{addError}</p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                disabled={adding}
                onClick={() => void addToDirectory()}
              >
                В базу
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
    </section>
  );
}
