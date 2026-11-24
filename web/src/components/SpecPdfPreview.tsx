"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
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
  onClose,
}: {
  quoteId: string;
  mode?: "page" | "modal";
  onClose?: () => void;
}) {
  const titleId = useId();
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
          (line) => !line.hidden,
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

  useEffect(() => {
    if (mode !== "modal") return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, onClose]);

  const frame = (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--panel)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-2">
        <div className="min-w-0">
          <p id={titleId} className="truncate text-sm font-medium text-[var(--ink)]">
            {heading}
          </p>
          <p className="text-xs text-[var(--muted)]">Предпросмотр PDF</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {url ? (
            <a href={url} download={filename} className="text-sm text-[var(--accent)]">
              Скачать
            </a>
          ) : null}
          {onClose ? (
            <button
              type="button"
              className="text-sm text-[var(--muted)] hover:text-[var(--ink)]"
              onClick={onClose}
            >
              Закрыть
            </button>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-4">
        {loading ? (
          <p className="text-sm text-[var(--muted)]">Собираем спецификацию…</p>
        ) : null}
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        {url ? (
          <iframe
            title={heading}
            src={url}
            className="h-full min-h-[50vh] w-full rounded border border-[var(--line)] bg-[var(--bg)]"
          />
        ) : null}
      </div>
    </div>
  );

  if (mode === "modal") {
    if (typeof document === "undefined") return null;
    return createPortal(
      <div
        className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4"
        onClick={onClose}
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="flex h-[min(90vh,52rem)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel)]"
          onClick={(e) => e.stopPropagation()}
        >
          {frame}
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-6rem)] min-h-[32rem] w-full max-w-5xl flex-col px-4 py-6 md:px-6">{frame}</div>
  );
}
