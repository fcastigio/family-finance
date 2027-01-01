// Leitura de extratos CSV (Chase, Amex, BofA, Citi, Nubank, Itaú...) e exportação.

import { pad, parseAmount } from './util.js';

export function detectDelimiter(text) {
  const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
  const counts = [',', ';', '\t', '|'].map((d) => [d, (sample.match(new RegExp(d === '|' ? '\\|' : d, 'g')) || []).length]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] ? counts[0][0] : ',';
}

export function parseCSV(text, delim) {
  text = String(text).replace(/^﻿/, '');
  delim = delim || detectDelimiter(text);
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((f) => f.trim()));
}

/** Formatos: 'MDY' (EUA), 'DMY' (Brasil), 'YMD' (ISO). Retorna YYYY-MM-DD ou null. */
export function parseDate(s, fmt = 'MDY') {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (!m) return null;
  let a = +m[1], b = +m[2], y = +m[3];
  if (y < 100) y += 2000;
  if (fmt === 'DMY') return valid(y, b, a);
  return valid(y, a, b);
}
function valid(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

/** Sugere o mapeamento de colunas a partir do cabeçalho. */
export function guessMapping(header, rows) {
  const h = header.map((x) => x.toLowerCase());
  const find = (...keys) => h.findIndex((x) => keys.some((k) => x.includes(k)));
  const map = {
    date: find('transaction date', 'trans. date', 'posted date', 'posting date', 'date', 'data'),
    desc: find('description', 'descrição', 'descricao', 'histórico', 'historico', 'payee', 'merchant', 'name', 'título', 'titulo', 'memo'),
    amount: find('amount', 'valor', 'quantia'),
    debit: find('debit', 'débito', 'debito', 'withdrawal', 'saída', 'saida'),
    credit: find('credit', 'crédito', 'credito', 'deposit', 'entrada'),
    cat: h.findIndex((x) => /^(categoria|category)$/.test(x.trim())),
    person: h.findIndex((x) => /^(pessoa|person|quem|who)$/.test(x.trim())),
    city: h.findIndex((x) => /^(cidade|city|city\/state|cidade\/estado|merchant city|address)$/.test(x.trim())),
    region: h.findIndex((x) => /^(estado|state|uf)$/.test(x.trim())),
    country: h.findIndex((x) => /^(pa[ií]s|country)$/.test(x.trim())),
    notes: h.findIndex((x) => /^(observa[çc][õo]es|obs|notes?|memo)$/.test(x.trim())),
  };
  if (map.amount >= 0) { map.debit = -1; map.credit = -1; }
  // Formato de data: se algum primeiro número passa de 12, é dia/mês.
  let fmt = 'MDY';
  if (map.date >= 0) {
    for (const r of rows.slice(0, 50)) {
      const mm = String(r[map.date] || '').match(/^(\d{1,2})[-/.](\d{1,2})[-/.]/);
      if (mm && +mm[1] > 12) { fmt = 'DMY'; break; }
      if (/^\d{4}-/.test(r[map.date] || '')) { fmt = 'YMD'; break; }
    }
  }
  // Convenção de sinal: em cartões americanos (ex.: Chase) compras vêm negativas;
  // no Amex vêm positivas. Se a maioria é positiva, assume "positivo = despesa".
  let negIsExpense = true;
  if (map.amount >= 0) {
    const vals = rows.slice(0, 80).map((r) => parseAmount(r[map.amount])).filter(Number.isFinite);
    const pos = vals.filter((v) => v > 0).length;
    negIsExpense = !(pos > vals.length * 0.7);
  }
  return { ...map, fmt, negIsExpense };
}

const countryCode = (s) => (/^[A-Za-z]{2}$/.test(s) ? s.toUpperCase() : /^(united states|usa|eua|estados unidos)/i.test(s) ? 'US' : /^bra[sz]il/i.test(s) ? 'BR' : '');

/** Converte linhas em lançamentos brutos {date, desc, amount, type}. */
export function rowsToTx(rows, map) {
  const out = [];
  for (const r of rows) {
    const date = parseDate(r[map.date], map.fmt);
    const desc = (r[map.desc] || '').replace(/\s+/g, ' ').trim();
    let signed;
    if (map.amount >= 0) {
      const v = parseAmount(r[map.amount]);
      if (!Number.isFinite(v)) continue;
      signed = map.negIsExpense ? v : -v; // signed: negativo = despesa
    } else {
      const d = parseAmount(r[map.debit]);
      const c = parseAmount(r[map.credit]);
      if (Number.isFinite(d) && d !== 0) signed = -Math.abs(d);
      else if (Number.isFinite(c) && c !== 0) signed = Math.abs(c);
      else continue;
    }
    if (!date || !signed) continue;
    const extra = (k) => (map[k] >= 0 ? (r[map[k]] || '').trim() : '');
    out.push({ date, desc, amount: Math.abs(signed), type: signed < 0 ? 'expense' : 'income', catName: extra('cat'), personName: extra('person'), notes: extra('notes'),
      cityText: extra('city'), regionText: extra('region'), countryText: countryCode(extra('country')) });
  }
  return out;
}

export function toCSV(rows) {
  return rows.map((r) => r.map((v) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
}
