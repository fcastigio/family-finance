// Leitura de planilhas de investimentos para importação em massa:
//  • planilha padrão do app (cabeçalhos em português ou inglês);
//  • export de posições da Merrill (Merrill Edge / CMA) — "Positions, Quantity, Price, ...".

import { parseCSV, parseDate } from './csv.js';
import { parseAmount } from './util.js';

const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const HEADERS = {
  name: ['nome', 'name', 'investimento', 'investment', 'descricao', 'description'],
  symbol: ['codigo', 'symbol', 'ticker', 'simbolo'],
  market: ['mercado', 'market'],
  kind: ['tipo', 'type', 'modo', 'mode'],
  qty: ['quantidade', 'quantity', 'qty', 'qtd'],
  cost: ['custo total', 'cost basis', 'custo', 'total cost'],
  avg: ['preco medio', 'average cost', 'avg cost', 'preco medio de compra'],
  price: ['preco', 'price', 'cotacao', 'preco atual'],
  date: ['data', 'date', 'data da compra', 'purchase date', 'data do saldo'],
  institution: ['instituicao', 'institution', 'corretora', 'broker', 'banco', 'bank'],
  cls: ['classe', 'class', 'asset class'],
  currency: ['moeda', 'currency'],
  person: ['titular', 'owner', 'pessoa', 'person'],
  balance: ['saldo', 'balance', 'valor', 'value', 'market value'],
  notes: ['observacoes', 'notes', 'obs'],
};

const CLASS_NAMES = {
  cash: ['cash', 'caixa', 'caixa & conta remunerada', 'cash & savings', 'conta remunerada'],
  fixed: ['fixed', 'renda fixa', 'fixed income', 'bonds'],
  stocks: ['stocks', 'acoes', 'acoes & etfs', 'stocks & etfs', 'etf', 'etfs'],
  funds: ['funds', 'fundos', 'mutual funds'],
  pension: ['pension', 'previdencia', 'previdencia & aposentadoria', 'retirement', '401k', '401(k)', 'ira'],
  crypto: ['crypto', 'cripto'],
  realestate: ['realestate', 'imoveis', 'real estate'],
  other: ['other', 'outros'],
};
export function classKey(x) {
  const n = norm(x);
  if (!n) return '';
  for (const [k, names] of Object.entries(CLASS_NAMES)) if (names.includes(n) || n.startsWith(k)) return k;
  return '';
}

const num = (x) => {
  const s = String(x ?? '').trim();
  if (!s || s === '--') return NaN;
  return parseAmount(s);
};
const title = (s) => String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bInc\b/g, 'Inc').replace(/\s+/g, ' ').trim();
const SYMBOL_FIX = { BRKB: 'BRK.B', BRKA: 'BRK.A', BFB: 'BF.B', BFA: 'BF.A' };

/** Similaridade de Dice entre dois textos (bigramas) — para casar "PROGRM" com "Program". */
export function similarity(a, b) {
  a = norm(a).replace(/[^a-z0-9]/g, ''); b = norm(b).replace(/[^a-z0-9]/g, '');
  if (!a || !b) return 0;
  if (a === b) return 1;
  const grams = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const A = grams(a), B = grams(b);
  let inter = 0;
  for (const [g, c] of A) inter += Math.min(c, B.get(g) || 0);
  return (2 * inter) / (a.length - 1 + b.length - 1);
}

function parseMerrill(rows) {
  const exported = rows.find((r) => /^exported on/i.test(r[0] || ''));
  const exportDate = exported ? parseDate(String(exported[0]).replace(/^exported on:\s*/i, '').split(' ')[0], 'MDY') : null;
  const acctRow = rows.find((r) => /^selected account/i.test(r[0] || ''));
  const account = acctRow ? String(acctRow[0]).split(':').slice(1).join(':').trim() : '';
  const hi = rows.findIndex((r) => norm(r[0]) === 'positions' && r.some((c) => norm(c) === 'quantity'));
  const h = rows[hi].map(norm);
  const col = (name) => h.indexOf(name);
  const iQ = col('quantity'), iP = col('price'), iV = col('value'), iC = col('cost basis'), iD = col('last updated price');
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const first = String(r[0] || '').trim();
    if (!first || norm(first) === 'total') break;
    const [tok, ...rest] = first.split(/\s+/);
    const qty = num(r[iQ]);
    const price = num(r[iP]);
    const value = num(r[iV]);
    const cost = num(r[iC]);
    const date = parseDate(r[iD], 'MDY') || exportDate;
    const isNumericId = /^\d+$/.test(tok);
    const cashLike = Math.abs(price - 1) < 1e-9 && /DEPOSIT|PROGR|SWEEP|MONEY MARKET|CASH/i.test(first);
    if (cashLike || isNumericId) {
      out.push({ kind: 'balance', name: title(isNumericId ? rest.join(' ') : first).replace(/^Mlpda\b/, 'MLPDA').replace(/^Ml\b/, 'ML'),
        extId: `merrill:${tok}`, balance: Number.isFinite(value) ? value : qty * price, date, institution: 'Merrill', cls: 'cash', currency: 'USD' });
    } else {
      out.push({ kind: 'units', name: title(rest.join(' ')) || tok, symbol: SYMBOL_FIX[tok] || tok, market: 'US', qty,
        cost: Number.isFinite(cost) ? cost : NaN, price, date, institution: 'Merrill', cls: /BOND|AGG|TREASUR/i.test(first) ? 'fixed' : 'stocks', currency: 'USD' });
    }
  }
  return { format: 'merrill', account, rows: out };
}

function parseStandard(rows) {
  const hi = rows.findIndex((r) => r.some((c) => HEADERS.name.includes(norm(c))) && r.some((c) => [...HEADERS.qty, ...HEADERS.balance].includes(norm(c))));
  if (hi < 0) throw new Error('Cabeçalho não reconhecido');
  const h = rows[hi].map(norm);
  const idx = Object.fromEntries(Object.entries(HEADERS).map(([k, names]) => [k, h.findIndex((x) => names.includes(x))]));
  const get = (r, k) => (idx[k] >= 0 ? String(r[idx[k]] ?? '').trim() : '');
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const name = get(r, 'name');
    if (!name) continue;
    const qty = num(get(r, 'qty'));
    const kindRaw = norm(get(r, 'kind'));
    const kind = /saldo|balance/.test(kindRaw) ? 'balance' : /quant|unit/.test(kindRaw) ? 'units' : (qty > 0 ? 'units' : 'balance');
    const cost = num(get(r, 'cost'));
    const avg = num(get(r, 'avg'));
    const dateRaw = get(r, 'date');
    out.push({
      kind, name, symbol: get(r, 'symbol'), market: (get(r, 'market') || (get(r, 'symbol') ? 'US' : '')).toUpperCase(),
      qty, cost: Number.isFinite(cost) ? cost : (Number.isFinite(avg) && qty > 0 ? avg * qty : NaN), price: num(get(r, 'price')),
      date: parseDate(dateRaw, /^\d{1,2}\/\d{1,2}\//.test(dateRaw) && Number(dateRaw.split('/')[0]) > 12 ? 'DMY' : 'MDY') || null,
      institution: get(r, 'institution'), cls: classKey(get(r, 'cls')), currency: get(r, 'currency').toUpperCase(),
      person: get(r, 'person'), balance: num(get(r, 'balance')), notes: get(r, 'notes'),
    });
  }
  return { format: 'padrao', rows: groupHistory(out) };
}

/** Várias linhas de saldo do mesmo investimento (mesmo nome + instituição) com datas diferentes
 *  viram um investimento só, com histórico: r.history = [{date, balance}] em ordem de data. */
export function groupHistory(rows) {
  const out = [];
  const byKey = new Map();
  for (const r of rows) {
    if (r.kind !== 'balance' || !Number.isFinite(r.balance)) { out.push(r); continue; }
    const k = `${norm(r.name)}|${norm(r.institution)}`;
    let g = byKey.get(k);
    if (!g) { g = { ...r, history: [] }; byKey.set(k, g); out.push(g); }
    g.history.push({ date: r.date, balance: r.balance });
  }
  for (const g of byKey.values()) {
    const dated = g.history.filter((h) => h.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const undated = g.history.filter((h) => !h.date);
    g.history = [...dated, ...undated.slice(-1)];
    const last = g.history[g.history.length - 1];
    Object.assign(g, { date: last.date, balance: last.balance });
    if (g.history.length < 2) delete g.history;
  }
  return out;
}

export function parseInvestmentsCsv(text) {
  const rows = parseCSV(text);
  const isMerrill = rows.some((r) => norm(r[0]) === 'positions' && r.some((c) => norm(c) === 'quantity'));
  return isMerrill ? parseMerrill(rows) : parseStandard(rows);
}
