// Cotações oficiais e públicas, direto do navegador (as duas APIs liberam CORS):
//  1) PTAX do Banco Central do Brasil (taxa de venda, boletim de fechamento) — API Olinda.
//  2) Reserva: taxas de referência do Banco Central Europeu (via frankfurter.dev).
// Datas sem cotação (fim de semana/feriado) usam o último dia útil anterior.

import { iso, todayISO } from './util.js';

const OLINDA = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/';
const ECB = 'https://api.frankfurter.dev/v1/';
const LS = 'ff.fxcache.v1';
const TODAY_TTL = 3 * 3600e3;

let cache = {};
try { cache = JSON.parse(localStorage.getItem(LS) || '{}'); } catch { cache = {}; }
const save = () => {
  try {
    const keys = Object.keys(cache).sort();
    if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete cache[k]);
    localStorage.setItem(LS, JSON.stringify(cache));
  } catch { /* cheio ou bloqueado: segue sem cache */ }
};

const mdy = (d) => `${d.slice(5, 7)}-${d.slice(8, 10)}-${d.slice(0, 4)}`;
function minusDays(d, n) {
  const [y, m, dd] = d.split('-').map(Number);
  return iso(new Date(y, m - 1, dd - n));
}

async function getJSON(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}

async function ptaxSeries(cur, from, to) {
  const a = mdy(from), b = mdy(to);
  const url = cur === 'USD'
    ? `${OLINDA}CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@dataInicial='${a}'&@dataFinalCotacao='${b}'&$format=json&$select=cotacaoVenda,dataHoraCotacao`
    : `${OLINDA}CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@moeda='${cur}'&@dataInicial='${a}'&@dataFinalCotacao='${b}'&$format=json&$select=cotacaoVenda,dataHoraCotacao,tipoBoletim`;
  const j = await getJSON(url);
  return (j.value || [])
    .filter((v) => !v.tipoBoletim || v.tipoBoletim === 'Fechamento')
    .map((v) => ({ date: String(v.dataHoraCotacao).slice(0, 10), rate: Number(v.cotacaoVenda) }))
    .filter((v) => v.rate > 0)
    .sort((x, y) => x.date.localeCompare(y.date));
}

/**
 * Cotações em R$ por unidade de cada moeda, na data pedida (ou último dia útil antes).
 * Retorna { brlPer: { BRL:1, USD, EUR }, date, source }.
 */
export async function ratesOn(dateISO) {
  const today = todayISO();
  const d = !dateISO || dateISO > today ? today : dateISO;
  const hit = cache[d];
  if (hit) {
    const official = hit.source.startsWith('PTAX');
    // Cotação PTAX do próprio dia, ou de data já bem passada, não muda mais.
    if (official && (hit.date === d || d < minusDays(today, 7))) return hit;
    // Hoje/fim de semana: reaproveita por algumas horas (reserva BCE: só 30 min, para tentar a PTAX de novo).
    if (Date.now() - (hit.fetchedAt || 0) < (official ? TODAY_TTL : 30 * 60e3)) return hit;
  }

  const from = minusDays(d, 10);
  let res = null;
  try {
    const [usd, eur] = await Promise.all([ptaxSeries('USD', from, d), ptaxSeries('EUR', from, d).catch(() => [])]);
    const u = usd[usd.length - 1];
    if (!u) throw new Error('PTAX sem cotação no período');
    const e = eur.filter((x) => x.date <= u.date).pop() || eur[eur.length - 1];
    res = { brlPer: { BRL: 1, USD: u.rate, EUR: e ? e.rate : null }, date: u.date, source: 'PTAX · BCB' };
  } catch (errPtax) {
    try {
      const j = await getJSON(`${ECB}${d === today ? 'latest' : d}?base=USD&symbols=BRL,EUR`);
      const brl = Number(j.rates?.BRL);
      const eur = Number(j.rates?.EUR);
      if (!brl) throw new Error('BCE sem cotação');
      res = { brlPer: { BRL: 1, USD: brl, EUR: eur ? brl / eur : null }, date: j.date, source: 'BCE · ECB' };
    } catch (errEcb) {
      if (hit) return hit;
      throw new Error(`Cotação indisponível (${errPtax.message}; ${errEcb.message})`);
    }
  }
  res.fetchedAt = Date.now();
  cache[d] = res;
  save();
  return res;
}

/** Taxa "moeda por 1 unidade da moeda-base" (o formato usado no app). */
export function rateFromBRL(brlPer, cur, baseCur) {
  if (cur === baseCur) return 1;
  const b = brlPer[baseCur];
  const c = brlPer[cur];
  if (!b || !c) return null;
  return Math.round((b / c) * 1e6) / 1e6;
}

/** Tabela completa { BRL: 5.69, EUR: 0.92 } para a moeda-base. */
export function fxTable(brlPer, baseCur, currencies) {
  const out = {};
  for (const c of currencies) {
    if (c === baseCur) continue;
    const r = rateFromBRL(brlPer, c, baseCur);
    if (r) out[c] = r;
  }
  return out;
}
