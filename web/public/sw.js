// Service worker for the staff and owner apps: shows push notifications and opens the right screen when tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Restaurant", body: event.data ? event.data.text() : "" };
  }
  const audience = (data.url || "").includes("/owner") ? "owner" : "staff";
  event.waitUntil(
    self.registration.showNotification(data.title || "Restaurant", {
      body: data.body || "",
      tag: data.tag,
      renotify: Boolean(data.tag),
      icon: `/app-icon/${audience}-192`,
      badge: `/app-icon/${audience}-192`,
      data: { url: data.url || "/staff/kitchen" },
      vibrate: [200, 100, 200],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const same = wins.find((w) => w.url.startsWith(url));
      if (same) return same.focus();
      return self.clients.openWindow(url);
    }),
  );
});
