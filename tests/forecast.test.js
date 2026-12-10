import test from 'node:test';
import assert from 'node:assert/strict';
import { store, newHousehold } from '../js/store.js';
import { cashForecast, cardBills, cardPayFrom } from '../js/forecast.js';

function setup() {
  store.device = { me: 'p1' };
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  store.upsert('accounts', { id: 'chk', name: 'Conta', kind: 'bank', currency: 'USD', openingDate: '2026-11-20', openingBalance: 5000 });
  store.upsert('accounts', { id: 'cc', name: 'Cartão', kind: 'card', currency: 'USD', closingDay: 14, dueDay: 11, openingDate: '2026-11-14', openingBalance: -1000 });
  store.upsert('recurring', { id: 'r1', type: 'expense', desc: 'Aluguel', amount: 3000, currency: 'USD', day: 1, accountId: 'chk', categoryId: 'c-aluguel' });
  store.upsert('recurring', { id: 'r2', type: 'income', desc: 'Salário', amount: 4000, currency: 'USD', day: 15, accountId: 'chk', categoryId: 'c-salario' });
  store.upsert('recurring', { id: 'r3', type: 'expense', desc: 'Luz', amount: 200, currency: 'USD', day: 5, accountId: 'chk', categoryId: 'c-luz-gas-agua' });
  // aluguel de dezembro já pago; a luz de dez (dia 5) ficou para trás
  store.upsert('transactions', { id: 't1', type: 'expense', date: '2026-12-01', amount: 3000, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-aluguel', recurringId: 'r1' });
  // cartão: compras no ciclo aberto (15/11–14/12) e pagamento parcial da fatura fechada em 14/11
  store.upsert('transactions', { id: 't2', type: 'expense', date: '2026-11-20', amount: 300, currency: 'USD', fx: 1, accountId: 'cc', categoryId: 'c-mercado' });
  store.upsert('transactions', { id: 't3', type: 'transfer', date: '2026-11-25', amount: 400, currency: 'USD', fx: 1, accountId: 'chk', toAccountId: 'cc' });
}

test('fatura fechada: devido no fechamento menos o pago depois; a aberta entra se vencer no período', () => {
  setup();
  assert.equal(cardPayFrom(store.get('accounts', 'cc')), 'chk');
  const bills = cardBills(store.get('accounts', 'cc'), '2026-12-09', '2027-01-08');
  assert.equal(bills.length, 1); // a aberta (fecha 14/12) vence 11/01, fora dos 30 dias
  assert.equal(bills[0].dueDate, '2026-12-11');
  assert.equal(bills[0].amount, 600); // 1.000 devidos em 14/11 − 400 pagos
  const b2 = cardBills(store.get('accounts', 'cc'), '2026-12-09', '2027-01-20');
  assert.equal(b2[1].partial, true);
  assert.equal(b2[1].amount, 300);
});

test('previsão da conta: saldo de hoje, luz atrasada, fatura, salário e aluguel de janeiro', () => {
  setup();
  const [f] = cashForecast(30, '2026-12-09');
  assert.equal(f.start, 5000 - 3000 - 400);
  const labels = f.events.map((e) => `${e.date} ${e.label} ${e.amount}`);
  assert.deepEqual(labels, [
    '2026-12-09 Luz -200',
    '2026-12-11 Cartão -600',
    '2026-12-15 Salário 4000',
    '2027-01-01 Aluguel -3000',
    '2027-01-05 Luz -200',
  ]);
  assert.equal(f.events[0].late, true);
  assert.equal(f.end, 1600 - 200 - 600 + 4000 - 3000 - 200);
  assert.equal(f.min, 800);
  assert.equal(f.minDate, '2026-12-11');
});

test('lançamento já feito com data futura entra na previsão (e não some do saldo)', () => {
  setup();
  // salário lançado hoje (09/12) com data de 15/12: a conta fixa fica "lançada" e o valor precisa aparecer como entrada
  store.upsert('transactions', { id: 't9', type: 'income', date: '2026-12-15', amount: 4000, currency: 'USD', fx: 1, accountId: 'chk', categoryId: 'c-salario', recurringId: 'r2', desc: 'Salário' });
  const [f] = cashForecast(30, '2026-12-09');
  const sal = f.events.filter((e) => e.label === 'Salário' && e.date === '2026-12-15');
  assert.equal(sal.length, 1);
  assert.equal(sal[0].amount, 4000);
  assert.equal(f.start, 1600);
});
