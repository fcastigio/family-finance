// Cidade do lançamento (`place`) e gastos por lugar.
//
// tx.place: { city, region, country, lat, lon, src } — country em ISO de 2 letras; region é a sigla do estado (EUA, Brasil,
// Canadá, Austrália). Compra pela internet leva online: true e a cidade de referência (a de entrega, ou onde a família estava);
// sem cidade de referência fica { online: true, src }.
// src: 'user' (informada ou confirmada à mão), 'doc' (lida do extrato ou recibo), 'guess' (sugerida, não estava escrita).
// Na sugestão: weak: true quando o indício é fraco, e why, uma frase com o motivo. As duas somem quando alguém confirma.
// Lançamento sem `place`: lugar não informado. As coordenadas ficam no próprio lançamento, então o mapa não depende da lista de cidades.

const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const normPlace = (s) => strip(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Nomes em português (e apelidos) → nome na lista de cidades.
const ALIAS = {
  'nova york': 'new york', 'nova iorque': 'new york', nyc: 'new york', rio: 'rio de janeiro', sampa: 'sao paulo', floripa: 'florianopolis', bh: 'belo horizonte',
  'sao francisco': 'san francisco', filadelfia: 'philadelphia', 'nova orleans': 'new orleans', londres: 'london', lisboa: 'lisbon',
  milao: 'milan', roma: 'rome', florenca: 'florence', veneza: 'venice', napoles: 'naples', turim: 'turin', genebra: 'geneve', geneva: 'geneve', zurique: 'zurich', lucerna: 'luzern',
  berna: 'bern', basileia: 'basel', viena: 'vienna', munique: 'munich', berlim: 'berlin', colonia: 'koln', hamburgo: 'hamburg', bruxelas: 'brussels', copenhague: 'copenhagen',
  estocolmo: 'stockholm', atenas: 'athens', praga: 'prague', varsovia: 'warsaw', moscou: 'moscow', toquio: 'tokyo', pequim: 'beijing', xangai: 'shanghai', seul: 'seoul',
  'cidade do mexico': 'mexico city', 'cidade do cabo': 'cape town', barcelona: 'barcelona', sevilha: 'sevilla', 'buenos aires': 'buenos aires', montevideu: 'montevideo', edimburgo: 'edinburgh',
  'cidade do panama': 'panama', jerusalem: 'jerusalem', marselha: 'marseille', haia: 'the hague', antuerpia: 'antwerpen', singapura: 'singapore',
};

export const US_STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
export const BR_STATES = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));

// ---------------------------------------------------------------- lista de cidades (um arquivo por país, baixado só quando usado)
const readFile = async (path) => {
  const r = await fetch(new URL(path, typeof document !== 'undefined' ? document.baseURI : 'http://localhost/'));
  if (!r.ok) throw new Error(`geo ${r.status}`);
  return r.text();
};
let reader = readFile;
export const setGeoReader = (fn) => { reader = fn; cache.clear(); };
const cache = new Map();
function lines(path, parse) {
  if (!cache.has(path)) {
    cache.set(path, reader(path).then((s) => s.split('\n').filter(Boolean).map((l) => { const c = parse(l.split('|')); c.key = normPlace(c.city); return c; }))
      .catch((e) => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}
export const citiesOf = (cc) => lines(`geo/cities/${cc}.txt`, ([city, region, lat, lon]) => ({ city, region, country: cc, lat: +lat, lon: +lon }));
export const topCities = () => lines('geo/cities/top.txt', ([city, country, region, lat, lon]) => ({ city, region, country, lat: +lat, lon: +lon }));

const same = (a, b) => normPlace(a.city) === normPlace(b.city) && a.country === b.country && (a.region || '') === (b.region || '');
export const pickPlace = (c, src) => ({ city: c.city, region: c.region || '', country: c.country || '', lat: c.lat ?? null, lon: c.lon ?? null, src });

/** "Boulder, CO" → { name, region }. */
function splitQuery(q) {
  const m = String(q).match(/^(.*?)[,/-]\s*([A-Za-z]{2})$/);
  return m && m[1].trim() ? { name: m[1], region: m[2].toUpperCase() } : { name: String(q), region: '' };
}

/** Busca por nome: as já usadas pela família primeiro, depois o país escolhido, depois as grandes do mundo. */
export function searchCities(q, { used = [], cities = [], top = [], limit = 6 } = {}) {
  const { name, region } = splitQuery(q);
  const raw = normPlace(name);
  if (raw.length < 2) return [];
  const n = ALIAS[raw] || raw;
  const out = [];
  const add = (c) => { if (out.length < limit && (!region || (c.region || '') === region) && !out.some((x) => same(x, c))) out.push(c); };
  const key = (c) => c.key || normPlace(c.city);
  const order = ALIAS[raw] ? [used, top, cities] : [used, cities, top]; // "Londres" é a da Inglaterra, não a London do país escolhido
  for (const list of order) for (const c of list) if (key(c) === n) add(c);
  for (const list of [used, cities, top]) for (const c of list) { if (out.length >= limit) break; if (key(c).startsWith(n)) add(c); }
  return out;
}

/** Texto digitado sem tocar numa sugestão: a cidade de mesmo nome no país escolhido; se não existir na lista, guarda como foi escrita. */
export function resolveTyped(text, country, { used = [], cities = [] } = {}) {
  const txt = String(text || '').trim();
  if (!txt) return null;
  const hit = searchCities(txt, { used: used.filter((c) => c.country === country), cities, limit: 1 })[0];
  const { name, region } = splitQuery(txt);
  const n = normPlace(name);
  if (hit && normPlace(hit.city) === (ALIAS[n] || n)) return pickPlace(hit, 'user');
  return { city: (region ? name : txt).trim(), region, country, lat: null, lon: null, src: 'user' };
}

// ---------------------------------------------------------------- texto
export const isOnline = (p) => !!p?.online;
export const hasCity = (p) => !!p?.city;
export function placeKey(p) {
  if (!p) return '';
  return p.city ? `${p.country || ''}|${p.region || ''}|${normPlace(p.city)}` : p.country ? `${p.country}||` : '';
}
export const placeLabel = (p) => (!p ? '' : p.city ? [p.city, p.region].filter(Boolean).join(', ') : p.online ? 'Online' : '');
const names = {};
export function countryName(cc, lang = 'pt') {
  if (!cc) return '';
  try { return (names[lang] ||= new Intl.DisplayNames([lang === 'en' ? 'en' : 'pt-BR'], { type: 'region' })).of(cc) || cc; } catch { return cc; }
}
export const countryFlag = (cc) => (/^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');

/** Lugares já usados, do mais recente para o mais antigo, sem repetir (só os que têm cidade). */
export function usedPlaces(txs) {
  const by = new Map();
  for (const tx of txs) {
    if (!hasCity(tx.place)) continue;
    const k = placeKey(tx.place);
    const at = tx.date || '';
    const e = by.get(k);
    if (!e) by.set(k, { ...pickPlace(tx.place, tx.place.src), at, n: 1 });
    else { e.n++; if (at > e.at) e.at = at; if (e.lat == null && tx.place.lat != null) { e.lat = tx.place.lat; e.lon = tx.place.lon; } }
  }
  return [...by.values()].sort((a, b) => b.at.localeCompare(a.at) || b.n - a.n);
}

/** Cidade de referência das compras pela internet: a da compra online mais recente na mesma moeda (nas empatadas, a mais comum). */
export function onlineCity(txs, currency = '') {
  const of = txs.filter((tx) => tx.place?.online && tx.place.city && (!currency || tx.currency === currency));
  const last = of.reduce((a, tx) => ((tx.date || '') > a ? tx.date : a), '');
  const p = usedPlaces(of.filter((tx) => (tx.date || '') === last))[0];
  return p ? { ...pickPlace(p, 'guess'), online: true } : { online: true, src: 'guess' };
}

/** Quem recebeu, sem o código de cada compra nem o estado: "LOJA* 5X4AB SITE.COM/ABWA" e "LOJA* 77KQ2 SITE.COM/ABWA" são a mesma. */
export const payeeKey = (desc) => strip(desc).replace(/\s[A-Z]{2}$/, '').toLowerCase().replace(/\S*\d\S*/g, ' ').replace(/(\S+?)\.\S+/g, '$1').replace(/[^a-z]+/g, ' ').trim()
  .split(' ').slice(0, 4).join(' ') || normPlace(desc);

/** Sugestões de cidade por quem recebeu, da maior soma para a menor. rows: [{ tx, v }] (v na moeda-base). */
export function suggestedGroups(rows) {
  const by = new Map();
  for (const { tx, v } of rows) {
    const p = tx.place;
    if (p?.src !== 'guess' || !(p.city || p.country)) continue;
    const k = [payeeKey(tx.desc), tx.type, placeKey(p), p.online ? 1 : 0, p.weak ? 1 : 0].join('~');
    if (!by.has(k)) by.set(k, { key: k, desc: tx.desc || '', type: tx.type, place: p, weak: !!p.weak, why: p.why || '', v: 0, txs: [] });
    const g = by.get(k);
    g.v += v;
    g.txs.push(tx);
    if (!g.why && p.why) g.why = p.why;
  }
  return [...by.values()].sort((a, b) => b.v - a.v);
}
/** Lugar confirmado por alguém: deixa de ser sugestão. */
export function confirmPlace({ weak, why, ...p }) { return { ...p, src: 'user' }; }

// ---------------------------------------------------------------- leitura do extrato
const DOMAIN = /[a-z0-9]{3,}\.(?:[a-z]{2,}|c\b|m\b)|\bwww\.|[a-z]{4,}\.c[a-z]{0,3}$/i;
// Lojas que só vendem pela internet (a cidade que o extrato mostra é a da sede) e "SP ", o prefixo das lojas Shopify.
const ONLINE_SHOP = /^sp \S|\b(amazon|amzn|doordash|instacart|uber ?eats|grubhub|netflix|spotify|etsy|ebay|shein|e-?comm(erce)?)\b/i;
const TOLL_FREE = /\b(?:1[- ]?)?8(?:00|33|44|55|66|77|88)[- ]?\d{3}[- ]?\d{4}\b/;
// Pagamentos e transferências: não são compra em loja nenhuma.
const NOT_SHOP = /^(fatura|pagamento|payment|zelle|venmo|pix|ted|transfer|iof|sal[aá]rio)\b/i;
const PHONE = /\d{3}[- ]\d{3}[- ]?\d{4}\s*$/;
const ABBR = { spgs: 'springs', spg: 'springs', hts: 'heights', hgts: 'heights', ft: 'fort', st: 'saint', mt: 'mount', bch: 'beach', n: 'north', s: 'south', e: 'east', w: 'west', vlg: 'village' };
const expand = (n) => n.split(' ').map((w) => ABBR[w] || w).join(' ');

const PART = /^(north|south|east|west|new|old|lake|port|fort|mount|saint|san|santa|st|mt|ft)$/i;

function findCity(text, list) {
  const n = normPlace(text);
  if (n.length < 3) return null;
  const hit = list.find((c) => c.key === n) || list.find((c) => expand(c.key) === expand(n));
  if (hit) return hit;
  // O extrato corta a cidade em 13 letras ("SAN LUIS OBIS").
  return String(text).trim().length === 13 ? list.find((c) => c.key.startsWith(n) && c.key.length > n.length) || null : null;
}

/**
 * Lugar escrito na descrição de um extrato de cartão americano: "LOJA 123 BOULDER CO", "RESTAURANTE COM NOME LONGSAN LUIS OBISCA".
 * us: cidades dos EUA; used: lugares já usados (servem quando o extrato não traz o estado).
 * Devolve { place } com src 'doc', ou null quando a descrição não diz o lugar.
 */
export function parseStatementPlace(desc, { us = [], used = [] } = {}) {
  const d = String(desc || '').replace(/^Estorno\s*[—-]\s*/i, '').trim();
  if (!d || NOT_SHOP.test(d)) return null;
  if (DOMAIN.test(d) || TOLL_FREE.test(d) || ONLINE_SHOP.test(d)) return { online: true, src: 'doc' };
  const keyed = used.map((c) => ({ ...c, key: normPlace(c.city) }));
  const m = d.match(/^(.*?)\s*([A-Z]{2})$/);
  if (m && US_STATES.has(m[2])) {
    const [, rest, st] = m;
    // Telefone no lugar da cidade: o estado costuma ser o da sede da empresa, então só o país vale.
    if (PHONE.test(rest)) return { city: '', region: '', country: 'US', lat: null, lon: null, src: 'doc' };
    const list = [...keyed.filter((c) => c.country === 'US' && c.region === st), ...us.filter((c) => c.region === st)];
    const words = rest.split(/\s+/);
    for (let k = Math.min(4, words.length - 1); k >= 1; k--) {
      const hit = findCity(words.slice(-k).join(' '), list);
      if (hit && PART.test(words[words.length - k - 1] || '')) return null; // "WEST SPRINGFIELD" fora da lista não é Springfield
      if (hit) return pickPlace(hit, 'doc');
    }
    if (rest.length > 25) { const hit = findCity(rest.slice(25), list); if (hit) return pickPlace(hit, 'doc'); } // loja com 25 letras, colada na cidade
  }
  // Sem estado: só vale se for uma cidade que a família já usa (e uma só com esse nome).
  const words = d.split(/\s+/);
  for (let k = Math.min(4, words.length - 1); k >= 1; k--) {
    const n = normPlace(words.slice(-k).join(' '));
    const hits = keyed.filter((c) => c.key === n && c.country === 'US');
    if (n.length >= 4 && hits.length === 1) return pickPlace(hits[0], 'doc');
  }
  return null;
}

/** Coluna de cidade de um CSV ("Londrina", "BOULDER CO", "Denver, CO"). Sem achar na lista, guarda o texto. */
export function parseCityCell(text, { us = [], br = [], region = '', country = '', used = [] } = {}) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (/^online$/i.test(s)) return { online: true, src: 'doc' };
  const st = String(region || '').trim().toUpperCase();
  const m = s.match(/^(.*?)[\s,/-]+([A-Z]{2})$/);
  const name = m && !st && (US_STATES.has(m[2]) || BR_STATES.has(m[2])) ? m[1] : s;
  const reg = st || (name !== s ? m[2] : '');
  const keyed = used.map((c) => ({ ...c, key: normPlace(c.city) }));
  const lists = country === 'BR' ? [br] : country === 'US' ? [us] : country ? [] : [us, br];
  for (const list of [keyed.filter((c) => !country || c.country === country), ...lists]) {
    const hit = findCity(name, reg ? list.filter((c) => c.region === reg) : list);
    if (hit) return pickPlace(hit, 'doc');
  }
  if (DOMAIN.test(s) || /\d{3}/.test(s)) return null;
  return country || reg ? { city: name, region: reg, country: country || (US_STATES.has(reg) ? 'US' : BR_STATES.has(reg) ? 'BR' : ''), lat: null, lon: null, src: 'doc' } : null;
}

const SHIP = /(ship(?:ping|ped)?|deliver|entreg|destinat|bill(?:ing)?|cobran[cç]a|cliente|customer|tomador|pagador)/i;
/** Cidade no texto de um recibo: "Springfield, IL 62701", "Londrina - PR". Ignora endereço de entrega e de cliente. */
export function parseReceiptPlace(text, { us = [], br = [] } = {}) {
  const ls = String(text || '').split(/\r?\n/).map((l) => l.trim());
  for (let i = 0; i < ls.length; i++) {
    if ([ls[i], ls[i - 1], ls[i - 2], ls[i - 3]].some((l) => l && SHIP.test(l))) continue;
    const tries = [[/([A-Za-z][A-Za-z .'-]{2,30}?),?\s+([A-Z]{2}),?\s+\d{5}(?:-\d{4})?\b/, US_STATES, us], [/([A-Za-zÀ-ú][A-Za-zÀ-ú .'-]{2,30}?)\s*[-–/,]\s*([A-Z]{2})\b/, BR_STATES, br]];
    for (const [re, states, list] of tries) {
      const m = ls[i].match(re);
      if (!m || !states.has(m[2])) continue;
      const words = m[1].trim().split(/\s+/);
      const inState = list.filter((c) => c.region === m[2]);
      for (let k = Math.min(4, words.length); k >= 1; k--) {
        const hit = findCity(words.slice(-k).join(' '), inState);
        if (hit) return pickPlace(hit, 'doc');
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- relatório
/**
 * Soma por lugar. rows: [{ tx, v }] (v na moeda-base). Devolve
 * { total, n, countries: [{ cc, v, n, guess, cities: [{ key, place, v, n, guess, online }], noCity: { v, n } }], online: { v, n }, none: { v, n } }.
 * A soma de países + sem lugar é sempre o total. online é um recorte: as compras pela internet, já contadas nas cidades (ou sem lugar).
 */
export function spendByPlace(rows) {
  const out = { total: 0, n: 0, countries: [], online: { v: 0, n: 0 }, none: { v: 0, n: 0 } };
  const by = new Map();
  const seen = new Set();
  for (const { tx, v } of rows) {
    const first = !seen.has(tx.id); // lançamento dividido: várias linhas, um lançamento só
    seen.add(tx.id);
    const inc = (o) => { o.v += v; if (first) o.n++; };
    out.total += v; if (first) out.n++;
    const p = tx.place;
    if (p?.online) inc(out.online);
    if (!p || !p.country) { inc(out.none); continue; }
    if (!by.has(p.country)) by.set(p.country, { cc: p.country, v: 0, n: 0, guess: 0, cities: new Map(), noCity: { v: 0, n: 0 } });
    const c = by.get(p.country);
    inc(c);
    if (p.src === 'guess') c.guess += v;
    if (!p.city) { inc(c.noCity); continue; }
    const k = placeKey(p);
    if (!c.cities.has(k)) c.cities.set(k, { key: k, place: p, v: 0, n: 0, guess: 0, online: 0 });
    const ct = c.cities.get(k);
    inc(ct);
    if (p.src === 'guess') ct.guess += v;
    if (p.online) ct.online += v;
    if (ct.place.lat == null && p.lat != null) ct.place = p;
  }
  out.countries = [...by.values()].map((c) => ({ ...c, cities: [...c.cities.values()].sort((a, b) => b.v - a.v) })).sort((a, b) => b.v - a.v);
  return out;
}
