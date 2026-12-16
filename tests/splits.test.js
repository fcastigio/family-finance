import test from 'node:test';
import assert from 'node:assert/strict';
import {
  store, newHousehold, monthSummary, accountBalance, savingsDest, txParts, isSplit, txHasCategory,
  byCategoryRows, normalizeSplits, guessCategory, recurringDueIn,
} from '../js/store.js';
import { findDuplicates } from '../js/dupes.js';

function setup() {
  store.device = { me: 'p1' };
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  store.upsert('accounts', { id: 'card', name: 'Cartão', kind: 'card', currency: 'USD', openingDate: '2026-11-30', openingBalance: 0 });
}
const split = (o = {}) => ({
  id: 's1', type: 'expense', date: '2026-12-10', amount: 200, currency: 'USD', fx: 1, accountId: 'card', desc: 'Loja Exemplo',
  categoryId: 'c-roupas-cuidados', splits: [{ categoryId: 'c-roupas-cuidados', amount: 120 }, { categoryId: 'c-presentes-doacoes', amount: 80 }],
  createdAt: 1, ...o,
});

test('lançamento dividido conta cada parte na sua categoria; o total do mês não muda', () => {
  setup();
  store.upsert('transactions', split());
  store.upsert('transactions', { id: 'x', type: 'expense', date: '2026-12-11', amount: 30, currency: 'USD', fx: 1, accountId: 'card', categoryId: 'c-presentes-doacoes', createdAt: 2 });
  const s = monthSummary('2026-12');
  assert.equal(s.expense, 230);
  assert.equal(s.byCat['c-roupas-cuidados'], 120);
  assert.equal(s.byCat['c-presentes-doacoes'], 110);
  assert.equal(s.count, 2); // continua contando lançamentos, não partes
  assert.equal(s.byPerson.fam || s.byPerson.p1 || 0, 230);
});

test('saldo da conta sai pelo valor inteiro', () => {
  setup();
  store.upsert('transactions', split());
  assert.equal(accountBalance(store.get('accounts', 'card'), '2026-12-31').balance, -200);
});

test('lançamento antigo sem divisão segue igual', () => {
  setup();
  const tx = { id: 'o', type: 'expense', date: '2026-12-01', amount: 50, currency: 'USD', categoryId: 'c-mercado' };
  assert.deepEqual(txParts(tx), [{ categoryId: 'c-mercado', amount: 50 }]);
  assert.equal(isSplit(tx), false);
  assert.deepEqual(byCategoryRows([tx]), [tx]);
  // uma parte só não é divisão
  assert.equal(isSplit({ ...tx, splits: [{ categoryId: 'c-mercado', amount: 50 }] }), false);
});

test('partes em reais usam o câmbio do lançamento', () => {
  setup();
  store.upsert('transactions', split({ id: 'br', currency: 'BRL', fx: 5, amount: 500,
    splits: [{ categoryId: 'c-roupas-cuidados', amount: 300 }, { categoryId: 'c-presentes-doacoes', amount: 200 }] }));
  const s = monthSummary('2026-12');
  assert.equal(s.byCat['c-roupas-cuidados'], 60);
  assert.equal(s.byCat['c-presentes-doacoes'], 40);
  assert.equal(s.expense, 100);
});

test('valor mudado num aparelho com versão antiga: a diferença fica na categoria principal', () => {
  const parts = txParts(split({ amount: 210 }));
  assert.deepEqual(parts, [{ categoryId: 'c-roupas-cuidados', amount: 130 }, { categoryId: 'c-presentes-doacoes', amount: 80 }]);
});

test('filtro por categoria acha qualquer parte; linhas por categoria mantêm o id', () => {
  const tx = split();
  assert.ok(txHasCategory(tx, 'c-presentes-doacoes'));
  assert.ok(!txHasCategory(tx, 'c-mercado'));
  const rows = byCategoryRows([tx]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => [r.id, r.categoryId, r.amount, r.part.i, r.part.total]),
    [['s1', 'c-roupas-cuidados', 120, 0, 200], ['s1', 'c-presentes-doacoes', 80, 1, 200]]);
});

test('normalizeSplits: soma tem que bater, junta categorias repetidas, principal é a maior parte', () => {
  assert.deepEqual(normalizeSplits([{ categoryId: 'a', amount: 40 }, { categoryId: 'b', amount: 60 }], 100),
    { splits: [{ categoryId: 'a', amount: 40 }, { categoryId: 'b', amount: 60 }], categoryId: 'b' });
  assert.deepEqual(normalizeSplits([{ categoryId: 'a', amount: 40 }, { categoryId: 'a', amount: 60 }], 100), { splits: null, categoryId: 'a' });
  assert.deepEqual(normalizeSplits([{ categoryId: 'a', amount: 40 }, { categoryId: 'b', amount: 50 }], 100), { error: 'sum', sum: 90 });
  assert.equal(normalizeSplits([{ categoryId: '', amount: 40 }, { categoryId: 'b', amount: 60 }], 100).error, 'part');
  assert.equal(normalizeSplits([{ categoryId: 'a', amount: 0.1 }, { categoryId: 'b', amount: 0.2 }], 0.3).splits.length, 2);
});

test('divisão não vira poupança com destino; duplicados olham o valor inteiro', () => {
  setup();
  const tx = split({ splits: [{ categoryId: 'c-roupas-cuidados', amount: 150 }, { categoryId: 'c-reserva-de-emergencia', amount: 50 }] });
  assert.equal(savingsDest(tx), '');
  const imported = { id: 'imp', type: 'expense', date: '2026-12-12', amount: 200, currency: 'USD', accountId: 'card', desc: 'LOJA EXEMPLO 123', source: 'csv', createdAt: 9e6 };
  const groups = findDuplicates([split(), imported]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].kind, 'manual');
});

test('sugestão de categoria e contas fixas usam a categoria principal', () => {
  setup();
  store.upsert('transactions', split());
  assert.equal(guessCategory('Loja Exemplo'), 'c-roupas-cuidados');
  store.upsert('recurring', { id: 'r', type: 'expense', desc: 'Loja', amount: 200, currency: 'USD', categoryId: 'c-roupas-cuidados', day: 10 });
  assert.equal(recurringDueIn('2026-12')[0].posted?.id, 's1');
});
