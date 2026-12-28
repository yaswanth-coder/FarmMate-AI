const version = "farmmate-20261228-4";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      const response = await fetch("/", { cache: "no-store" });
      if (!response.ok) return;
      const html = await response.clone().text();
      await cache.put("/", response);
      const files = Array.from(
        new Set(
          Array.from(
            html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),
            (m) => m[1],
          ),
        ),
      );
      await cache.addAll([
        ...files,
        "/seed.svg",
        "/seed-192.png",
        "/seed-512.png",
        "/fields.webp",
        "/manifest.webmanifest",
      ]);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("farmmate-") && k !== version) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const req = e.request,
    u = new URL(req.url);
  if (
    u.origin !== location.origin ||
    req.method !== "GET" ||
    u.pathname.startsWith("/api")
  )
    return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/")));
    return;
  }
  if (
    u.pathname.startsWith("/_next/static/") ||
    [
      "/seed-192.png",
      "/seed-512.png",
      "/seed.svg",
      "/fields.webp",
      "/manifest.webmanifest",
    ].includes(u.pathname)
  ) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(version),
          hit = await cache.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok) await cache.put(req, r.clone());
        return r;
      })(),
    );
  }
});
