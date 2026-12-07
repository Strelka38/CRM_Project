import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Воркер pdf.js для предпросмотра. Отдаём файл из зависимости, без копии в репозитории. */
export async function GET() {
  const body = await readFile(
    join(process.cwd(), "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"),
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
