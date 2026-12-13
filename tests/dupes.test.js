import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDuplicates, dupKind, similarDesc, manualMatch, pairKey } from '../js/dupes.js';

const T0 = 1_800_000_000_000;
let n = 0;
const tx = (o) => ({ id: `t${++n}`, type: 'expense', currency: 'USD', accountId: 'card', createdAt: T0, ...o });

test('descrições do mesmo comerciante escritas de jeitos diferentes', () => {
  assert.ok(similarDesc('DD *DOORDASH SUPERMERCADOX DOORDASH.COM CA', 'Supermercadox'));
  assert.ok(similarDesc('Coleta Exemplo Inc', 'COLETA EXEMPLO INC 555-555-0100 XX'));
  assert.ok(!similarDesc('Zelle — Fulano Exemplo', 'Zelle — Beltrano Teste'));
});

test('lançado à mão e depois importado com data de alguns dias depois', () => {
  const a = tx({ date: '2026-12-12', desc: 'Coleta de lixo', amount: 76.04 });
  const b = tx({ date: '2026-12-15', desc: 'TRASH CO INC', amount: 76.04, source: 'extrato', createdAt: T0 + 9e6 });
  assert.equal(dupKind(a, b), 'manual');
  const far = tx({ date: '2026-12-20', desc: 'TRASH CO INC', amount: 76.04, source: 'extrato' });
  assert.equal(dupKind(a, far), null);
});

test('mesmo extrato importado duas vezes com a data mudada', () => {
  const a = tx({ date: '2026-11-03', desc: 'SHOP EXEMPLO 123', amount: 40, source: 'csv' });
  const b = tx({ date: '2026-11-04', desc: 'SHOP EXEMPLO', amount: 40, source: 'extrato', createdAt: T0 + 5e8 });
  assert.equal(dupKind(a, b), 'import');
});

test('cobrança em dobro no mesmo extrato: só acima do mínimo e sem referências diferentes', () => {
  const pix = (id) => tx({ id, date: '2026-11-17', desc: 'Pix — Clínica Exemplo', amount: 1000, currency: 'BRL', accountId: 'br', source: 'csv' });
  const toBase = (x) => (x.currency === 'BRL' ? x.amount / 5.3 : x.amount);
  assert.equal(dupKind(pix('p1'), pix('p2'), { toBase }), 'charge');
  const cafe = (id) => tx({ id, date: '2026-11-16', desc: 'VENDING EXEMPLO', amount: 3.15, source: 'csv' });
  assert.equal(dupKind(cafe('c1'), cafe('c2')), null);
  const tk1 = tx({ date: '2026-10-05', desc: 'AIRLINE 11112222333344445555 NY', amount: 487.8, source: 'extrato' });
  const tk2 = tx({ date: '2026-10-05', desc: 'AIRLINE 11112222333344446666 NY', amount: 487.8, source: 'extrato' });
  assert.equal(dupKind(tk1, tk2), null);
});

test('fica de fora: transferências, outra conta, outro valor, conta fixa de meses diferentes', () => {
  const base = { date: '2026-11-01', desc: 'X Y Z', amount: 50, source: 'csv' };
  assert.equal(dupKind(tx({ ...base, type: 'transfer' }), tx({ ...base, type: 'transfer' })), null);
  assert.equal(dupKind(tx(base), tx({ ...base, accountId: 'other' })), null);
  assert.equal(dupKind(tx(base), tx({ ...base, amount: 50.01 })), null);
  assert.equal(dupKind(tx({ ...base, recurringId: 'r', date: '2026-10-31', source: undefined }),
    tx({ ...base, recurringId: 'r', date: '2026-11-01', source: undefined })), null);
});

test('grupos, pares mantidos e ordem', () => {
  const a = tx({ id: 'a', date: '2026-11-17', desc: 'Pix — Loja', amount: 300, source: 'csv' });
  const b = tx({ id: 'b', date: '2026-11-17', desc: 'Pix — Loja', amount: 300, source: 'csv' });
  const c = tx({ id: 'c', date: '2026-12-12', desc: 'Lixo', amount: 76.04 });
  const d = tx({ id: 'd', date: '2026-12-14', desc: 'TRASH', amount: 76.04, source: 'extrato', createdAt: T0 + 1e9 });
  const groups = findDuplicates([a, b, c, d]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].txs.map((x) => x.id), ['c', 'd']);
  assert.equal(groups[0].kind, 'manual');
  assert.deepEqual(groups[1].pairs, [pairKey('a', 'b')]);
  const kept = new Set([pairKey('b', 'a')]);
  assert.equal(findDuplicates([a, b, c, d], { kept }).length, 1);
  // Três iguais viram um grupo só.
  const e = tx({ id: 'e', date: '2026-11-18', desc: 'Pix — Loja', amount: 300, source: 'csv' });
  const g3 = findDuplicates([a, b, e]);
  assert.equal(g3.length, 1);
  assert.equal(g3[0].txs.length, 3);
});

test('importação reconhece o lançamento feito à mão alguns dias antes', () => {
  const manual = tx({ date: '2026-12-12', desc: 'Lixo', amount: 76.04 });
  const imp = tx({ date: '2026-12-12', desc: 'Lixo', amount: 76.04, source: 'csv' });
  const row = { date: '2026-12-14', desc: 'TRASH CO', amount: 76.04, type: 'expense' };
  assert.equal(manualMatch(row, 'card', [manual])?.id, manual.id);
  assert.equal(manualMatch(row, 'card', [imp]), null);
  assert.equal(manualMatch(row, 'other', [manual]), null);
});
