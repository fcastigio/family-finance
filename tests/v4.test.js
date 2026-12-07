import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { store, newHousehold, unitsTimeline, invStats, quoteKey as appKey, netWorthAt, recurringDueIn } from '../js/store.js';
import { parseCotahist, parseTesouro, parseCvm, unzipFirst, quoteKey as robotKey } from '../repo-dados/scripts/cotacoes.mjs';

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));

test('chave de cotação é igual no app e no robô', () => {
  for (const [m, s] of [['US', ' brk.b '], ['B3', 'petr4'], ['TD', 'Tesouro  IPCA+ 2035'], ['FUND', '00.017.024/0001-53'], ['CRYPTO', 'Bitcoin']]) {
    assert.equal(appKey(m, s), robotKey(m, s));
  }
  assert.equal(appKey('FUND', '00.017.024/0001-53'), 'FUND:00017024000153');
});

test('B3: lê o COTAHIST oficial (zip) — preço de fechamento à vista', () => {
  const txt = unzipFirst(fx('cotahist.zip')).toString('latin1');
  const q = parseCotahist(txt, new Set(['PETR4', 'BOVA11']));
  assert.deepEqual(q.PETR4, { price: 41.78, date: '2026-12-04' });
  assert.equal(q.BOVA11.price, 167.55); // ignora BOVA11Q (outro mercado)
});

test('Tesouro: PU de venda mais recente, por nome + ano ou data', () => {
  const { quotes, available } = parseTesouro(fx('td.csv').toString('latin1'));
  const q = quotes[robotKey('TD', 'Tesouro IPCA+ 2035')];
  assert.ok(q.price > 1000 && q.date >= '2026-01-01', JSON.stringify(q));
  assert.deepEqual(quotes[robotKey('TD', 'Tesouro IPCA+ 15/05/2035')], q);
  assert.ok(available.includes('Tesouro IPCA+ 2035'));
});

test('CVM: valor da cota mais recente pelo CNPJ', () => {
  const q = parseCvm(fx('cvm.csv').toString('latin1'), new Set(['00017024000153']));
  assert.ok(q['00017024000153'].price > 40);
  assert.match(q['00017024000153'].date, /^2026-12-0\d$/);
});

test('posição por quantidade: preço médio, venda, cotação, rendimento', () => {
  store.data = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  store.device = { me: 'p1' };
  const y = new Date().getFullYear();
  const inv = { id: 'v', name: 'VOO', mode: 'units', market: 'US', symbol: 'VOO', currency: 'USD', updatedAt: 1 };
  store.data.investments.v = inv;
  const add = (id, e) => { store.data.invEntries[id] = { id, investmentId: 'v', fx: 1, updatedAt: 1, ...e }; };
  add('t1', { kind: 'trade', side: 'buy', date: `${y - 1}-06-01`, qty: 10, price: 500, fees: 0 });
  add('p0', { kind: 'price', date: `${y - 1}-12-31`, price: 550 });
  add('t2', { kind: 'trade', side: 'buy', date: `${y}-02-01`, qty: 10, price: 600, fees: 10 });
  add('t3', { kind: 'trade', side: 'sell', date: `${y}-03-01`, qty: 5, price: 620, fees: 5 });
  add('p1', { kind: 'price', date: `${y}-06-30`, price: 650 });
  const pos = unitsTimeline(inv);
  assert.equal(pos.qty, 15);
  // custo: 5000 + 6010 = 11010 → médio 550,50; venda de 5 tira 2752,50 → 8257,50
  assert.equal(pos.cost, 8257.5);
  assert.equal(pos.realized, round(5 * 620 - 5 - 5 * 550.5));
  assert.equal(pos.price, 650);
  const st = invStats(inv, y);
  assert.equal(st.value, 9750);
  // base 31/12: 5500. Aportes: +6010 −3095 = 2915. Ganho = 9750 − 5500 − 2915 = 1335
  assert.equal(st.ytdFlows, 2915);
  assert.equal(st.ytdGain, 1335);
  assert.equal(netWorthAt(`${y}-06`, false), 9750);
});
const round = (n) => Math.round(n * 100) / 100;

test('posição inicial (custo) não substitui a cotação de mercado, mesmo com data posterior', () => {
  store.data = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  store.device = { me: 'p1' };
  const inv = { id: 'g', name: 'Alphabet', mode: 'units', market: 'US', symbol: 'GOOGL', currency: 'USD', updatedAt: 1 };
  store.data.investments.g = inv;
  store.data.invEntries.o = { id: 'o', investmentId: 'g', kind: 'trade', side: 'buy', date: '2026-12-05', qty: 12, price: 144.16, note: 'Opening position', fx: 1, updatedAt: 1 };
  store.data.invEntries.q = { id: 'q', investmentId: 'g', kind: 'price', date: '2026-12-04', price: 312.5, source: 'Nasdaq · fechamento', fx: 1, updatedAt: 1 };
  const pos = unitsTimeline(inv);
  assert.equal(pos.price, 312.5);
  assert.equal(pos.cost, 1729.92);
  assert.equal(invStats(inv, 2026).value, 3750);
  // Uma compra normal posterior continua valendo como preço (é uma transação real de mercado).
  store.data.invEntries.b = { id: 'b', investmentId: 'g', kind: 'trade', side: 'buy', date: '2026-12-08', qty: 1, price: 320, fx: 1, updatedAt: 1 };
  assert.equal(unitsTimeline(inv).price, 320);
});

test('registro excluído pode ser recriado com o mesmo id (cotação mensal, ajuste de orçamento)', () => {
  store.data = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  store.device = { me: 'p1' };
  store.saveData = () => {}; store.saveDevice = () => {}; store.emit = () => {};
  store.upsert('invEntries', { id: 'px|g|2026-12', investmentId: 'g', kind: 'price', date: '2026-12-04', price: 285.39 });
  store.remove('invEntries', 'px|g|2026-12');
  assert.equal(store.get('invEntries', 'px|g|2026-12'), null);
  const tomb = store.data.invEntries['px|g|2026-12'].updatedAt;
  store.upsertMany('invEntries', [{ id: 'px|g|2026-12', investmentId: 'g', kind: 'price', date: '2026-12-04', price: 285.39 }]);
  const back = store.get('invEntries', 'px|g|2026-12');
  assert.ok(back && back.price === 285.39 && !('deleted' in back));
  assert.ok(back.updatedAt > tomb, 'precisa vencer a lápide na mesclagem');
  store.upsert('budgets', { id: '2026-12|c-mercado', month: '2026-12', categoryId: 'c-mercado', amount: 500 });
  store.remove('budgets', '2026-12|c-mercado');
  store.upsert('budgets', { id: '2026-12|c-mercado', month: '2026-12', categoryId: 'c-mercado', amount: 650 });
  assert.equal(store.get('budgets', '2026-12|c-mercado').amount, 650);
});

test('CSV de lançamentos com colunas Categoria e Observações', async () => {
  const { parseCSV, guessMapping, rowsToTx } = await import('../js/csv.js');
  const rows = parseCSV('Data,Descrição,Valor,Categoria,Observações\n2026-11-02,Stop & Shop,-138.55,Mercado,\n2026-11-16,Empresa Exemplo,2500,Reembolsos & outras,reembolso de despesas\n');
  const map = guessMapping(rows[0], rows.slice(1));
  const tx = rowsToTx(rows.slice(1), map);
  assert.equal(tx[0].catName, 'Mercado');
  assert.equal(tx[1].type, 'income');
  assert.equal(tx[1].notes, 'reembolso de despesas');
});

test('importador de investimentos: export da Merrill e planilha padrão', async () => {
  const { parseInvestmentsCsv, similarity } = await import('../js/invimport.js');
  const merrill = 'Exported on: 12/05/2026 11:53 PM ET,,,\n,,,\nSelected account(s): CMA-Edge 00X-00000,,,\n,,,\nPositions,Quantity,Price,Day\'s price change ($),Day\'s price change (%),Value,Day\'s value change ($),Unrealized gain/loss ($),Unrealized gain/loss (%),Cost basis,Last updated price\n900000001 ML DIRECT DEPOSIT PROGRM,"50,000",$1.00 ,$0.00 ,0.00%,"$50,000.00 ",$0.00 ,--,--,--,12/4/2026\nBRKB BERKSHIRE HATHAWAYINC DEL CL B NEW,10,$500.00 ,$0.00 ,0.00%,"$5,000.00 ",$0.00 ,"$1,000.00 ",25.00%,"$4,000.00 ",12/4/2026\nPEP PEPSICO INC,2,$150.00 ,$0.00 ,0.00%,$300.00 ,$0.00 ,($20.00),-6.25%,$320.00 ,12/4/2026\nTotal,,,,,"$55,300.00 ",,,,,\n';
  const m = parseInvestmentsCsv(merrill);
  assert.equal(m.format, 'merrill');
  assert.deepEqual(m.rows.map((r) => [r.kind, r.symbol || r.name, r.qty ?? r.balance]), [['balance', 'ML Direct Deposit Progrm', 50000], ['units', 'BRK.B', 10], ['units', 'PEP', 2]]);
  assert.equal(m.rows[1].cost, 4000);
  assert.equal(m.rows[1].date, '2026-12-04');
  assert.ok(similarity('ML Direct Deposit Program', m.rows[0].name) > 0.85);
  const std = parseInvestmentsCsv('Nome,Código,Mercado,Quantidade,Custo total,Data,Instituição,Classe,Moeda,Titular,Saldo\nPetrobras,PETR4,B3,800,29200,31/12/2025,XP,Ações,BRL,Família,\n401(k),,,,,30/11/2026,Fidelity,Previdência,USD,Pessoa A,100000\n');
  assert.equal(std.rows[0].kind, 'units');
  assert.equal(std.rows[0].date, '2025-12-31');
  assert.equal(std.rows[1].kind, 'balance');
  assert.equal(std.rows[1].cls, 'pension');
  assert.equal(std.rows[1].balance, 100000);
});

test('importação: várias linhas de saldo do mesmo investimento viram histórico', async () => {
  const { parseInvestmentsCsv } = await import('../js/invimport.js');
  const csv = 'Nome,Tipo,Data,Instituição,Classe,Moeda,Saldo\nFGTS,Saldo,2026-09-30,Caixa,Previdência,BRL,100\nFGTS,Saldo,2026-08-31,Caixa,Previdência,BRL,90\nAvenue,Saldo,2026-01-31,Avenue,Ações,BRL,50\nAvenue,Saldo,2026-02-28,Avenue,Ações,BRL,0\nItaú,Saldo,2026-09-30,Itaú,Caixa,BRL,1000\n';
  const { rows } = parseInvestmentsCsv(csv);
  assert.equal(rows.length, 3);
  const f = rows.find((r) => r.name === 'FGTS');
  assert.deepEqual(f.history.map((h) => h.date), ['2026-08-31', '2026-09-30']);
  assert.equal(f.balance, 100);
  assert.equal(rows.find((r) => r.name === 'Avenue').balance, 0);
  assert.equal(rows.find((r) => r.name === 'Itaú').history, undefined);
});

test('contas fixas: lançamento importado (sem recurringId) conta como lançado, pelo par mais próximo', () => {
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  const base = { type: 'expense', categoryId: 'c-internet-celular', accountId: 'a1', currency: 'USD', day: 5 };
  store.upsert('recurring', { ...base, id: 'r-cel', desc: 'Operadora celular', amount: 100, variable: true });
  store.upsert('recurring', { ...base, id: 'r-fios', desc: 'Operadora internet', amount: 70 });
  const tx = (id, amount, extra = {}) => ({ id, date: '2026-11-20', type: 'expense', categoryId: 'c-internet-celular', accountId: 'a1', currency: 'USD', fx: 1, amount, desc: 'OPERADORA', ...extra });
  store.upsert('transactions', tx('t1', 98.40));
  store.upsert('transactions', tx('t2', 70));
  store.upsert('transactions', tx('t3', 50, { categoryId: 'c-mercado' }));
  const due = Object.fromEntries(recurringDueIn('2026-11').map((d) => [d.rec.id, d.posted?.id || null]));
  assert.deepEqual(due, { 'r-cel': 't1', 'r-fios': 't2' });
  assert.ok(recurringDueIn('2026-12').every((d) => !d.posted));
});

test('categorias: nome em inglês salvo, plano padrão e dicionário', async () => {
  const { setLang, catName, catHint } = await import('../js/i18n.js');
  setLang('en');
  assert.equal(catName({ id: 'x1', name: 'Seguro de vida', hint: 'seguro de vida' }), 'Life insurance');
  assert.equal(catHint({ id: 'x1', name: 'Seguro de vida', hint: 'seguro de vida' }), 'life insurance');
  assert.equal(catName({ id: 'x2', name: 'Pets', nameEn: 'Pet care' }), 'Pet care');
  assert.equal(catName({ id: 'x3', name: 'Coisa própria' }), 'Coisa própria');
  assert.equal(catName({ id: 'c-mercado', name: 'Mercado' }), 'Groceries');
  setLang('pt');
  assert.equal(catName({ id: 'x2', name: 'Pets', nameEn: 'Pet care' }), 'Pets');
  assert.equal(catHint({ id: 'c-mercado', name: 'Mercado' }).length > 0, true);
});

test('regras de categoria: texto contido na descrição, o mais longo vence', async () => {
  const { ruleFor, ruleKey, guessCategory } = await import('../js/store.js');
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  store.upsert('rules', { id: 'r1', match: 'costco', categoryId: 'c-mercado', type: 'expense' });
  store.upsert('rules', { id: 'r2', match: 'costco gas', categoryId: 'c-combustivel', type: 'expense' });
  assert.equal(ruleFor('COSTCO WHSE #0326 PORT', 'expense').id, 'r1');
  assert.equal(guessCategory('COSTCO GAS #0326', 'expense'), 'c-combustivel');
  assert.equal(ruleFor('COSTCO WHSE', 'income'), null);
  assert.equal(ruleKey('Zelle — Maria Exemplo 12/01'), 'maria exemplo');
  assert.equal(ruleKey('COSTCO WHSE #0326 PORT CHESTER'), 'costco whse');
});

test('transferência: não entra em receita, despesa nem poupança do mês', async () => {
  const { monthSummary } = await import('../js/store.js');
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  const base = { date: '2026-11-10', currency: 'USD', fx: 1, accountId: 'a1' };
  store.upsert('transactions', { ...base, id: 't1', type: 'expense', categoryId: 'c-mercado', amount: 100, desc: 'Mercado' });
  store.upsert('transactions', { ...base, id: 't2', type: 'income', categoryId: 'c-salario', amount: 1000, desc: 'Salário' });
  store.upsert('transactions', { ...base, id: 't3', type: 'transfer', toAccountId: 'a2', amount: 700, desc: 'Pagamento fatura' });
  const s = monthSummary('2026-11');
  assert.equal(s.income, 1000);
  assert.equal(s.expense, 100);
  assert.equal(s.savings, 0);
  assert.equal(s.net, 900);
  assert.equal(s.byCat.undefined, undefined);
});

test('remessa internacional: custo do câmbio contra a PTAX do dia', async () => {
  const { fxTransferCost } = await import('../js/store.js');
  // R$ 100.000 enviados, US$ 19.500 recebidos, PTAX 5,00 (R$ por US$; base USD): pela PTAX custariam R$ 97.500
  const c = fxTransferCost({ amount: 100000, fx: 5, toAmount: 19500, toFx: 1 });
  assert.equal(c.cost, 2500);
  assert.equal(Math.round(c.costBase * 100) / 100, 500);
  assert.equal(c.rate.toFixed(4), '5.1282');
  assert.equal((c.spread * 100).toFixed(2), '2.56');
  assert.equal(fxTransferCost({ amount: 100, fx: 5, toAmount: 0, toFx: 1 }), null);
});

test('saldo da conta: saldo inicial + movimentos depois da data; transferências; spread não mexe no saldo', async () => {
  const { accountBalance } = await import('../js/store.js');
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  store.upsert('accounts', { id: 'br', name: 'BR', currency: 'BRL', openingDate: '2026-10-01', openingBalance: 1000 });
  store.upsert('accounts', { id: 'us', name: 'US', currency: 'USD', openingDate: '2026-10-01', openingBalance: 50 });
  store.upsert('accounts', { id: 'cc', name: 'Cartão', kind: 'card', currency: 'USD', openingDate: '2026-10-01', openingBalance: -200 });
  store.upsert('accounts', { id: 'x', name: 'Sem saldo', currency: 'USD' });
  const tx = (id, o) => store.upsert('transactions', { id, date: '2026-10-05', currency: 'BRL', fx: 5, ...o });
  tx('a', { type: 'income', amount: 500, accountId: 'br', categoryId: 'c-salario' });
  tx('b', { type: 'expense', amount: 100, accountId: 'br', categoryId: 'c-mercado' });
  tx('old', { type: 'expense', amount: 999, accountId: 'br', categoryId: 'c-mercado', date: '2026-10-01' }); // no dia do saldo: já está nele
  tx('r', { type: 'transfer', amount: 1000, accountId: 'br', toAccountId: 'us', toAmount: 190, toCurrency: 'USD', toFx: 1 });
  tx('r-iof', { type: 'expense', amount: 11, accountId: 'br', categoryId: 'c-cambio-iof', linkedTo: 'r', linkKind: 'iof' });
  tx('r-fx', { type: 'expense', amount: 50, accountId: 'br', categoryId: 'c-cambio-iof', linkedTo: 'r', linkKind: 'fx' });
  tx('c1', { type: 'expense', amount: 30, currency: 'USD', fx: 1, accountId: 'cc', categoryId: 'c-mercado' });
  tx('c2', { type: 'transfer', amount: 200, currency: 'USD', fx: 1, accountId: 'us', toAccountId: 'cc' });
  assert.equal(accountBalance(store.get('accounts', 'br'), '2026-12-31').balance, 1000 + 500 - 100 - 1000 - 11);
  assert.equal(accountBalance(store.get('accounts', 'us'), '2026-12-31').balance, 50 + 190 - 200);
  assert.equal(accountBalance(store.get('accounts', 'cc'), '2026-12-31').balance, -200 - 30 + 200);
  assert.equal(accountBalance(store.get('accounts', 'br'), '2026-10-04').balance, 1000);
  assert.equal(accountBalance(store.get('accounts', 'x')), null);
});

test('patrimônio: contas marcadas somam a partir da data; a composição fecha com o total', async () => {
  const { netWorthAt, netWorthBreakdown } = await import('../js/store.js');
  const { todayISO } = await import('../js/util.js');
  store.data = newHousehold({ household: 'T', people: [{ name: 'A' }] });
  const today = todayISO(), mk = today.slice(0, 7);
  store.upsert('investments', { id: 'i1', name: 'Fundo', currency: 'USD', class: 'funds', mode: 'balance' });
  store.upsert('invEntries', { id: 'e1', investmentId: 'i1', date: '2026-01-31', value: 1000, kind: 'balance' });
  store.upsert('accounts', { id: 'a1', name: 'Conta', currency: 'USD', openingDate: '2026-01-01', openingBalance: 300 });
  store.upsert('accounts', { id: 'a2', name: 'Cartão', kind: 'card', currency: 'USD', openingDate: '2026-01-01', openingBalance: -100 });
  store.upsert('accounts', { id: 'a3', name: 'Sem saldo', currency: 'USD' });
  store.upsert('accounts', { id: 'a4', name: 'Depois', currency: 'USD', openingBalance: 50, openingDate: '2099-01-01' });
  assert.equal(netWorthAt(mk, true), 1000 + 300 - 100);
  const nb = netWorthBreakdown();
  assert.equal(nb.total, netWorthAt(mk, true));
  assert.deepEqual(nb.accounts.filter((r) => ['a1', 'a2', 'a3', 'a4'].includes(r.acc.id)).map((r) => r.status), ['in', 'in', 'noOpening', 'later']);
  assert.equal(netWorthAt('2025-12', false), 0);
});
