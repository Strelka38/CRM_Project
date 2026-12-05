"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import { Button, Card } from "@/components/ui";
import type { LineRow, SubAllocation } from "./types";

type DirectoryRow = { id: string; name: string };

/** Кому из справочника уходит маржа строк с кнопкой «суб». */
export function CalcSubcontractors({
  lines,
  allocations,
  subRevenue,
  unassigned,
  saving,
  onChange,
  onSave,
}: {
  lines: LineRow[];
  allocations: SubAllocation[];
  subRevenue: number;
  unassigned: number;
  saving: boolean;
  onChange: (rows: SubAllocation[]) => void;
  onSave: () => void;
}) {
  const [directory, setDirectory] = useState<DirectoryRow[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const tagged = lines.filter((line) => line.toSub);
  const assigned = allocations.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const air = Math.max(0, unassigned) + Math.max(0, subRevenue - assigned);

  useEffect(() => {
    let alive = true;
    void fetch("/api/subcontractors")
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: DirectoryRow[]) => {
        if (alive && Array.isArray(rows)) setDirectory(rows);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function addSubcontractor() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setError("");
    const res = await fetch("/api/subcontractors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    const data = (await res.json().catch(() => null)) as DirectoryRow | { error?: string } | null;
    if (!res.ok || !data || !("id" in data)) {
      setError("Не удалось добавить");
      return;
    }
    setDirectory((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name, "ru")));
    setName("");
  }

  function update(index: number, patch: Partial<SubAllocation>) {
    onChange(allocations.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  return (
    <div className="space-y-4 pt-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium">Субподряд</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Строки с кнопкой «суб» дают {formatMoney(subRevenue)}. Назначьте,
              кому из справочника должны.
            </p>
          </div>
          <p className="text-sm tabular-nums">
            Воздух <span className="font-medium">{formatMoney(air)}</span>
          </p>
        </div>
        {tagged.length > 0 ? (
          <ul className="mt-3 space-y-1 text-sm">
            {tagged.map((line) => (
              <li key={line.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{line.name}</span>
                <span className="shrink-0 tabular-nums">{formatMoney(line.margin)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">
            Ни одна строка сметы не отмечена «суб».
          </p>
        )}
      </Card>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">
            <span className="ui-label mb-1">Новый субподрядчик</span>
            <input
              className="field w-64"
              value={name}
              placeholder="Название"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <Button type="button" variant="secondary" size="sm" onClick={() => void addSubcontractor()}>
            В справочник
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={onSave}
          >
            Сохранить суммы
          </Button>
        </div>
        {error ? <p className="mb-2 text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="space-y-2">
          {allocations.map((row, index) => (
            <div key={row.id ?? index} className="flex flex-wrap items-center gap-2">
              <select
                className="field w-64"
                value={row.subcontractorId}
                onChange={(event) => {
                  const found = directory.find((item) => item.id === event.target.value);
                  update(index, {
                    subcontractorId: event.target.value,
                    name: found?.name ?? row.name,
                  });
                }}
              >
                <option value="">Субподрядчик</option>
                {directory.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                className="field w-32 text-right"
                value={row.amount || ""}
                onChange={(event) =>
                  update(index, { amount: Number(event.target.value) || 0 })
                }
              />
              <button
                type="button"
                className="text-sm text-[var(--danger)]"
                onClick={() => onChange(allocations.filter((_, i) => i !== index))}
              >
                Убрать
              </button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              onChange([
                ...allocations,
                { subcontractorId: "", name: "", amount: 0 },
              ])
            }
          >
            Добавить
          </Button>
        </div>
      </Card>
    </div>
  );
}
