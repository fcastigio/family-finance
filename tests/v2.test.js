import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate, mergeData, newHousehold, emptyData, CATEGORY_MIGRATION, CATEGORY_TEMPLATE, store, invStats } from '../js/store.js';
import { EN } from '../js/i18n-en.js';
import { t, setLang, catName, groupName } from '../js/i18n.js';
import { rateFromBRL, fxTable } from '../js/fx.js';

// Plano v1 (como foi criado na primeira versão do app).
const V1 = [
  ['Moradia', ['Aluguel / Hipoteca', 'Property tax & HOA', 'Seguro residencial', 'Manutenção da casa', 'Móveis & utilidades']],
  ['Contas da casa', ['Luz', 'Gás / Aquecimento', 'Água & esgoto', 'Internet & TV', 'Celular']],
  ['Alimentação', ['Mercado', 'Restaurantes', 'Delivery & café']],
  ['Transporte', ['Combustível', 'Seguro auto', 'Manutenção auto', 'Pedágio & estacionamento', 'Trem / Metro-North', 'Parcela do carro']],
  ['Filhos', ['Escola & material', 'Atividades & esportes', 'Babá & cuidado', 'Roupas das crianças', 'Brinquedos & livros']],
  ['Saúde', ['Plano de saúde & copays', 'Farmácia', 'Dentista & ótica']],
  ['Lazer & viagens', ['Passeios & lazer', 'Viagens', 'Hobbies']],
  ['Pessoal', ['Roupas', 'Cuidados pessoais', 'Presentes']],
  ['Serviços & assinaturas', ['Streaming & apps', 'Limpeza da casa', 'Jardinagem & neve']],
  ['Financeiro', ['Impostos', 'Tarifas bancárias', 'Remessas Brasil', 'Doações']],
  ['Poupança & investimentos', ['Aporte investimentos', 'Fundo da casa (entrada)', 'Reserva de emergência']],
  ['Outros', ['Outros gastos']],
  ['Receitas', ['Salário', 'Bônus', 'RSU / ações', 'Rendimentos', 'Reembolsos', 'Outras receitas']],
];
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function v1Data() {
  const d = emptyData();
  d.meta = { ...d.meta, people: [{ id: 'p1', name: 'A' }], updatedAt: 1 };
  let o = 0;
  for (const [g, names] of V1) for (const n of names) {
    const id = 'c-' + slug(n);
    d.categories[id] = { id, name: n, group: g, type: g === 'Receitas' ? 'income' : 'expense', budget: 0, order: o++, updatedAt: 1 };
  }
  return d;
}

test('todo id antigo da migração existia na v1 e aponta para um id da v2', () => {
  const v1 = v1Data();
  const v2ids = new Set(CATEGORY_TEMPLATE.map((r) => r[0]));
  for (const [oldId, newId] of Object.entries(CATEGORY_MIGRATION)) {
    assert.ok(v1.categories[oldId], `v1 não tem ${oldId}`);
    assert.ok(v2ids.has(newId), `v2 não tem ${newId}`);
  }
});

test('migração v1 → v2: remapeia lançamentos, soma orçamentos e é idempotente', () => {
  const d = v1Data();
  d.categories['c-luz'].budget = 200;
  d.categories['c-gas-aquecimento'].budget = 150;
  d.categories['c-agua-esgoto'].budget = 60;
  d.categories['c-restaurantes'].budget = 500;
  d.categories['c-delivery-cafe'].budget = 100;
  d.budgets['2026-12|c-luz'] = { id: '2026-12|c-luz', month: '2026-12', categoryId: 'c-luz', amount: 300, updatedAt: 1 };
  d.transactions.t1 = { id: 't1', categoryId: 'c-jardinagem-neve', amount: 80, date: '2026-12-01', updatedAt: 1 };
  d.transactions.t2 = { id: 't2', categoryId: 'c-mercado', amount: 50, date: '2026-12-01', updatedAt: 1 };
  d.recurring.r1 = { id: 'r1', categoryId: 'c-internet-tv', amount: 90, updatedAt: 1 };

  assert.equal(migrate(d, 1000), true);
  assert.equal(d.meta.catVersion, 2);
  assert.equal(d.transactions.t1.categoryId, 'c-servicos-manutencao');
  assert.equal(d.transactions.t2.categoryId, 'c-mercado');
  assert.equal(d.recurring.r1.categoryId, 'c-internet-celular');
  assert.equal(d.categories['c-contas-consumo'].budget, 410);
  assert.equal(d.categories['c-restaurantes'].budget, 600);
  assert.equal(d.categories['c-restaurantes'].name, 'Restaurantes & delivery');
  assert.equal(d.categories['c-servicos-manutencao'].group, 'Moradia');
  assert.equal(d.categories['c-luz'].deleted, true);
  assert.equal(d.budgets['2026-12|c-contas-consumo'].amount, 510); // 300 (ajuste) + 150 + 60
  assert.equal(d.budgets['2026-12|c-luz'].deleted, true);
  const live = Object.values(d.categories).filter((c) => !c.deleted);
  assert.equal(live.length, CATEGORY_TEMPLATE.length);
  assert.equal(migrate(d, 2000), false, 'segunda rodada não muda nada');
});

test('migração em dois aparelhos ao mesmo tempo converge', () => {
  const a = v1Data(); const b = structuredClone(a);
  a.transactions.x = { id: 'x', categoryId: 'c-celular', updatedAt: 5 };
  migrate(a, 1000); migrate(b, 1001);
  const m = mergeData(a, b).data;
  migrate(m, 1002);
  const live = Object.values(m.categories).filter((c) => !c.deleted);
  assert.equal(live.length, CATEGORY_TEMPLATE.length);
  assert.equal(m.transactions.x.categoryId, 'c-internet-celular');
});

test('lançamento antigo que chega depois da migração é corrigido', () => {
  const d = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  d.transactions.y = { id: 'y', categoryId: 'c-streaming-apps', updatedAt: 1 };
  assert.equal(migrate(d), true);
  assert.equal(d.transactions.y.categoryId, 'c-assinaturas');
});

test('plano novo: 30 despesas + 4 receitas; Serviços & manutenção em Moradia', () => {
  const d = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  const cats = Object.values(d.categories);
  assert.equal(cats.filter((c) => c.type === 'expense').length, 30);
  assert.equal(cats.filter((c) => c.type === 'income').length, 4);
  assert.equal(d.categories['c-servicos-manutencao'].group, 'Moradia');
  assert.equal(d.meta.catVersion, 2);
  assert.equal(migrate(d), false);
});

test('todas as chaves t(...) do app têm tradução', () => {
  const src = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const keys = new Set();
  for (const m of src.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/plural\([^,]+,\s*'([^']*)',\s*'([^']*)'\)/g)) { keys.add(m[1]); keys.add(m[2]); }
  for (const m of src.matchAll(/label: '([^']+)'/g)) keys.add(m[1]);
  const missing = [...keys].filter((k) => !(k in EN));
  assert.deepEqual(missing, []);
});

test('tradução de textos, categorias e grupos', () => {
  setLang('en');
  assert.equal(t('Lançamentos'), 'Transactions');
  assert.equal(t('Sobrou {v}', { v: '$10' }), '$10 left over');
  assert.equal(catName({ id: 'c-mercado', name: 'Mercado' }), 'Groceries');
  assert.equal(catName({ id: 'c-mercado', name: 'Supermercado' }), 'Supermercado');
  assert.equal(groupName('Moradia'), 'Housing');
  setLang('pt');
  assert.equal(catName({ id: 'c-mercado', name: 'Mercado' }), 'Mercado');
});

test('câmbio: converte PTAX (R$ por moeda) para "moeda por 1 USD"', () => {
  const brlPer = { BRL: 1, USD: 5.6934, EUR: 6.1 };
  assert.equal(rateFromBRL(brlPer, 'BRL', 'USD'), 5.6934);
  assert.equal(rateFromBRL(brlPer, 'EUR', 'USD'), Math.round((5.6934 / 6.1) * 1e6) / 1e6);
  assert.deepEqual(Object.keys(fxTable(brlPer, 'USD', ['USD', 'BRL', 'EUR'])), ['BRL', 'EUR']);
});

test('investimentos: rendimento no ano desconta aportes', () => {
  store.data = newHousehold({ household: 'F', people: [{ name: 'A' }] });
  store.device = { me: 'p1' };
  const y = new Date().getFullYear();
  store.data.investments.i1 = { id: 'i1', name: 'Corretora', currency: 'USD', class: 'stocks', updatedAt: 1 };
  const e = (id, date, value, flow = 0) => { store.data.invEntries[id] = { id, investmentId: 'i1', date, value, flow, fx: 1, updatedAt: 1 }; };
  e('e1', `${y - 1}-12-31`, 100000);
  e('e2', `${y}-03-31`, 112000, 5000);   // ganho 7.000
  e('e3', `${y}-06-30`, 115000, 0);      // ganho 3.000
  const st = invStats(store.data.investments.i1, y);
  assert.equal(st.value, 115000);
  assert.equal(st.ytdFlows, 5000);
  assert.equal(st.ytdGain, 10000);
  assert.ok(Math.abs(st.ytdPct - 10000 / 102500) < 1e-9);
  assert.equal(st.change, 3000);
});

test('fatura aberta: fechamento e vencimento', async () => {
  const { openStatement } = await import('../js/institutions.js');
  assert.deepEqual(openStatement(25, 5, '2026-12-05'), { start: '2026-11-26', end: '2026-12-25', due: '2027-01-05' });
  assert.deepEqual(openStatement(25, 5, '2026-12-28'), { start: '2026-12-26', end: '2027-01-25', due: '2027-02-05' });
  assert.deepEqual(openStatement(3, 15, '2026-02-10'), { start: '2026-02-04', end: '2026-03-03', due: '2026-03-15' });
  assert.deepEqual(openStatement(31, 10, '2026-02-10'), { start: '2026-02-01', end: '2026-02-28', due: '2026-03-10' });
  assert.equal(openStatement(0, 5, '2026-12-05'), null);
});

test('catálogo: top 10 EUA + top 10 Brasil, ids únicos, busca sem acento', async () => {
  const { INSTITUTIONS, searchInstitutions, initials } = await import('../js/institutions.js');
  assert.equal(new Set(INSTITUTIONS.map((i) => i.id)).size, INSTITUTIONS.length);
  assert.ok(INSTITUTIONS.filter((i) => i.country === 'US' && i.type === 'bank').length >= 10);
  assert.ok(INSTITUTIONS.filter((i) => i.country === 'BR').length >= 10);
  assert.equal(searchInstitutions('itau')[0].id, 'br-itau');
  assert.ok(searchInstitutions('santander').length === 2);
  assert.equal(initials('Bank of America'), 'BA');
  assert.equal(initials('Banco do Brasil'), 'BB');
});
