"use client";

import { useRef, useState } from "react";

/** CSV каталога и складские отчёты: экспорт, импорт, «догнать до склада». */
export function useCatalogCsv({
  selectedItemId,
  ensureItemUnits,
  loadCats,
  loadItems,
  loadKits,
}: {
  selectedItemId: string | null;
  ensureItemUnits: (itemId: string, force?: boolean) => Promise<void>;
  loadCats: () => Promise<void>;
  loadItems: () => Promise<void>;
  loadKits: () => Promise<void>;
}) {
  const csvImportRef = useRef<HTMLInputElement>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvMessage, setCsvMessage] = useState("");

  async function exportCsv() {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      const res = await fetch("/api/catalog/export", {
        credentials: "same-origin",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setCsvMessage(data.error || "Не удалось экспортировать");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        res.headers
          .get("Content-Disposition")
          ?.match(/filename="([^"]+)"/)?.[1] || "catalog.csv";
      a.click();
      URL.revokeObjectURL(url);
      setCsvMessage("CSV скачан");
    } catch {
      setCsvMessage("Не удалось экспортировать");
    } finally {
      setCsvBusy(false);
    }
  }

  async function importCsv(file: File) {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/catalog/import", {
        method: "POST",
        credentials: "same-origin",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCsvMessage(data.error || "Не удалось импортировать");
        return;
      }
      const errHint =
        data.errorCount > 0 ? ` · ошибок: ${data.errorCount}` : "";
      if (data.kind === "units" || data.kind === "types") {
        setCsvMessage(
          `Импорт склада (${data.kind}): создано ${data.created}, обновлено ${data.updated}${errHint}`,
        );
      } else {
        setCsvMessage(
          `Импорт: создано ${data.created}, обновлено ${data.updated}${errHint}`,
        );
      }
      await loadCats();
      await loadItems();
      await loadKits();
    } catch {
      setCsvMessage("Не удалось импортировать");
    } finally {
      setCsvBusy(false);
    }
  }

  async function syncAllUnitsToStock() {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      const res = await fetch("/api/equipment", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syncAll: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCsvMessage(data.error || "Не удалось догнать единицы");
        return;
      }
      setCsvMessage(
        `Догнать до склада: позиций ${data.items}, новых ID ${data.codesAssigned}, новых единиц ${data.unitsCreated}`,
      );
      if (selectedItemId) void ensureItemUnits(selectedItemId, true);
      void loadItems();
      void loadCats();
    } catch {
      setCsvMessage("Не удалось догнать единицы");
    } finally {
      setCsvBusy(false);
    }
  }

  async function exportWarehouseCsv() {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      for (const [url, name] of [
        ["/api/equipment/export", "warehouse.csv"],
        ["/api/equipment/export?kind=units", "warehouse-units.csv"],
      ] as const) {
        const res = await fetch(url, { credentials: "same-origin" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Не удалось экспортировать склад");
        }
        const blob = await res.blob();
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download =
          res.headers
            .get("Content-Disposition")
            ?.match(/filename="([^"]+)"/)?.[1] || name;
        a.click();
        URL.revokeObjectURL(href);
      }
      setCsvMessage("Скачаны типы и единицы склада");
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Не удалось экспортировать");
    } finally {
      setCsvBusy(false);
    }
  }

  return {
    csvImportRef,
    csvBusy,
    csvMessage,
    setCsvMessage,
    exportCsv,
    importCsv,
    syncAllUnitsToStock,
    exportWarehouseCsv,
  };
}
