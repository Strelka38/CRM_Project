"use client";

import type { Dispatch, SetStateAction } from "react";
import type { EquipmentItemPayload } from "./api";
import type { EquipUnit } from "./types";

/** Единицы выбранной позиции: добавить, догнать до склада, убрать (или списать). */
export function useCatalogUnits({
  selectedItemId,
  setUnitsByItem,
  setSelectedUnitIds,
  setBulkBusy,
  setCsvMessage,
  applyEquipmentItemPayload,
  ensureItemUnits,
  loadItems,
  setWriteOffReason,
  setWriteOffComment,
  setWriteOffError,
  setWriteOffOpen,
}: {
  selectedItemId: string | null;
  setUnitsByItem: Dispatch<SetStateAction<Record<string, EquipUnit[]>>>;
  setSelectedUnitIds: Dispatch<SetStateAction<Set<string>>>;
  setBulkBusy: Dispatch<SetStateAction<boolean>>;
  setCsvMessage: Dispatch<SetStateAction<string>>;
  applyEquipmentItemPayload: (itemId: string, data: EquipmentItemPayload) => void;
  ensureItemUnits: (itemId: string, force?: boolean) => Promise<void>;
  loadItems: () => Promise<void>;
  setWriteOffReason: Dispatch<SetStateAction<"DAMAGED" | "LOST">>;
  setWriteOffComment: Dispatch<SetStateAction<string>>;
  setWriteOffError: Dispatch<SetStateAction<string>>;
  setWriteOffOpen: Dispatch<SetStateAction<boolean>>;
}) {
  async function addUnitToSelectedItem() {
    if (!selectedItemId) return;
    setBulkBusy(true);
    setCsvMessage("");
    try {
      const res = await fetch(`/api/equipment/items/${selectedItemId}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addUnit: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCsvMessage(data.error || "Не удалось добавить единицу");
        return;
      }
      const item = data.item ?? data;
      applyEquipmentItemPayload(selectedItemId, item);
      if (!Array.isArray(item.equipmentUnits)) {
        await ensureItemUnits(selectedItemId, true);
      }
    } catch {
      setCsvMessage("Не удалось добавить единицу");
    } finally {
      setBulkBusy(false);
    }
  }

  async function syncSelectedItemUnits() {
    if (!selectedItemId) return;
    setBulkBusy(true);
    setCsvMessage("");
    try {
      const res = await fetch(`/api/equipment/items/${selectedItemId}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sync: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCsvMessage(data.error || "Не удалось догнать единицы");
        return;
      }
      const item = data.item ?? data;
      applyEquipmentItemPayload(selectedItemId, item);
      if (!Array.isArray(item.equipmentUnits)) {
        await ensureItemUnits(selectedItemId, true);
      }
    } catch {
      setCsvMessage("Не удалось догнать единицы");
    } finally {
      setBulkBusy(false);
    }
  }

  async function removeSelectedItemUnit(unit: EquipUnit) {
    const label = unit.label || `№${unit.unitNumber}`;
    if (!confirm(`Убрать единицу ${label} со склада?`)) return;
    setBulkBusy(true);
    setCsvMessage("");
    try {
      const res = await fetch(`/api/equipment/units/${unit.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.status === 403) {
        setSelectedUnitIds(new Set([unit.id]));
        setWriteOffReason("DAMAGED");
        setWriteOffComment("");
        setWriteOffError("");
        setWriteOffOpen(true);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCsvMessage(data.error || "Не удалось убрать единицу");
        return;
      }
      if (selectedItemId) {
        setUnitsByItem((prev) => ({
          ...prev,
          [selectedItemId]: (prev[selectedItemId] ?? []).filter(
            (u) => u.id !== unit.id,
          ),
        }));
        setSelectedUnitIds((prev) => {
          if (!prev.has(unit.id)) return prev;
          const next = new Set(prev);
          next.delete(unit.id);
          return next;
        });
        void loadItems();
      }
    } catch {
      setCsvMessage("Не удалось убрать единицу");
    } finally {
      setBulkBusy(false);
    }
  }

  return { addUnitToSelectedItem, syncSelectedItemUnits, removeSelectedItemUnit };
}
