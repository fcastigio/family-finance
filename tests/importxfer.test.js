import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyTransfer, matchCard, cardTerms } from '../js/importxfer.js';

const accounts = [
  { id: 'chk', name: 'Banco Exemplo', currency: 'USD' },
  { id: 'v', kind: 'card', name: 'Cartão Visa Exemplo', last4: '1234', inst: 'us-bofa' },
  { id: 'c1', kind: 'card', name: 'Capital One Exemplo', last4: '5555', inst: 'us-capitalone' },
  { id: 'ax', kind: 'card', name: 'American Express Exemplo', last4: '7777', inst: 'us-amex' },
  { id: 'az', kind: 'card', name: 'Amazon Store Exemplo', last4: '8888' },
];
const ctx = (transactions = []) => ({ accounts, transactions, payFrom: () => 'chk' });

test('pagamento de fatura no extrato do banco vira transferência para o cartão certo', () => {
  const cases = [
    ['Online Banking payment to CRD 1234 Confirmation# XYZ', 'v'],
    ['CAPITAL ONE DES:MOBILE PMT ID:123', 'c1'],
    ['AMEX EPAYMENT DES:ACH PMT', 'ax'],
    ['AMAZON CORP DES:SYF PAYMNT ID:9', 'az'],
  ];
  for (const [desc, card] of cases) {
    const r = classifyTransfer({ date: '2026-03-10', desc, amount: 100, type: 'expense' }, 'chk', ctx());
    assert.equal(r?.toId, card, desc);
    assert.equal(r.fromId, 'chk');
  }
});

test('compra comum não é confundida com pagamento de fatura', () => {
  for (const desc of ['AMAZON MARKETPLACE AMZN.COM', 'Zelle payment to Fulano', 'CAPITAL GRILLE NYC']) {
    assert.equal(classifyTransfer({ date: '2026-03-10', desc, amount: 50, type: 'expense' }, 'chk', ctx()), null, desc);
  }
  assert.equal(matchCard('AMAZON MARKETPLACE', accounts.filter((a) => a.kind)), null);
  assert.ok(cardTerms(accounts[2]).includes('capital one'));
});

test('extrato do cartão: "payment thank you" entra no cartão vindo da conta que paga; estorno não', () => {
  const r = classifyTransfer({ date: '2026-03-10', desc: 'PAYMENT - THANK YOU', amount: 100, type: 'income' }, 'v', ctx());
  assert.deepEqual([r.fromId, r.toId], ['chk', 'v']);
  assert.equal(classifyTransfer({ date: '2026-03-10', desc: 'REFUND STORE X', amount: 20, type: 'income' }, 'v', ctx()), null);
});

test('transferência recebida no banco entra na conta (não sai dela)', () => {
  const r = classifyTransfer({ date: '2026-03-10', desc: 'Online transfer from savings', amount: 500, type: 'income' }, 'chk', ctx());
  assert.deepEqual([r.fromId, r.toId], [null, 'chk']);
});

test('mesmo pagamento importado pelos dois extratos não duplica', () => {
  const prev = [{ type: 'transfer', date: '2026-03-10', amount: 100, accountId: 'chk', toAccountId: 'v' }];
  const r = classifyTransfer({ date: '2026-03-12', desc: 'PAYMENT - THANK YOU', amount: 100, type: 'income' }, 'v', ctx(prev));
  assert.equal(r.dup, true);
});

test('fatura sem compras no app (ou de outro cartão de nome parecido) continua despesa', () => {
  const c = { ...ctx(), billDue: (card) => (card.id === 'c1' ? 80 : 0) };
  const r = classifyTransfer({ date: '2026-03-10', desc: 'CAPITAL ONE DES:MOBILE PMT', amount: 111.36, type: 'expense' }, 'chk', c);
  assert.equal(r.untracked, true);
  const ok = classifyTransfer({ date: '2026-03-10', desc: 'CAPITAL ONE DES:MOBILE PMT', amount: 80, type: 'expense' }, 'chk', c);
  assert.equal(ok.toId, 'c1');
  const before = classifyTransfer({ date: '2026-03-10', desc: 'Online Banking payment to CRD 1234', amount: 900, type: 'expense' }, 'chk', c);
  assert.equal(before.untracked, true);
});
