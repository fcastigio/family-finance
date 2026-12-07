import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, addMonths, b64encodeUtf8, b64decodeUtf8, normDesc } from '../js/util.js';
import { mergeData, newHousehold } from '../js/store.js';
import { parseCSV, guessMapping, rowsToTx, parseDate } from '../js/csv.js';
import { makeInvite, parseInvite, serialize } from '../js/github.js';

test('parseAmount aceita formatos EUA e Brasil', () => {
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('$ 30'), 30);
  assert.equal(parseAmount('(45.00)'), -45);
  assert.equal(parseAmount('-45'), -45);
  assert.equal(parseAmount('1,000'), 1000);
  assert.equal(parseAmount('1.000'), 1000);
  assert.equal(parseAmount('R$ 2.500,00'), 2500);
  assert.ok(Number.isNaN(parseAmount('')));
});

test('addMonths atravessa anos', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-05', -17), '2024-12');
});

test('base64 preserva acentos', () => {
  const s = 'Água, Ação, São Paulo 🇧🇷';
  assert.equal(b64decodeUtf8(b64encodeUtf8(s)), s);
});

test('merge: vence o registro mais recente e nada se perde', () => {
  const base = newHousehold({ household: 'F', people: [{ name: 'Ana' }, { name: 'Bruno' }] });
  const a = structuredClone(base);
  const b = structuredClone(base);
  a.transactions.t1 = { id: 't1', amount: 10, updatedAt: 100 };
  b.transactions.t2 = { id: 't2', amount: 20, updatedAt: 110 };
  a.transactions.t3 = { id: 't3', amount: 30, updatedAt: 100 };
  b.transactions.t3 = { id: 't3', amount: 35, updatedAt: 200 };
  b.transactions.t1 = { id: 't1', deleted: true, updatedAt: 300 };
  const r = mergeData(a, b);
  assert.equal(r.data.transactions.t1.deleted, true);
  assert.equal(r.data.transactions.t2.amount, 20);
  assert.equal(r.data.transactions.t3.amount, 35);
  assert.equal(r.pulled, true);
  const r2 = mergeData(r.data, b);
  assert.equal(r2.pushNeeded, false, 'nada novo para enviar depois de mesclar');
});

test('merge com remoto vazio pede envio', () => {
  const a = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  assert.equal(mergeData(a, null).pushNeeded, true);
});

test('categorias padrão têm ids determinísticos (sem duplicar entre aparelhos)', () => {
  const a = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  const b = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  assert.deepEqual(Object.keys(a.categories).sort(), Object.keys(b.categories).sort());
  const m = mergeData(a, b).data;
  assert.equal(Object.keys(m.categories).length, Object.keys(a.categories).length);
});

test('CSV Chase (negativo = despesa) e Amex (positivo = despesa)', () => {
  const chase = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n12/01/2026,12/02/2026,STOP & SHOP 0612,Groceries,Sale,-142.18,\n12/03/2026,12/03/2026,"Payment Thank You-Mobile",,Payment,2500.00,\n';
  const rows = parseCSV(chase);
  const map = guessMapping(rows[0], rows.slice(1));
  assert.equal(map.negIsExpense, true);
  const tx = rowsToTx(rows.slice(1), map);
  const { date, desc, amount, type } = tx[0];
  assert.deepEqual({ date, desc, amount, type }, { date: '2026-12-01', desc: 'STOP & SHOP 0612', amount: 142.18, type: 'expense' });
  assert.equal(tx[1].type, 'income');

  const amex = 'Date,Description,Amount\n11/28/2026,UBER EATS,32.10\n11/29/2026,AMAZON.COM,58.00\n11/30/2026,SHELL OIL,45.00\n11/30/2026,MOBILE PAYMENT - THANK YOU,-500.00\n';
  const r2 = parseCSV(amex);
  const m2 = guessMapping(r2[0], r2.slice(1));
  assert.equal(m2.negIsExpense, false);
  const t2 = rowsToTx(r2.slice(1), m2);
  assert.equal(t2[0].type, 'expense');
  assert.equal(t2[3].type, 'income');
});

test('CSV brasileiro com ; e data DD/MM', () => {
  const nu = 'Data;Descrição;Valor\n25/11/2026;Padaria;-23,50\n26/11/2026;Pix recebido;1.000,00\n';
  const rows = parseCSV(nu);
  const map = guessMapping(rows[0], rows.slice(1));
  assert.equal(map.fmt, 'DMY');
  const tx = rowsToTx(rows.slice(1), map);
  assert.deepEqual(tx.map((t) => [t.date, t.amount, t.type]), [['2026-11-25', 23.5, 'expense'], ['2026-11-26', 1000, 'income']]);
  assert.equal(parseDate('2026-01-05'), '2026-01-05');
});

test('convite ida e volta', () => {
  const cfg = { owner: 'exemplo', repo: 'dados', branch: 'main', path: 'financas.json', token: 'github_pat_ABC' };
  assert.deepEqual(parseInvite(makeInvite(cfg)), cfg);
});

test('serialize gera JSON válido com um registro por linha', () => {
  const d = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  d.transactions.x = { id: 'x', desc: 'Água "quente"', amount: 1 };
  const s = serialize(d);
  assert.deepEqual(JSON.parse(s), d);
  assert.ok(s.split('\n').some((l) => l.startsWith('  "x":')));
});

test('normDesc agrupa variações da mesma loja', () => {
  assert.equal(normDesc('STOP & SHOP 0612'), normDesc('Stop & Shop #0644'));
});
