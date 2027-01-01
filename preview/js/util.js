// Utilitários gerais — sem dependências externas.

export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const slug = (s) =>
  String(s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- Datas (sempre no fuso local, formato ISO YYYY-MM-DD) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => iso(new Date());
export const monthOf = (dateStr) => String(dateStr).slice(0, 7);
export const currentMonth = () => monthOf(todayISO());

export function addMonths(mk, n) {
  let [y, m] = mk.split('-').map(Number);
  m += n;
  y += Math.floor((m - 1) / 12);
  m = (((m - 1) % 12) + 12) % 12 + 1;
  return `${y}-${pad(m)}`;
}

export function daysInMonth(mk) {
  const [y, m] = mk.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

const MONTHS = {
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const MONTHS_SHORT = {
  pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const WEEKDAYS = {
  pt: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};
let L = 'pt';
export function setUtilLang(l) { L = l === 'en' ? 'en' : 'pt'; }
export const dateLocale = () => (L === 'en' ? 'en-US' : 'pt-BR');

export function monthLabel(mk, short = false) {
  const [y, m] = mk.split('-').map(Number);
  return short ? `${MONTHS_SHORT[L][m - 1]}/${String(y).slice(2)}` : `${MONTHS[L][m - 1]} ${y}`;
}
export const monthShort = (mk) => MONTHS_SHORT[L][Number(mk.split('-')[1]) - 1];

export function dayLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = WEEKDAYS[L][dt.getDay()];
  if (dateStr === todayISO()) return L === 'en' ? 'Today' : 'Hoje';
  const yest = new Date(); yest.setDate(yest.getDate() - 1);
  if (dateStr === iso(yest)) return L === 'en' ? 'Yesterday' : 'Ontem';
  return L === 'en' ? `${wd}, ${MONTHS_SHORT.en[m - 1]} ${d}` : `${wd}, ${d} ${MONTHS_SHORT.pt[m - 1]}`;
}

/** Data curta: 05/12/2026 (pt) ou 12/05/2026 (en). */
export function shortDate(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return L === 'en' ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
}

/** Fração do mês já decorrida (0–1). Mês passado = 1, futuro = 0. */
export function monthProgress(mk) {
  const cm = currentMonth();
  if (mk < cm) return 1;
  if (mk > cm) return 0;
  return new Date().getDate() / daysInMonth(mk);
}

// ---------- Números e moeda ----------
const fmtCache = new Map();
export function money(v, cur = 'USD', locale = 'en-US', opts = {}) {
  const key = cur + locale + JSON.stringify(opts);
  if (!fmtCache.has(key)) {
    fmtCache.set(key, new Intl.NumberFormat(locale, {
      style: 'currency', currency: cur,
      minimumFractionDigits: opts.cents === false ? 0 : 2,
      maximumFractionDigits: opts.cents === false ? 0 : 2,
    }));
  }
  return fmtCache.get(key).format(Number(v) || 0);
}

export const pct = (v, digits = 0) =>
  Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : '—';

/**
 * Converte texto digitado em número, aceitando "1,234.56", "1.234,56",
 * "12,5", "$ 30", "(45.00)" e "-45".
 */
export function parseAmount(input) {
  if (typeof input === 'number') return input;
  let s = String(input ?? '').trim();
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[^\d.,\-]/g, '');
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  s = s.replace(/-/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // O separador que aparece por último é o decimal.
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const decimals = s.length - lastComma - 1;
    const commas = (s.match(/,/g) || []).length;
    s = commas === 1 && decimals !== 3 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (lastDot >= 0) {
    const decimals = s.length - lastDot - 1;
    const dots = (s.match(/\./g) || []).length;
    if (dots > 1 || decimals === 3) s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const normDesc = (s) =>
  String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[#*]?\d{3,}/g, ' ')       // números de referência / cartões
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ').slice(0, 4).join(' ');

export function download(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- Base64 com UTF-8 (acentos!) ----------
export function b64encodeUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(bin);
}
export function b64decodeUtf8(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
