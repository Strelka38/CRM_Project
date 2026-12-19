"use client";

import { useRef, useState } from "react";
import { downloadCsvExport, uploadCsvImport } from "@/components/DirectoryToolbar";
import { calcCsvUrl } from "./api";
import type { CalcCsvKind } from "./types";

type ImportKind = Exclude<CalcCsvKind, "stats">;

/** CSV строк сметы, сотрудников и сводки. Перед импортом и экспортом — сброс черновика. */
export function useCalcCsv(
  quoteId: string,
  reload: () => Promise<unknown>,
  flush?: () => Promise<boolean>,
) {
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvMessage, setCsvMessage] = useState("");
  const csvFileRef = useRef<HTMLInputElement>(null);
  const csvKindRef = useRef<ImportKind>("lines");

  async function exportCsv(kind: CalcCsvKind) {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      if (flush && !(await flush())) {
        setCsvMessage("Сначала сохраните правки");
        return;
      }
      const msg = await downloadCsvExport(calcCsvUrl(quoteId, kind));
      setCsvMessage(msg);
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Ошибка CSV");
    } finally {
      setCsvBusy(false);
    }
  }

  function pickCsv(kind: ImportKind) {
    csvKindRef.current = kind;
    csvFileRef.current?.click();
  }

  async function onCsvFile(file: File) {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      if (flush && !(await flush())) {
        setCsvMessage("Сначала сохраните правки");
        return;
      }
      const msg = await uploadCsvImport(
        calcCsvUrl(quoteId, csvKindRef.current),
        file,
      );
      setCsvMessage(msg);
      await reload();
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Ошибка импорта");
    } finally {
      setCsvBusy(false);
    }
  }

  return { csvBusy, csvMessage, csvFileRef, exportCsv, pickCsv, onCsvFile };
}
