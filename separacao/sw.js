// Deixa a página abrir de novo sem internet. A rede vem primeiro: página publicada de novo chega na hora.
const CACHE = "orbiway-separacao-v10";

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "index.html"]).then(() => c.add("logo.webp").catch(() => {}))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  const endereco = new URL(pedido.url);
  // O leitor de código de barras vem de fora com versão fixa: o guardado serve, com ou sem internet.
  if (pedido.method === "GET" && endereco.hostname.endsWith("jsdelivr.net")) {
    evento.respondWith(caches.match(pedido).then((g) => g || fetch(pedido).then((resposta) => {
      if (resposta.ok) {
        const copia = resposta.clone();
        caches.open(CACHE).then((c) => c.put(pedido, copia));
      }
      return resposta;
    })));
    return;
  }
  if (pedido.method !== "GET" || endereco.origin !== location.origin) return;
  const guardada = () => caches.match(pedido, { ignoreSearch: true }).then((g) => g || caches.match("index.html"));
  const rede = fetch(pedido).then((resposta) => {
    if (resposta.ok) {
      const copia = resposta.clone();
      caches.open(CACHE).then((c) => c.put(pedido, copia));
    }
    return resposta;
  });
  // Sinal fraco no depósito: sem resposta em 3 s vale a página guardada.
  const demora = new Promise((pronto) => setTimeout(pronto, 3000)).then(guardada).then((g) => g || rede);
  evento.respondWith(Promise.race([rede, demora]).catch(guardada));
});
