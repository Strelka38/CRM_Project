/* CRM web push. No fetch interception — the app stays online-only. */
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "CRM", body: event.data ? event.data.text() : "" };
  }
  const title = typeof payload.title === "string" && payload.title ? payload.title : "CRM";
  const body = typeof payload.body === "string" ? payload.body : "";
  const url = typeof payload.url === "string" && payload.url.startsWith("/") ? payload.url : "/notifications";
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
  const raw = event.notification.data && event.notification.data.url;
  const path = typeof raw === "string" && raw.startsWith("/") ? raw : "/notifications";
  const url = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      const ours = list.filter((client) => client.url.startsWith(self.location.origin));
      for (const client of ours) {
        if (typeof client.navigate !== "function") continue;
        try {
          const next = await client.navigate(url);
          return (next || client).focus();
        } catch {
          // Старые браузеры обещают navigate, но не переходят.
        }
      }
      if (ours[0]) {
        ours[0].postMessage({ type: "crm:navigate", url: path });
        return ours[0].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    }),
  );
});
