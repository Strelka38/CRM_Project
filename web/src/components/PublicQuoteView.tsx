"use client";

import { useEffect, useState } from "react";
import { QuotePdfSheet } from "@/components/QuotePdfSheet";
import type { ExportFilters, ExportMeta } from "@/lib/export/quote-zones";
import type { QuoteBlockInput, ZoneInput } from "@/lib/quote-calc";

const POLL_MS = 5000;

type PublicQuotePayload = {
  meta: ExportMeta;
  zones: ZoneInput[];
  blocks: QuoteBlockInput[];
  filters: ExportFilters;
};

function isPayload(value: unknown): value is PublicQuotePayload {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    !!row.meta &&
    typeof row.meta === "object" &&
    Array.isArray(row.zones) &&
    Array.isArray(row.blocks) &&
    !!row.filters &&
    typeof row.filters === "object"
  );
}

export function PublicQuoteView({ token }: { token: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [filename, setFilename] = useState("kp.pdf");
  const [title, setTitle] = useState("Коммерческое предложение");
  const [dead, setDead] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = "";
    let objectUrl: string | null = null;
    const held: string[] = [];
    let cancelled = false;
    let building = false;

    function hold(next: string) {
      held.push(next);
      const previous = objectUrl;
      objectUrl = next;
      setUrl(next);
      if (previous) {
        window.setTimeout(() => {
          if (cancelled) return;
          URL.revokeObjectURL(previous);
          const index = held.indexOf(previous);
          if (index >= 0) held.splice(index, 1);
        }, 1500);
      }
    }

    async function load() {
      if (building) return;
      building = true;
      try {
        const res = await fetch(`/api/kp/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.status === 404) {
          current = "";
          setDead(true);
          setFailed(false);
          setUrl(null);
          return;
        }
        if (!res.ok) {
          if (!current) setFailed(true);
          return;
        }
        const text = await res.text();
        if (cancelled || text === current) return;
        let data: unknown;
        try {
          data = JSON.parse(text);
        } catch {
          if (!current) setFailed(true);
          return;
        }
        if (!isPayload(data)) {
          if (!current) setFailed(true);
          return;
        }
        const { exportQuoteZonesPdf } = await import("@/lib/export/quote-zones");
        const file = await exportQuoteZonesPdf(
          data.meta,
          data.zones,
          data.blocks,
          data.filters,
          { download: false },
        );
        if (cancelled) return;
        current = text;
        setTitle(data.meta.eventName?.trim() || "Коммерческое предложение");
        setFilename(file.filename);
        setDead(false);
        setFailed(false);
        hold(URL.createObjectURL(file.blob));
      } catch {
        if (!cancelled && !current) setFailed(true);
      } finally {
        building = false;
      }
    }

    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    function onVisible() {
      if (document.visibilityState === "visible") void load();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      for (const item of held) {
        if (item !== objectUrl) URL.revokeObjectURL(item);
      }
    };
  }, [token]);

  if (dead) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-6 text-center text-[var(--ink)]">
        <div className="max-w-sm">
          <p className="text-lg font-medium">Ссылка больше не действует</p>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Мероприятие завершено или ссылку отозвали.
          </p>
        </div>
      </div>
    );
  }

  if (!url) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-6 text-center text-sm text-[var(--muted)]">
        {failed ? "Не удалось открыть предложение" : "Загрузка предложения…"}
      </div>
    );
  }

  return (
    <QuotePdfSheet
      variant="page"
      url={url}
      filename={filename}
      title={title}
    />
  );
}
