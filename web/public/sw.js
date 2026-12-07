/* CRM web push. No fetch interception — the app stays online-only. */
const PENDING_CACHE = "crm-push-pending";
const PENDING_URL = "/crm-push-target";
const PENDING_TTL_MS = 60_000;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function notificationTarget(notification) {
  const raw = notification && notification.data && notification.data.url;
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")
    ? raw
    : "/notifications";
}

function samePlace(clientUrl, path) {
  try {
    const current = new URL(clientUrl);
    const target = new URL(path, self.location.origin);
    return (
      current.origin === target.origin &&
      current.pathname === target.pathname &&
      current.search === target.search
    );
  } catch {
    return false;
  }
}

async function rememberTarget(path) {
  const record = { path, at: Date.now() };
  try {
    const cache = await caches.open(PENDING_CACHE);
    await cache.put(
      PENDING_URL,
      new Response(JSON.stringify(record), {
        headers: { "content-type": "application/json" },
      }),
    );
  } catch {
    // Кэш недоступен — переход остаётся на navigate / postMessage.
  }
  return record;
}

async function readFreshTarget() {
  try {
    const cache = await caches.open(PENDING_CACHE);
    const hit = await cache.match(PENDING_URL);
    if (!hit) return "";
    const data = JSON.parse(await hit.text());
    const path = data && typeof data.path === "string" ? data.path : "";
    const at = data && typeof data.at === "number" ? data.at : 0;
    if (!path.startsWith("/") || path.startsWith("//") || Date.now() - at > PENDING_TTL_MS) {
      await cache.delete(PENDING_URL);
      return "";
    }
    return path;
  } catch {
    return "";
  }
}

async function clearTarget() {
  try {
    const cache = await caches.open(PENDING_CACHE);
    await cache.delete(PENDING_URL);
  } catch {
    // Нечего чистить.
  }
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "CRM", body: event.data ? event.data.text() : "" };
  }
  const title = typeof payload.title === "string" && payload.title ? payload.title : "CRM";
  const body = typeof payload.body === "string" ? payload.body : "";
  const url = notificationTarget({ data: { url: payload.url } });
  const tag = typeof payload.tag === "string" ? payload.tag : undefined;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/brand/bsg-logo.png",
      badge: "/brand/bsg-logo.png",
      tag,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = notificationTarget(event.notification);
  const url = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      await rememberTarget(path);
      const list = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const ours = list.filter((client) => client.url.startsWith(self.location.origin));
      const client = ours[0];
      if (!client) {
        if (self.clients.openWindow) return self.clients.openWindow(url);
        return;
      }
      let landed = false;
      if (typeof client.navigate === "function") {
        try {
          const next = await client.navigate(url);
          const focused = next || client;
          await focused.focus();
          landed = samePlace(focused.url, path);
        } catch {
          // Старые браузеры обещают navigate, но не переходят.
        }
      }
      if (landed) {
        await clearTarget();
        return;
      }
      // Установленное приложение часто только показывает стартовый /calendar.
      client.postMessage({ type: "crm:navigate", url: path });
      return client.focus();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "crm:ready" || !event.source) return;
  const source = event.source;
  event.waitUntil(
    (async () => {
      const path = await readFreshTarget();
      if (!path) return;
      if (samePlace(source.url, path)) {
        await clearTarget();
        return;
      }
      source.postMessage({ type: "crm:navigate", url: path });
    })(),
  );
});
