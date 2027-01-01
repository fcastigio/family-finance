// Service worker: o app abre offline. Rede primeiro (para sempre pegar a versão
// nova publicada no GitHub Pages) e cache como reserva. A API do GitHub nunca é
// cacheada — os dados financeiros ficam só no localStorage do aparelho.
const CACHE = 'financas-v5-24';
const ICONS = 'financas-icons-v1';
const OCR = 'financas-ocr-v1'; // leitor de recibos (~8 MB), baixado só quando usado
const ICON_HOSTS = ['www.google.com', 't0.gstatic.com', 't1.gstatic.com', 't2.gstatic.com', 't3.gstatic.com', 'icons.duckduckgo.com'];
const SHELL = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/store.js', './js/github.js', './js/csv.js', './js/util.js',
  './js/fx.js', './js/i18n.js', './js/i18n-en.js', './js/institutions.js', './js/invimport.js', './js/receipt.js', './js/tax.js', './js/forecast.js', './js/importxfer.js', './js/dupes.js', './js/places.js', './js/spendmap.js', './geo/world.json',
  './icons/icon-192.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== ICONS && k !== OCR).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Ícones dos bancos: cache primeiro (funcionam offline depois da primeira vez).
  if (ICON_HOSTS.includes(url.hostname) && /favicons|\/ip3\//.test(url.pathname)) {
    e.respondWith(caches.open(ICONS).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok || res.type === 'opaque') c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // Leitor de recibos: arquivos grandes e que não mudam — cache primeiro.
  if (url.pathname.includes('/vendor/tesseract/')) {
    e.respondWith(caches.open(OCR).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  // Rede primeiro. Com sinal fraco (a resposta demora mais de 4 s), abre com a cópia guardada
  // e a resposta da rede, quando chegar, atualiza o cache para a próxima vez.
  const net = fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  });
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  const slow = new Promise((resolve) => setTimeout(resolve, 4000)).then(cached);
  e.waitUntil(net.catch(() => {}));
  e.respondWith(
    Promise.race([net, slow.then((r) => r || net)])
      .catch(() => cached().then((r) => r || caches.match('./index.html'))),
  );
});
