"use client";

import { useEffect, useRef, useState } from "react";
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from "pdfjs-dist";

let workerReady = false;

function ensurePdfWorker() {
  if (workerReady) return;
  GlobalWorkerOptions.workerSrc = "/api/pdf-worker";
  workerReady = true;
}

/** Страницы PDF по ширине контейнера, без панели встроенного просмотрщика. */
export function PdfFitPages({ url }: { url: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const frame = frameRef.current;
    const pages = pagesRef.current;
    if (!frame || !pages) return;
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    let width = 0;
    let job = 0;

    async function paint() {
      const nextWidth = Math.floor(frame!.clientWidth);
      if (nextWidth < 40 || nextWidth === width) return;
      width = nextWidth;
      const token = ++job;
      try {
        ensurePdfWorker();
        if (!doc) {
          const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
          if (cancelled || token !== job) return;
          doc = await getDocument({ data, verbosity: 0 }).promise;
        }
        if (cancelled || token !== job || !doc) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const frag = document.createDocumentFragment();
        for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
          const page = await doc.getPage(pageNumber);
          if (cancelled || token !== job) return;
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({
            scale: (nextWidth / base.width) * dpr,
          });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.display = "block";
          canvas.style.width = `${nextWidth}px`;
          canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
          canvas.style.maxWidth = "100%";
          canvas.style.background = "#fff";
          const context = canvas.getContext("2d");
          if (!context) continue;
          frag.appendChild(canvas);
          await page.render({
            canvasContext: context,
            viewport,
            background: "#ffffff",
          }).promise;
        }
        if (cancelled || token !== job) return;
        pages!.replaceChildren(frag);
      } catch {
        if (!cancelled && token === job) setError("Не удалось показать PDF");
      }
    }

    void paint();
    const observer = new ResizeObserver(() => {
      void paint();
    });
    observer.observe(frame);
    return () => {
      cancelled = true;
      observer.disconnect();
      void doc?.destroy();
    };
  }, [url]);

  return (
    <div
      ref={frameRef}
      className="h-full min-h-0 w-full min-w-0 overflow-auto bg-white"
    >
      {error ? <p className="p-3 text-sm text-[var(--danger)]">{error}</p> : null}
      <div ref={pagesRef} className="w-full" />
    </div>
  );
}
