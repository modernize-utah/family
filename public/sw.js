// Push notifications only. This worker does not cache or intercept requests.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function safeUrl(path) {
  const fallback = new URL("/home", self.location.origin).href;
  if (typeof path !== "string" || !path.startsWith("/")) {
    return fallback;
  }
  try {
    const url = new URL(path, self.location.origin);
    return url.origin === self.location.origin ? url.href : fallback;
  } catch {
    return fallback;
  }
}

function openWindows() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}

// Safari revokes permission when a push shows nothing.
const requiresNotification = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrome|Chromium|Firefox/.test(self.navigator.userAgent);

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    (async () => {
      const url = safeUrl(data.url);
      if (data.skipWhenOpen && !requiresNotification) {
        const target = new URL(url).pathname;
        const windows = await openWindows();
        if (windows.some((client) => client.focused && new URL(client.url).pathname === target)) {
          return;
        }
      }
      await self.registration.showNotification(data.title || "Family", {
        body: data.body || "",
        icon: "/icons/icon-192.png",
        ...(data.tag ? { tag: data.tag, renotify: true } : {}),
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const stored = event.notification.data && event.notification.data.url;
  let url = safeUrl("/home");
  try {
    const parsed = new URL(stored);
    if (parsed.origin === self.location.origin) {
      url = safeUrl(parsed.pathname + parsed.search);
    }
  } catch {
    // Keep the fallback.
  }
  event.waitUntil(
    (async () => {
      const windows = await openWindows();
      const client = windows.find((item) => item.url === url) || windows[0];
      if (client) {
        try {
          const focused = await client.focus();
          if (focused.url !== url) {
            const navigated = await focused.navigate(url);
            if (!navigated) {
              await self.clients.openWindow(url);
            }
          }
          return;
        } catch {
          // Fall through and open a new window.
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
