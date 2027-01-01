import test from 'node:test';
import assert from 'node:assert/strict';
import { store, newHousehold, savingsDest, invTimeline, invStats, accountBalance, monthSummary, netWorthAt } from '../js/store.js';

function setup() {
  store.device = { me: 'p1' };
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  store.upsert('accounts', { id: 'chk', name: 'Conta', kind: 'bank', currency: 'USD', openingDate: '2026-11-01', openingBalance: 10000 });
  store.upsert('accounts', { id: 'sav', name: 'Poupança', kind: 'bank', currency: 'USD', openingDate: '2026-11-01', openingBalance: 0 });
  store.upsert('investments', { id: 'mm', name: 'Fundo DI exemplo', class: 'cash', currency: 'USD' });
  store.upsert('invEntries', { id: 'e1', investmentId: 'mm', date: '2026-11-05', value: 50000, flow: 0, fx: 1 });
  store.upsert('categories', { id: 'c-reserva-de-emergencia', destId: 'mm' });
}

test('aporte na reserva: sai da conta, entra no investimento, patrimônio não muda e não é gasto', () => {
  setup();
  const nw0 = netWorthAt('2026-12', true);
  store.upsert('transactions', { id: 'a1', type: 'expense', date: '2026-12-02', amount: 1000, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-reserva-de-emergencia', createdAt: 1 });
  const inv = store.get('investments', 'mm');
  assert.equal(savingsDest(store.get('transactions', 'a1')), 'mm'); // padrão da categoria
  assert.equal(invTimeline(inv).at(-1).value, 51000);
  assert.equal(invStats(inv, 2026).ytdFlows, 1000); // ano fixo: o padrão é o ano de hoje
  assert.equal(accountBalance(store.get('accounts', 'chk'), '2026-12-31').balance, 9000);
  assert.equal(netWorthAt('2026-12', true), nw0);
  const s = monthSummary('2026-12');
  assert.equal(s.expense, 0);
  assert.equal(s.savings, 1000);
});

test('extrato informado depois do aporte prevalece; o rendimento desconta o aporte', () => {
  setup();
  store.upsert('transactions', { id: 'a1', type: 'expense', date: '2026-12-02', amount: 1000, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-reserva-de-emergencia' });
  store.upsert('invEntries', { id: 'e2', investmentId: 'mm', date: '2026-12-31', value: 51200, flow: 0, fx: 1 });
  const es = invTimeline(store.get('investments', 'mm'));
  assert.deepEqual(es.map((e) => e.value), [50000, 51000, 51200]);
  assert.equal(es[1].virtual, true);
});

test('destino em conta, ou fora do app escolhido no lançamento', () => {
  setup();
  store.upsert('transactions', { id: 'a2', type: 'expense', date: '2026-12-03', amount: 500, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-reserva-de-emergencia', destId: 'sav' });
  assert.equal(accountBalance(store.get('accounts', 'sav'), '2026-12-31').balance, 500);
  store.upsert('transactions', { id: 'a3', type: 'expense', date: '2026-12-04', amount: 200, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-reserva-de-emergencia', destId: '' });
  assert.equal(savingsDest(store.get('transactions', 'a3')), '');
  assert.equal(invTimeline(store.get('investments', 'mm')).length, 1);
});

test('resumo até hoje: só o que tem data até o dia', () => {
  setup();
  store.upsert('transactions', { id: 'x1', type: 'expense', date: '2026-12-03', amount: 100, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-mercado' });
  store.upsert('transactions', { id: 'x2', type: 'income', date: '2026-12-20', amount: 900, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-salario' });
  const all = monthSummary('2026-12'), mtd = monthSummary('2026-12', '2026-12-12');
  assert.deepEqual([all.income, all.expense], [900, 100]);
  assert.deepEqual([mtd.income, mtd.expense], [0, 100]);
});
