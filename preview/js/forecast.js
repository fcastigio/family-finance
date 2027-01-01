// Previsão de saldo por conta corrente: saldo de hoje + contas fixas ainda não lançadas + faturas de cartão a vencer.
// Compras do dia a dia no débito não entram (não são previsíveis); as do cartão entram pela fatura.
import { store, accountBalance, recurringDueIn, rateFor, base } from './store.js';
import { openStatement } from './institutions.js';
import { todayISO, round2 } from './util.js';

export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const nextMonth = (mk) => {
  const [y, m] = mk.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};
const dim = (mk) => { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const curOf = (a) => a?.currency || base();
/** Converte entre moedas pela cotação atual (rateFor = unidades por 1 da moeda base). */
export const convert = (v, from, to) => (from === to ? v : (v / (rateFor(from) || 1)) * (rateFor(to) || 1));
const isCard = (a) => a?.kind === 'card';

/** Conta que paga a fatura do cartão: a escolhida no cartão; senão, a que mais pagou essa fatura; senão, a conta corrente na mesma moeda. */
export function cardPayFrom(card) {
  if (card.payFrom) return card.payFrom;
  const counts = {};
  for (const tx of store.list('transactions')) {
    if (tx.type === 'transfer' && tx.toAccountId === card.id && tx.accountId) counts[tx.accountId] = (counts[tx.accountId] || 0) + 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (best) return best;
  // Sem pagamento registrado como transferência: a conta corrente na mesma moeda do cartão (a com saldo inicial primeiro)
  const banks = store.list('accounts').filter((a) => a.kind === 'bank' && curOf(a) === curOf(card));
  return (banks.find((a) => a.openingDate) || banks[0])?.id || '';
}

const cardTx = (card, from, to) => store.list('transactions').filter((tx) => tx.accountId === card.id && tx.type !== 'transfer' && tx.date >= from && tx.date <= to);
const paymentsTo = (card, after, until) => store.list('transactions')
  .filter((tx) => tx.type === 'transfer' && tx.toAccountId === card.id && tx.date > after && tx.date <= until)
  .reduce((s, tx) => s + (tx.toAmount && tx.toCurrency ? convert(Number(tx.toAmount), tx.toCurrency, curOf(card)) : convert(Number(tx.amount) || 0, tx.currency || base(), curOf(card))), 0);

/**
 * Valor de uma fatura fechada (ciclo start..end): o devido no fechamento menos o que já foi pago depois dele.
 * Com saldo inicial no cartão, usa o saldo devido (inclui o que ficou da fatura anterior); sem, soma as compras do ciclo.
 */
export function cardBill(card, cycle, today = todayISO()) {
  let owed;
  if (card.openingDate && card.openingDate <= cycle.end) owed = -(accountBalance(card, cycle.end)?.balance || 0);
  else owed = cardTx(card, cycle.start, cycle.end).reduce((s, tx) => s + (tx.type === 'income' ? -1 : 1) * (Number(tx.amount) || 0), 0);
  const paid = paymentsTo(card, cycle.end, today);
  return { owed: round2(owed), paid: round2(paid), due: round2(Math.max(0, owed - paid)) };
}

/** Quanto faltava pagar da última fatura fechada antes de `payDate` (null se o cartão não tem fechamento/vencimento). */
export function billDueOn(card, payDate) {
  const cd = Number(card.closingDay) || 0, dd = Number(card.dueDay) || 0;
  if (!cd || !dd) return null;
  const open = openStatement(cd, dd, payDate);
  const prev = openStatement(cd, dd, addDays(open.start, -1));
  return cardBill(card, prev, addDays(payDate, -1)).due;
}

/** Faturas a pagar dentro do período: a fechada (se ainda não paga) e a aberta, se vencer até o fim do período. */
export function cardBills(card, today, until) {
  const cd = Number(card.closingDay) || 0, dd = Number(card.dueDay) || 0;
  if (!cd || !dd) return [];
  const open = openStatement(cd, dd, today);
  const prev = openStatement(cd, dd, addDays(open.start, -1));
  const out = [];
  if (prev?.due) {
    const b = cardBill(card, prev, today);
    if (b.due > 0.005 && prev.due <= until) out.push({ date: prev.due < today ? today : prev.due, dueDate: prev.due, amount: b.due, late: prev.due < today, partial: false, cycle: prev });
  }
  if (open?.due && open.due <= until) {
    const spent = cardTx(card, open.start, today).reduce((s, tx) => s + (tx.type === 'income' ? -1 : 1) * (Number(tx.amount) || 0), 0);
    if (spent > 0.005) out.push({ date: open.due, dueDate: open.due, amount: round2(spent), late: false, partial: true, cycle: open });
  }
  return out;
}

/**
 * Previsão para os próximos `days` dias, por conta corrente.
 * Devolve [{ acc, currency, start, events: [{ date, label, amount, kind, late, partial, running }], inflow, outflow, end, min, minDate, tracked }]
 */
export function cashForecast(days = 30, today = todayISO()) {
  const until = addDays(today, days);
  const banks = store.list('accounts').filter((a) => !isCard(a));
  const byAcc = new Map(banks.map((a) => [a.id, []]));
  const push = (accId, ev) => { if (byAcc.has(accId)) byAcc.get(accId).push(ev); };

  // Contas fixas e salários ainda não lançados
  let mk = today.slice(0, 7);
  const lastMk = until.slice(0, 7);
  const months = [mk];
  while (mk < lastMk) { mk = nextMonth(mk); months.push(mk); }
  for (const m of months) {
    for (const { rec, posted } of recurringDueIn(m)) {
      if (posted || !rec.accountId || !byAcc.has(rec.accountId)) continue;
      const date = `${m}-${String(Math.min(Number(rec.day) || 1, dim(m))).padStart(2, '0')}`;
      const late = date < today;
      if (late && m !== today.slice(0, 7)) continue; // atrasadas só do mês atual
      if (date > until) continue;
      const acc = store.get('accounts', rec.accountId);
      const v = convert(Number(rec.amount) || 0, rec.currency || base(), curOf(acc));
      push(rec.accountId, { date: late ? today : date, dueDate: date, label: rec.desc, amount: round2(rec.type === 'income' ? v : -v), kind: rec.type === 'income' ? 'income' : 'bill', late, variable: !!rec.variable });
    }
  }

  // Lançamentos já feitos com data futura (ex.: salário lançado antes de cair): ainda não estão no saldo de hoje
  for (const tx of store.list('transactions')) {
    if (!tx.date || tx.date <= today || tx.date > until) continue;
    const label = tx.desc || '';
    if (tx.type === 'transfer') {
      if (byAcc.has(tx.accountId)) {
        const acc = store.get('accounts', tx.accountId);
        push(tx.accountId, { date: tx.date, dueDate: tx.date, label, amount: -round2(convert(Number(tx.amount) || 0, tx.currency || base(), curOf(acc))), kind: 'entered' });
      }
      if (byAcc.has(tx.toAccountId)) {
        const acc = store.get('accounts', tx.toAccountId);
        const v = tx.toAmount && tx.toCurrency ? convert(Number(tx.toAmount), tx.toCurrency, curOf(acc)) : convert(Number(tx.amount) || 0, tx.currency || base(), curOf(acc));
        push(tx.toAccountId, { date: tx.date, dueDate: tx.date, label, amount: round2(v), kind: 'entered' });
      }
      continue;
    }
    if (!byAcc.has(tx.accountId) || tx.linkKind === 'fx') continue;
    const acc = store.get('accounts', tx.accountId);
    const v = convert(Number(tx.amount) || 0, tx.currency || base(), curOf(acc));
    push(tx.accountId, { date: tx.date, dueDate: tx.date, label, amount: round2(tx.type === 'income' ? v : -v), kind: 'entered' });
  }

  // Faturas de cartão, na conta que paga
  for (const card of store.list('accounts').filter(isCard)) {
    const from = cardPayFrom(card);
    if (!from || !byAcc.has(from)) continue;
    const acc = store.get('accounts', from);
    for (const b of cardBills(card, today, until)) {
      push(from, { date: b.date, dueDate: b.dueDate, label: card.name, amount: -round2(convert(b.amount, curOf(card), curOf(acc))), kind: 'card', cardId: card.id, late: b.late, partial: b.partial });
    }
  }

  return banks.map((acc) => {
    const bal = accountBalance(acc, today);
    const events = byAcc.get(acc.id).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.amount - b.amount));
    let run = bal ? bal.balance : 0;
    let min = run, minDate = today;
    for (const e of events) {
      run = round2(run + e.amount);
      e.running = run;
      if (run < min) { min = run; minDate = e.date; }
    }
    const inflow = events.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
    const outflow = events.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0);
    return { acc, currency: curOf(acc), tracked: !!bal, start: bal ? bal.balance : null, events, inflow: round2(inflow), outflow: round2(outflow),
      end: bal ? run : null, min: bal ? min : null, minDate, until };
  }).filter((r) => r.tracked || r.events.length);
}
