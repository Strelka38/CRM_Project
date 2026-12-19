"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useReturnTo } from "@/lib/use-return-to";
import { ICON_SIZE, IconX } from "@/components/ui/icons";
import type {
  SpecExportLine,
  SpecExportMeta,
  SpecExportStaff,
} from "@/lib/export/spec";
import {
  staffCoverageLines,
  type ZoneWorkingDays,
} from "@/lib/quote-assignment-days";
import { parseSpecPrint } from "@/lib/spec-print";
import { PdfFitPages } from "@/components/PdfFitPages";

type AssignmentRow = {
  id: string;
  specialtyId?: string;
  specialtyName?: string;
  specialty?: { id?: string; name?: string } | null;
  kind?: string | null;
  dayIndex?: number | null;
  userId?: string | null;
  isFreelancer?: boolean | null;
  freelancerName?: string | null;
  zoneId?: string | null;
  vacant?: boolean;
  user?: {
    name?: string;
    firstName?: string;
    lastName?: string;
  } | null;
};

function staffForPdf(
  assignments: AssignmentRow[],
  durationDays: number,
  date: string,
  zones: ZoneWorkingDays[],
): SpecExportStaff[] {
  return staffCoverageLines(
    assignments.map((row) => ({
      ...row,
      specialty: row.specialty || {
        id: row.specialtyId,
        name: row.specialtyName,
      },
    })),
    durationDays,
    date,
    zones,
  ).map((line) => ({
    name: line.text,
    specialtyName: line.vacant
      ? ""
      : line.role === "должность" && line.text.includes("монтаж")
        ? "монтаж"
        : line.role,
  }));
}

export function SpecPdfPreview({
  quoteId,
  mode = "page",
  standalone = false,
  onClose,
}: {
  quoteId: string;
  mode?: "page" | "modal";
  /** Отдельная страница спеки: «назад» в раздел, откуда её открыли. */
  standalone?: boolean;
  onClose?: () => void;
}) {
  const titleId = useId();
  const router = useRouter();
  const { go: goBack, label: backLabel } = useReturnTo({
    href: "/quotes",
    label: "Мероприятия",
  });
  const [url, setUrl] = useState<string | null>(null);
  const [filename, setFilename] = useState("spec.pdf");
  const [heading, setHeading] = useState("Спецификация на погрузку");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    async function run() {
      setLoading(true);
      setError("");
      setUrl(null);
      try {
        const res = await fetch(`/api/quotes/${quoteId}/spec`);
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          proposalNumber?: string;
          eventName?: string;
          date?: string;
          place?: string;
          client?: string;
          durationDays?: number;
          lines?: SpecExportLine[];
          assignments?: AssignmentRow[];
          zones?: ZoneWorkingDays[];
        };
        if (!res.ok) {
          throw new Error(
            typeof data.error === "string"
              ? data.error
              : "Не удалось открыть спецификацию",
          );
        }
        const settingsRes = await fetch("/api/settings");
        const settings = settingsRes.ok
          ? ((await settingsRes.json()) as { specPrint?: unknown })
          : null;
        const meta: SpecExportMeta = {
          proposalNumber: String(data.proposalNumber ?? ""),
          eventName: String(data.eventName ?? ""),
          date: String(data.date ?? ""),
          place: String(data.place ?? ""),
          client: String(data.client ?? ""),
        };
        const lines = (Array.isArray(data.lines) ? data.lines : []).filter(
          (line) => !line.hidden && line.zoneActive !== false,
        );
        const zones = Array.isArray(data.zones)
          ? data.zones.map((zone) => ({
              id: zone.id,
              workingDayIndexes: zone.workingDayIndexes,
            }))
          : [];
        const staff = staffForPdf(
          Array.isArray(data.assignments) ? data.assignments : [],
          Number(data.durationDays) || 1,
          meta.date,
          zones,
        );
        const { exportSpecPdf } = await import("@/lib/export/spec");
        const file = await exportSpecPdf(
          meta,
          lines,
          staff,
          parseSpecPrint(settings?.specPrint),
          { download: false },
        );
        if (cancelled) return;
        objectUrl = URL.createObjectURL(file.blob);
        setUrl(objectUrl);
        setFilename(file.filename);
        setHeading(
          meta.eventName
            ? `Спецификация · ${meta.eventName}`
            : "Спецификация на погрузку",
        );
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "Не удалось собрать PDF",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void run();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [quoteId]);

  const leave = useCallback(() => {
    if (onClose) {
      onClose();
      return;
    }
    if (standalone) {
      goBack();
      return;
    }
    router.back();
  }, [onClose, standalone, goBack, router]);

  useEffect(() => {
    if (mode !== "modal") return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") leave();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, leave]);

  const frame = (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-[var(--panel)]">
      <div className="flex w-full min-w-0 items-center gap-2 border-b border-[var(--line)] px-3 py-1.5 sm:px-4">
        <button
          type="button"
          aria-label={standalone && !onClose ? backLabel : "Закрыть"}
          className="inline-flex h-11 shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-2.5 text-sm text-[var(--ink)]"
          onClick={leave}
        >
          {standalone && !onClose ? (
            `← ${backLabel}`
          ) : (
            <>
              <IconX size={ICON_SIZE.md} />
              Закрыть
            </>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p id={titleId} className="truncate text-sm font-medium text-[var(--ink)]">
            {heading}
          </p>
          <p className="truncate text-xs text-[var(--muted)]">Предпросмотр PDF</p>
        </div>
        {url ? (
          <a
            href={url}
            download={filename}
            className="inline-flex h-11 shrink-0 items-center px-1 text-sm text-[var(--accent)]"
          >
            Скачать
          </a>
        ) : null}
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden sm:p-4">
        {loading ? (
          <p className="p-3 text-sm text-[var(--muted)]">Собираем спецификацию…</p>
        ) : null}
        {error ? <p className="p-3 text-sm text-[var(--danger)]">{error}</p> : null}
        {url ? <PdfFitPages url={url} /> : null}
      </div>
    </div>
  );

  if (mode === "modal") {
    if (typeof document === "undefined") return null;
    return createPortal(
      <div
        className="fixed inset-0 z-[130] flex items-stretch justify-center bg-black/50 sm:items-center sm:p-4"
        onClick={leave}
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="flex h-[100dvh] max-h-[100dvh] w-full min-w-0 max-w-full flex-col overflow-hidden bg-[var(--panel)] pt-[env(safe-area-inset-top)] sm:h-[min(90dvh,52rem)] sm:max-w-4xl sm:rounded-xl sm:border sm:border-[var(--line)] sm:pt-0"
          onClick={(e) => e.stopPropagation()}
        >
          {frame}
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-var(--app-bottombar-height)-env(safe-area-inset-bottom))] min-h-0 w-full min-w-0 max-w-5xl flex-col overflow-hidden md:h-[calc(100dvh-6rem)] md:px-6 md:py-4">
      {frame}
    </div>
  );
}
