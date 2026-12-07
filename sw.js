// Deixa o sistema ser instalado como app. Não guarda nada: sempre busca a versão mais nova na internet
// (os dados vêm do Firebase, que já funciona sem este arquivo).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// Sem "fetch": um tratador vazio só atrasava cada tela (o navegador acordava o service worker à toa).

// v2 (05/12): notificação também no formato do iPhone.
// Aviso no celular (ex.: nota de empresa sem foto às 14h e às 18h), enviado pelo servidor.
self.addEventListener("push", (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch { p = { body: e.data?.text() }; }
  const d = { ...(p.notification || {}), ...(p.data || {}), ...(p.title ? p : {}) };
  e.waitUntil(self.registration.showNotification(d.title || "Madalena's", {
    body: d.body || "", icon: "icone-192.png", badge: "icone-192.png", tag: d.tag || "madalenas", renotify: true, data: { url: d.url || "notas.html" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const alvo = new URL(e.notification.data?.url || "notas.html", self.registration.scope).href;
  e.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abertas) if (c.url.startsWith(self.registration.scope)) { await c.focus(); return c.navigate(alvo).catch(() => {}); }
    return self.clients.openWindow(alvo);
  })());
});
