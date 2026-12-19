"use client";

import { useEffect, useState } from "react";
import {
  DirectoryAddButton,
  DirectoryMobileBar,
} from "@/components/DirectoryToolbar";
import { ICON_SIZE, IconFolder } from "@/components/ui/icons";
import { useRememberedState } from "@/lib/use-view-memory";

type Row = {
  id: string;
  name: string;
  contact: string;
  phone: string;
  comment: string;
  active: boolean;
  used?: boolean;
};

const emptyForm = { name: "", contact: "", phone: "", comment: "" };

export function SubcontractorsAdmin() {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useRememberedState("subcontractors.q", "");
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState(emptyForm);

  async function load(search = q) {
    const params = new URLSearchParams();
    params.set("active", "0");
    if (search.trim()) params.set("q", search.trim());
    const res = await fetch(`/api/subcontractors?${params}`);
    if (!res.ok) {
      setError("Не удалось загрузить субподрядчиков");
      setRows([]);
      return;
    }
    setError("");
    setRows(await res.json());
  }

  useEffect(() => {
    const t = setTimeout(() => void load(q), q.trim() ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function createRow() {
    setError("");
    if (!form.name.trim()) {
      setError("Укажите название");
      return;
    }
    const res = await fetch("/api/subcontractors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(typeof body?.error === "string" ? body.error : "Не удалось создать");
      return;
    }
    setForm(emptyForm);
    setShowCreate(false);
    void load(q);
  }

  async function saveEdit() {
    if (!editId) return;
    const res = await fetch(`/api/subcontractors/${editId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edit),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(typeof body?.error === "string" ? body.error : "Не удалось сохранить");
      return;
    }
    setEditId(null);
    void load(q);
  }

  async function setActive(id: string, active: boolean) {
    await fetch(`/api/subcontractors/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    });
    void load(q);
  }

  return (
    <div className="w-full min-w-0 px-2 py-3 md:px-3">
      <h1 className="mb-3 text-title font-medium">Субподрядчики</h1>
      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
        <DirectoryMobileBar
          q={q}
          onQ={setQ}
          searchPlaceholder="Название, контакт, телефон…"
          primary={{
            label: showCreate ? "Скрыть форму" : "Добавить",
            onClick: () => setShowCreate((v) => !v),
          }}
          sheetTitle="Субподрядчики"
        />
        <div className="hidden w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 md:flex">
          <DirectoryAddButton
            title="+ Субподрядчик"
            icon={<IconFolder size={ICON_SIZE.bar} />}
            onClick={() => setShowCreate((v) => !v)}
          />
          <input
            type="search"
            className="field max-w-md py-1.5 text-sm"
            placeholder="Поиск по названию, контакту, телефону…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {error ? (
          <p className="border-b border-[var(--line)] px-4 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
        {showCreate ? (
          <div className="grid gap-2 border-b border-[var(--line)] p-3 md:grid-cols-4">
            <input
              className="field py-1.5 text-sm"
              placeholder="Название"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <input
              className="field py-1.5 text-sm"
              placeholder="Контакт"
              value={form.contact}
              onChange={(e) => setForm({ ...form, contact: e.target.value })}
            />
            <input
              className="field py-1.5 text-sm"
              placeholder="Телефон"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <input
              className="field py-1.5 text-sm"
              placeholder="Комментарий"
              value={form.comment}
              onChange={(e) => setForm({ ...form, comment: e.target.value })}
            />
            <div className="md:col-span-4">
              <button
                type="button"
                className="rounded-md border border-[var(--line)] px-3 py-1 text-sm"
                onClick={() => void createRow()}
              >
                Сохранить
              </button>
            </div>
          </div>
        ) : null}
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-[var(--muted)]">
            Субподрядчиков пока нет
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {rows.map((row) => (
              <li key={row.id} className="px-3 py-2">
                {editId === row.id ? (
                  <div className="grid gap-1 md:grid-cols-4">
                    <input
                      className="field py-1 text-sm"
                      value={edit.name}
                      onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                    />
                    <input
                      className="field py-1 text-sm"
                      value={edit.contact}
                      onChange={(e) =>
                        setEdit({ ...edit, contact: e.target.value })
                      }
                    />
                    <input
                      className="field py-1 text-sm"
                      value={edit.phone}
                      onChange={(e) => setEdit({ ...edit, phone: e.target.value })}
                    />
                    <input
                      className="field py-1 text-sm"
                      value={edit.comment}
                      onChange={(e) =>
                        setEdit({ ...edit, comment: e.target.value })
                      }
                    />
                    <div className="flex gap-2 md:col-span-4">
                      <button
                        type="button"
                        className="text-sm text-[var(--accent-deep)]"
                        onClick={() => void saveEdit()}
                      >
                        Сохранить
                      </button>
                      <button
                        type="button"
                        className="text-sm text-[var(--muted)]"
                        onClick={() => setEditId(null)}
                      >
                        Отмена
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {row.name}
                        {row.active ? "" : " · архив"}
                      </p>
                      <p className="text-caption text-[var(--muted)]">
                        {[row.contact, row.phone, row.comment]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </p>
                    </div>
                    <div className="flex gap-2 text-caption">
                      <button
                        type="button"
                        className="text-[var(--accent-deep)]"
                        onClick={() => {
                          setEditId(row.id);
                          setEdit({
                            name: row.name,
                            contact: row.contact,
                            phone: row.phone,
                            comment: row.comment,
                          });
                        }}
                      >
                        Править
                      </button>
                      <button
                        type="button"
                        className="text-[var(--muted)]"
                        onClick={() => void setActive(row.id, !row.active)}
                      >
                        {row.active ? "В архив" : "Вернуть"}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
