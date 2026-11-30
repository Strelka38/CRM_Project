"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import { PageHeader } from "@/components/ui";
import {
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { roleLabelRuTitle } from "@/lib/roles";

type Row = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  canAccessPayments: boolean;
  canAccessCalculations: boolean;
  financeScopeOwners: CatalogOwnerValue[];
  payScopeStaff: boolean;
  payScopeManagers: boolean;
};

function asRow(raw: Row): Row {
  return {
    ...raw,
    canAccessPayments: Boolean(raw.canAccessPayments),
    canAccessCalculations: Boolean(raw.canAccessCalculations),
    financeScopeOwners: normalizeOwners(raw.financeScopeOwners),
    payScopeStaff: raw.payScopeStaff !== false,
    payScopeManagers: raw.payScopeManagers !== false,
  };
}

export function UserPersonalAccess() {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const seq = useRef<Record<string, number>>({});

  async function load() {
    await applyLoaded(await fetch("/api/settings/personal-access"));
  }

  async function applyLoaded(res: Response) {
    if (!res.ok) {
      setError("Не удалось загрузить доступы");
      return;
    }
    const data = (await res.json()) as { users?: Row[] };
    setRows((data.users ?? []).map(asRow));
  }

  useEffect(() => {
    void fetch("/api/settings/personal-access").then(applyLoaded);
  }, []);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.name.toLowerCase().includes(needle) ||
        row.email.toLowerCase().includes(needle),
    );
  }, [rows, q]);

  async function commit(next: Row) {
    const n = (seq.current[next.id] ?? 0) + 1;
    seq.current[next.id] = n;
    setRows((cur) => cur.map((row) => (row.id === next.id ? next : row)));
    setSavingId(next.id);
    setSavedId(null);
    setError("");
    const res = await fetch("/api/settings/personal-access", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: next.id,
        canAccessPayments: next.canAccessPayments,
        canAccessCalculations: next.canAccessCalculations,
        financeScopeOwners: next.financeScopeOwners,
        payScopeStaff: next.payScopeStaff,
        payScopeManagers: next.payScopeManagers,
      }),
    });
    if (seq.current[next.id] !== n) return;
    setSavingId(null);
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Не удалось сохранить");
      void load();
      return;
    }
    const data = (await res.json()) as { user?: Row };
    if (data.user) {
      const saved = asRow(data.user);
      setRows((cur) => cur.map((row) => (row.id === saved.id ? saved : row)));
    }
    setSavedId(next.id);
  }

  return (
    <>
      <PageHeader
        title="Личные доступы"
        subtitle="Оплаты и калькуляции открываются конкретному человеку, не роли. Это окно видите только вы."
      />
      {error ? (
        <p className="mb-3 text-sm text-[var(--danger)]">{error}</p>
      ) : null}
      <label className="mb-3 block max-w-sm">
        <span className="sr-only">Найти сотрудника</span>
        <input
          className="field"
          value={q}
          placeholder="Имя или почта"
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--panel)]">
        {visible.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-[var(--muted)]">
            Никого не нашли
          </p>
        ) : (
          <ul>
            {visible.map((row) => (
              <UserBlock
                key={row.id}
                row={row}
                open={row.canAccessPayments || row.canAccessCalculations}
                status={
                  savingId === row.id
                    ? "Сохраняем…"
                    : savedId === row.id
                      ? "Сохранено"
                      : ""
                }
                onChange={commit}
              />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function UserBlock({
  row,
  open,
  status,
  onChange,
}: {
  row: Row;
  open: boolean;
  status: string;
  onChange: (next: Row) => void;
}) {
  return (
    <li className="border-t border-[var(--line)] px-3 py-3 first:border-t-0">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="text-sm text-[var(--ink)]">
            {row.name}
            {!row.active ? (
              <span className="ml-2 text-caption text-[var(--muted)]">неактивен</span>
            ) : null}
          </div>
          <div className="text-caption text-[var(--muted)]">
            {roleLabelRuTitle(row.role)} · {row.email}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Flag
            label="Оплаты"
            checked={row.canAccessPayments}
            onChange={(canAccessPayments) => onChange({ ...row, canAccessPayments })}
          />
          <Flag
            label="Калькуляции"
            checked={row.canAccessCalculations}
            onChange={(canAccessCalculations) =>
              onChange({ ...row, canAccessCalculations })
            }
          />
        </div>
      </div>
      {open ? (
        <div className="mt-3 border-t border-[var(--line)] pt-3">
          <div className="flex flex-wrap items-start gap-x-8 gap-y-3">
            <OwnerTagsPicker
              label="Фирмы"
              value={row.financeScopeOwners}
              onChange={(financeScopeOwners) =>
                onChange({ ...row, financeScopeOwners })
              }
            />
            {row.canAccessPayments ? (
              <div className="space-y-1">
                <span className="ui-label mb-1">
                  В оплатах
                </span>
                <Flag
                  label="Смены сотрудников"
                  checked={row.payScopeStaff}
                  onChange={(payScopeStaff) => onChange({ ...row, payScopeStaff })}
                />
                <Flag
                  label="Менеджеры"
                  checked={row.payScopeManagers}
                  onChange={(payScopeManagers) =>
                    onChange({ ...row, payScopeManagers })
                  }
                />
              </div>
            ) : null}
          </div>
          <p className="mt-2 text-caption leading-snug text-[var(--muted)]">
            Пустые фирмы — все. Иначе только менеджеры и сотрудники ШМ, ДК или NE.
            У менеджера калькуляции и так есть по роли: галочка сужает их до этих фирм.
            {status ? <span className="ml-2 text-[var(--ink)]">{status}</span> : null}
          </p>
        </div>
      ) : null}
    </li>
  );
}

function Flag({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
