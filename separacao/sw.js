// Deixa a página abrir de novo sem internet. A rede vem primeiro: página publicada de novo chega na hora.
const CACHE = "orbiway-separacao-v26";

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "index.html"]).then(() => c.add("logo.webp").catch(() => {}))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

// O service worker não enxerga o localStorage: o link do endereçamento vem do cofre da página.
function noCofre(modo, fazer) {
  return new Promise((pronto) => {
    const pedido = indexedDB.open("orbiway", 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore("guardado");
    pedido.onerror = () => pronto(null);
    pedido.onsuccess = () => {
      try {
        const operacao = fazer(pedido.result.transaction("guardado", modo).objectStore("guardado"));
        operacao.onsuccess = () => pronto(operacao.result);
        operacao.onerror = () => pronto(null);
      } catch (e) { pronto(null); }
    };
  });
}

self.addEventListener("push", (evento) => {
  let aviso = null;
  try { aviso = evento.data.json(); } catch (e) { /* corpo ilegível */ }
  // O Chrome exige mostrar alguma coisa a cada push.
  if (!aviso || !aviso.titulo) aviso = { titulo: "Orbiway", texto: "Abra a aba Abastecer", comSom: true };
  const comSom = Boolean(aviso.comSom), tag = aviso.tag || "abastecer";
  const opcoes = { body: aviso.texto, tag, renotify: comSom, silent: !comSom, icon: "logo.webp", data: { tag } };
  if (comSom) opcoes.vibrate = [200, 100, 200];  // vibrate junto com silent dá erro
  evento.waitUntil(self.registration.showNotification(aviso.titulo, opcoes));
});

async function abrirNoAbastecer() {
  const guardado = await noCofre("readonly", (tabela) => tabela.get("orbiway:avisos-link"));
  const link = guardado ? JSON.parse(guardado.texto) : "./";
  await noCofre("readwrite", (tabela) => tabela.put({ texto: JSON.stringify(Date.now()), vez: 0 }, "orbiway:abrir"));
  const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  // Separação e endereçamento são a mesma página: quem diferencia é o que vem depois do #.
  const aberta = link.includes("#") && janelas.find((janela) => janela.url.split("#")[1] === link.split("#")[1]);
  if (!aberta) return self.clients.openWindow(link);
  aberta.postMessage({ abrir: "abastecer" });
  return aberta.focus();
}

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  evento.waitUntil(abrirNoAbastecer());
});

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
