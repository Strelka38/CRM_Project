/** Скрипт Cloudflare Worker: прокси Bot API, чтобы сервер в РФ достучался до Telegram. */
export const TELEGRAM_WORKER_SCRIPT = `/**
 * Прокси Telegram Bot API.
 * CRM вызывает https://<этот-воркер>/bot<TOKEN>/<method>
 * Воркер пересылает запрос на https://api.telegram.org
 */
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "") {
      return new Response("telegram proxy ok");
    }
    if (!url.pathname.startsWith("/bot")) {
      return new Response("not found", { status: 404 });
    }
    const headers = new Headers(request.headers);
    headers.delete("host");
    const method = request.method.toUpperCase();
    const body =
      method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
    return fetch("https://api.telegram.org" + url.pathname + url.search, {
      method,
      headers,
      body,
    });
  },
};
`;
