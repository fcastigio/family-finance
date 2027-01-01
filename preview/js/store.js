// Modelo de dados, persistência local, mesclagem entre aparelhos e cálculos.
//
// Cada registro tem `id` e `updatedAt`. Exclusões viram "lápide" (deleted:true),
// para que a exclusão também se propague. Na sincronização, para cada id vence a
// versão com `updatedAt` mais recente — assim duas pessoas podem lançar ao mesmo
// tempo, em aparelhos diferentes, sem perder nada.

import { uid, monthOf, todayISO, round2, normDesc } from './util.js';

export const SCHEMA = 1;
export const CAT_VERSION = 2;
export const COLLECTIONS = ['categories', 'accounts', 'transactions', 'budgets', 'recurring', 'goals', 'investments', 'invEntries', 'rules',
  'paystubs', 'taxDocs', 'taxYears', 'dupMarks'];
const LS_DATA = 'ff.data.v1';
const LS_DEVICE = 'ff.device.v1';

export const CURRENCIES = {
  USD: { symbol: 'US$' },
  BRL: { symbol: 'R$' },
  EUR: { symbol: '€' },
};

// =====================================================================
// Plano de categorias (v2) — ids fixos; nomes em PT e EN; dica do que entra.
// =====================================================================
export const GROUPS = {
  housing: { pt: 'Moradia', en: 'Housing', icon: '🏠' },
  food: { pt: 'Alimentação', en: 'Food', icon: '🛒' },
  transport: { pt: 'Transporte', en: 'Transportation', icon: '🚗' },
  kids: { pt: 'Filhos', en: 'Kids', icon: '🎒' },
  health: { pt: 'Saúde', en: 'Health', icon: '🩺' },
  leisure: { pt: 'Lazer & viagens', en: 'Leisure & travel', icon: '✈️' },
  personal: { pt: 'Pessoal', en: 'Personal', icon: '👕' },
  financial: { pt: 'Financeiro', en: 'Financial', icon: '🧾' },
  savings: { pt: 'Poupança & investimentos', en: 'Savings & investments', icon: '🏦' },
  other: { pt: 'Outros', en: 'Other', icon: '📦' },
  income: { pt: 'Receitas', en: 'Income', icon: '💵' },
};
// Grupos da versão anterior (só para tradução de dados antigos).
export const LEGACY_GROUPS = {
  'Contas da casa': 'Utilities',
  'Serviços & assinaturas': 'Services & subscriptions',
};

// [id, grupo, ícone, nome PT, nome EN, dica PT, dica EN]
export const CATEGORY_TEMPLATE = [
  ['c-aluguel-hipoteca', 'housing', '🏠', 'Aluguel / Hipoteca', 'Rent / Mortgage', 'aluguel, parcela do financiamento', 'rent, mortgage payment'],
  ['c-impostos-seguro-casa', 'housing', '🏛️', 'Property tax, HOA & seguro', 'Property tax, HOA & insurance', 'imposto do imóvel, condomínio/HOA, seguro residencial', 'property tax, HOA, homeowners insurance'],
  ['c-contas-consumo', 'housing', '💡', 'Luz, gás & água', 'Electric, gas & water', 'energia, aquecimento, água & esgoto', 'electricity, heating, water & sewer'],
  ['c-internet-celular', 'housing', '📶', 'Internet, TV & celular', 'Internet, TV & phone', 'internet, TV, planos de celular', 'internet, TV, cell plans'],
  ['c-servicos-manutencao', 'housing', '🔧', 'Serviços & manutenção', 'Services & maintenance', 'limpeza, jardim, neve, reparos, dedetização', 'cleaning, lawn, snow, repairs, pest control'],
  ['c-moveis-utilidades', 'housing', '🛋️', 'Móveis & utilidades', 'Furniture & household', 'móveis, eletrodomésticos, itens para a casa', 'furniture, appliances, household items'],
  ['c-mercado', 'food', '🛒', 'Mercado', 'Groceries', 'supermercado, atacado, feira', 'supermarket, warehouse club, farmers market'],
  ['c-restaurantes', 'food', '🍽️', 'Restaurantes & delivery', 'Dining & delivery', 'restaurantes, delivery, café', 'restaurants, takeout, coffee'],
  ['c-combustivel', 'transport', '⛽', 'Combustível', 'Fuel', 'gasolina, recarga elétrica', 'gas, EV charging'],
  ['c-carro', 'transport', '🚗', 'Carro: parcela, seguro & manutenção', 'Car: payment, insurance & upkeep', 'financiamento/leasing, seguro, oficina, registro', 'loan/lease, insurance, service, registration'],
  ['c-pedagio-trem', 'transport', '🚆', 'Trem, pedágio & estacionamento', 'Train, tolls & parking', 'trem, metrô, pedágio, estacionamento, app de transporte', 'train, subway, tolls, parking, rideshare'],
  ['c-escola-material', 'kids', '🎒', 'Escola & material', 'School & supplies', 'mensalidade, material, excursões', 'tuition, supplies, field trips'],
  ['c-atividades-esportes', 'kids', '⚽', 'Atividades & esportes', 'Activities & sports', 'natação, esportes, cursos, acampamentos', 'swimming, sports, classes, camps'],
  ['c-cuidados-criancas', 'kids', '🧸', 'Babá, roupas & brinquedos', 'Childcare, clothes & toys', 'babá, roupas, brinquedos, livros', 'babysitter, clothes, toys, books'],
  ['c-plano-consultas', 'health', '🩺', 'Plano, consultas & dentista', 'Insurance, doctors & dental', 'prêmio, copays, dentista, ótica', 'premiums, copays, dental, vision'],
  ['c-farmacia', 'health', '💊', 'Farmácia', 'Pharmacy', 'remédios e itens de farmácia', 'prescriptions and drugstore items'],
  ['c-passeios-lazer', 'leisure', '🎟️', 'Passeios & lazer', 'Outings & fun', 'passeios, cinema, parques, eventos', 'outings, movies, parks, events'],
  ['c-viagens', 'leisure', '✈️', 'Viagens', 'Travel', 'passagens, hotéis, aluguel de carro', 'flights, hotels, car rental'],
  ['c-hobbies', 'leisure', '🎮', 'Hobbies', 'Hobbies', 'equipamentos e materiais de hobbies', 'hobby gear and supplies'],
  ['c-roupas-cuidados', 'personal', '👕', 'Roupas & cuidados pessoais', 'Clothing & personal care', 'roupas, cabelo, cosméticos', 'clothes, hair, cosmetics'],
  ['c-assinaturas', 'personal', '📺', 'Assinaturas & apps', 'Subscriptions & apps', 'streaming, apps, clubes', 'streaming, apps, memberships'],
  ['c-presentes-doacoes', 'personal', '🎁', 'Presentes & doações', 'Gifts & donations', 'presentes, doações, caridade', 'gifts, donations, charity'],
  ['c-impostos', 'financial', '🧾', 'Impostos & contador', 'Taxes & accountant', 'imposto de renda (EUA/Brasil), contador', 'income taxes (US/Brazil), tax preparer'],
  ['c-tarifas-juros', 'financial', '🏦', 'Tarifas & juros', 'Fees & interest', 'tarifas bancárias, anuidades, juros', 'bank fees, card fees, interest'],
  ['c-cambio-iof', 'financial', '💱', 'Câmbio & IOF', 'FX & IOF', 'IOF, spread do câmbio e tarifas de remessas internacionais', 'IOF tax, FX spread and wire fees on international transfers'],
  ['c-remessas-brasil', 'financial', '🇧🇷', 'Remessas Brasil', 'Transfers to Brazil', 'envios de dinheiro para o Brasil', 'money sent to Brazil'],
  ['c-aporte-investimentos', 'savings', '📈', 'Aporte investimentos', 'Investment contributions', 'aportes em corretora, 401(k), IRA', 'brokerage, 401(k), IRA contributions'],
  ['c-fundo-da-casa-entrada', 'savings', '🔑', 'Fundo da casa (entrada)', 'House fund (down payment)', 'reserva para a entrada do imóvel', 'saving for the down payment'],
  ['c-reserva-de-emergencia', 'savings', '🛟', 'Reserva de emergência', 'Emergency fund', 'colchão de segurança', 'safety cushion'],
  ['c-outros-gastos', 'other', '📦', 'Outros gastos', 'Other expenses', 'o que não se encaixa acima', 'anything else'],
  ['c-salario', 'income', '💼', 'Salário', 'Salary', 'salário líquido', 'net paycheck'],
  ['c-bonus-rsu', 'income', '🎯', 'Bônus & RSU', 'Bonus & RSU', 'bônus anual, venda de ações da empresa', 'annual bonus, company stock sales'],
  ['c-rendimentos', 'income', '💹', 'Rendimentos', 'Investment income', 'juros, dividendos', 'interest, dividends'],
  ['c-outras-receitas', 'income', '↩️', 'Reembolsos & outras', 'Refunds & other', 'reembolsos, vendas, outras entradas', 'refunds, sales, other income'],
];
export const CATEGORY_INFO = Object.fromEntries(CATEGORY_TEMPLATE.map(
  ([id, g, icon, pt, en, hpt, hen]) => [id, { id, g, icon, pt, en, hpt, hen }]));

// Categorias da versão 1 → categoria da versão 2.
export const CATEGORY_MIGRATION = {
  'c-property-tax-hoa': 'c-impostos-seguro-casa', 'c-seguro-residencial': 'c-impostos-seguro-casa',
  'c-luz': 'c-contas-consumo', 'c-gas-aquecimento': 'c-contas-consumo', 'c-agua-esgoto': 'c-contas-consumo',
  'c-internet-tv': 'c-internet-celular', 'c-celular': 'c-internet-celular',
  'c-manutencao-da-casa': 'c-servicos-manutencao', 'c-limpeza-da-casa': 'c-servicos-manutencao', 'c-jardinagem-neve': 'c-servicos-manutencao',
  'c-delivery-cafe': 'c-restaurantes',
  'c-seguro-auto': 'c-carro', 'c-manutencao-auto': 'c-carro', 'c-parcela-do-carro': 'c-carro',
  'c-pedagio-estacionamento': 'c-pedagio-trem', 'c-trem-metro-north': 'c-pedagio-trem',
  'c-baba-cuidado': 'c-cuidados-criancas', 'c-roupas-das-criancas': 'c-cuidados-criancas', 'c-brinquedos-livros': 'c-cuidados-criancas',
  'c-plano-de-saude-copays': 'c-plano-consultas', 'c-dentista-otica': 'c-plano-consultas',
  'c-roupas': 'c-roupas-cuidados', 'c-cuidados-pessoais': 'c-roupas-cuidados',
  'c-streaming-apps': 'c-assinaturas',
  'c-presentes': 'c-presentes-doacoes', 'c-doacoes': 'c-presentes-doacoes',
  'c-tarifas-bancarias': 'c-tarifas-juros',
  'c-bonus': 'c-bonus-rsu', 'c-rsu-acoes': 'c-bonus-rsu',
  'c-reembolsos': 'c-outras-receitas',
};
// Nomes padrão da v1 dos ids mantidos (para saber se o usuário renomeou).
const V1_NAMES = {
  'c-restaurantes': 'Restaurantes', 'c-impostos': 'Impostos', 'c-outras-receitas': 'Outras receitas',
};

function templateCategory(row, order, now) {
  const [id, g, icon, pt] = row;
  return {
    id, name: pt, group: GROUPS[g].pt, type: g === 'income' ? 'income' : 'expense', icon,
    budget: 0, savings: g === 'savings', order, updatedAt: now,
  };
}

/** Cria uma categoria do plano padrão que ainda não existe neste controle (ex.: Câmbio & IOF). */
export function ensureTemplateCategory(id) {
  const live = store.get('categories', id);
  if (live) return live;
  const i = CATEGORY_TEMPLATE.findIndex((r) => r[0] === id);
  if (i < 0) return null;
  const near = store.get('categories', CATEGORY_TEMPLATE[i - 1]?.[0]);
  const c = templateCategory(CATEGORY_TEMPLATE[i], near ? (near.order ?? i) + 0.5 : i, Date.now());
  store.upsert('categories', c);
  return c;
}

/**
 * Custo de uma transferência entre moedas, comparando com a cotação oficial do dia.
 * fx = unidades da moeda por 1 da moeda base (como em todo o app).
 * Devolve o custo na moeda de origem e na base, a taxa efetiva e o spread.
 */
export function fxTransferCost({ amount, fx, toAmount, toFx }) {
  if (!(amount > 0) || !(toAmount > 0) || !(fx > 0) || !(toFx > 0)) return null;
  const fair = toAmount * (fx / toFx);           // quanto o valor recebido custaria pela cotação oficial, na moeda de origem
  const cost = round2(amount - fair);
  return {
    cost, costBase: round2(cost / fx),
    rate: amount / toAmount,                       // origem por 1 da moeda recebida (ex.: R$ por US$)
    official: fx / toFx,
    spread: amount / fair - 1,
  };
}

export function defaultCategories(now = Date.now()) {
  const out = {};
  CATEGORY_TEMPLATE.forEach((row, i) => { out[row[0]] = templateCategory(row, i, now); });
  return out;
}

export function defaultAccounts(now = Date.now()) {
  const list = [
    ['a-conta-corrente', 'Conta corrente', 'USD', '🏦'], ['a-cartao-de-credito', 'Cartão de crédito', 'USD', '💳'],
    ['a-dinheiro', 'Dinheiro', 'USD', '💵'], ['a-conta-no-brasil', 'Conta no Brasil', 'BRL', '🇧🇷'],
  ];
  const out = {};
  list.forEach(([id, name, currency, icon], i) => { out[id] = { id, name, currency, icon, order: i, updatedAt: now }; });
  return out;
}

export function emptyData() {
  return {
    schema: SCHEMA,
    meta: {
      updatedAt: 0,
      household: 'Nossa família',
      baseCurrency: 'USD',
      people: [],
      fx: { BRL: 5.40, EUR: 0.92 }, // unidades da moeda por 1 unidade da moeda-base
      fxAuto: true,
      createdAt: Date.now(),
    },
    categories: {}, accounts: {}, transactions: {}, budgets: {}, recurring: {}, goals: {}, investments: {}, invEntries: {}, rules: {},
    paystubs: {}, taxDocs: {}, taxYears: {}, dupMarks: {},
  };
}

export function newHousehold({ household, people, baseCurrency = 'USD', fxBRL = 5.4 }) {
  const now = Date.now();
  const d = emptyData();
  d.meta = {
    ...d.meta, updatedAt: now, household: household || 'Nossa família', baseCurrency, catVersion: CAT_VERSION,
    people: people.filter((p) => p.name).map((p, i) => ({ id: 'p' + (i + 1), name: p.name.trim() })),
    fx: { ...d.meta.fx, BRL: fxBRL },
  };
  d.categories = defaultCategories(now);
  d.accounts = defaultAccounts(now);
  return d;
}

/** Garante que um objeto vindo do GitHub/arquivo tenha todas as coleções. */
export function normalize(raw) {
  const d = emptyData();
  if (!raw || typeof raw !== 'object') return d;
  d.meta = { ...d.meta, ...(raw.meta || {}) };
  for (const c of COLLECTIONS) d[c] = raw[c] && typeof raw[c] === 'object' ? { ...raw[c] } : {};
  return d;
}

/**
 * Migra o plano de categorias v1 → v2 (idempotente; seguro em dois aparelhos ao
 * mesmo tempo porque os ids e os valores resultantes são determinísticos).
 * Também corrige, a qualquer momento, lançamentos que ainda apontem para ids antigos
 * (ex.: feitos num aparelho com a versão antiga em cache). Retorna true se mudou algo.
 */
export function migrate(data, now = Date.now()) {
  let changed = false;
  const live = (r) => r && !r.deleted;

  if ((data.meta.catVersion || 1) < CAT_VERSION && Object.keys(data.categories).length) {
    const cats = data.categories;
    // Orçamento padrão: soma dos antigos que foram fundidos.
    const sumDefault = {};
    for (const [oldId, newId] of Object.entries(CATEGORY_MIGRATION)) {
      if (live(cats[oldId])) sumDefault[newId] = (sumDefault[newId] || 0) + (Number(cats[oldId].budget) || 0);
    }
    // Ajustes mensais: para cada mês com ajuste em alguma das fontes, soma (ajuste ou padrão) de todas as fontes.
    const sourcesOf = {};
    for (const [oldId, newId] of Object.entries(CATEGORY_MIGRATION)) (sourcesOf[newId] ||= []).push(oldId);
    for (const id of Object.keys(sourcesOf)) if (live(cats[id])) sourcesOf[id].push(id);
    const newBudgets = {};
    for (const b of Object.values(data.budgets)) {
      if (!live(b)) continue;
      const target = CATEGORY_MIGRATION[b.categoryId];
      if (target) (newBudgets[target] ||= new Set()).add(b.month);
    }
    for (const [target, months] of Object.entries(newBudgets)) {
      for (const mk of months) {
        let total = 0;
        for (const src of sourcesOf[target]) {
          const o = data.budgets[`${mk}|${src}`];
          total += live(o) ? Number(o.amount) || 0 : Number(cats[src]?.budget) || 0;
        }
        const id = `${mk}|${target}`;
        data.budgets[id] = { id, month: mk, categoryId: target, amount: round2(total), updatedAt: now };
      }
    }
    for (const b of Object.values(data.budgets)) {
      if (live(b) && CATEGORY_MIGRATION[b.categoryId]) data.budgets[b.id] = { id: b.id, deleted: true, updatedAt: now };
    }
    // Categorias novas/renomeadas.
    CATEGORY_TEMPLATE.forEach((row, i) => {
      const [id] = row;
      const prev = cats[id];
      const base = templateCategory(row, i, now);
      if (live(prev)) {
        const renamedByUser = V1_NAMES[id] ? prev.name !== V1_NAMES[id] : false;
        cats[id] = {
          ...prev, ...base,
          name: renamedByUser ? prev.name : base.name,
          budget: round2((Number(prev.budget) || 0) + (sumDefault[id] || 0)),
          updatedAt: now,
        };
      } else {
        cats[id] = { ...base, budget: round2(sumDefault[id] || 0) };
      }
    });
    for (const oldId of Object.keys(CATEGORY_MIGRATION)) {
      if (cats[oldId] && !cats[oldId].deleted) cats[oldId] = { id: oldId, deleted: true, updatedAt: now };
    }
    data.meta = { ...data.meta, catVersion: CAT_VERSION, updatedAt: now };
    changed = true;
  }

  for (const coll of ['transactions', 'recurring']) {
    for (const r of Object.values(data[coll])) {
      if (live(r) && CATEGORY_MIGRATION[r.categoryId]) {
        data[coll][r.id] = { ...r, categoryId: CATEGORY_MIGRATION[r.categoryId], updatedAt: Math.max(now, (r.updatedAt || 0) + 1) };
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Mescla duas versões. Retorna { data, pushNeeded, pulled }.
 * pushNeeded: a versão local tem algo que o remoto não tem (precisa enviar).
 * pulled: o remoto trouxe algo novo (precisa redesenhar a tela).
 */
export function mergeData(local, remote) {
  local = normalize(local);
  if (!remote) return { data: local, pushNeeded: true, pulled: false };
  remote = normalize(remote);
  const out = { schema: SCHEMA };
  let pushNeeded = false;
  let pulled = false;

  const lm = local.meta.updatedAt || 0;
  const rm = remote.meta.updatedAt || 0;
  if (lm > rm) { out.meta = local.meta; pushNeeded = true; }
  else { out.meta = remote.meta; if (rm > lm) pulled = true; }

  for (const c of COLLECTIONS) {
    const L = local[c], R = remote[c], O = {};
    const ids = new Set([...Object.keys(L), ...Object.keys(R)]);
    for (const id of [...ids].sort()) {
      const l = L[id], r = R[id];
      if (!r) { O[id] = l; pushNeeded = true; }
      else if (!l) { O[id] = r; pulled = true; }
      else if ((l.updatedAt || 0) > (r.updatedAt || 0)) { O[id] = l; pushNeeded = true; }
      else { O[id] = r; if ((r.updatedAt || 0) > (l.updatedAt || 0)) pulled = true; }
    }
    out[c] = O;
  }
  return { data: out, pushNeeded, pulled };
}

// =====================================================================
// Store (estado + persistência + notificações)
// =====================================================================
function readLS(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
function writeLS(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); return true; }
  catch (e) { console.error('localStorage', e); return false; }
}

export const store = {
  data: null,
  device: null,
  dirty: false,
  changeLog: [], // rótulos das mudanças ainda não enviadas (viram a mensagem do commit)
  listeners: new Set(),

  load() {
    this.data = readLS(LS_DATA, null);
    this.data = this.data ? normalize(this.data) : null;
    this.device = {
      sync: null, me: null, lastSync: 0, numberLocale: 'en-US', theme: 'auto', lang: 'pt',
      ...readLS(LS_DEVICE, {}),
    };
    this.dirty = !!this.device.dirty;
    this.changeLog = this.device.changeLog || [];
  },
  get ready() { return !!(this.data && this.data.meta.people.length); },

  saveData() { writeLS(LS_DATA, this.data); },
  saveDevice() {
    this.device.dirty = this.dirty;
    this.device.changeLog = this.changeLog.slice(-20);
    writeLS(LS_DEVICE, this.device);
  },

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit(kind = 'local') { for (const fn of this.listeners) fn(kind); },

  markChanged(label) {
    this.dirty = true;
    if (label) this.changeLog.push(label);
    this.saveData();
    this.saveDevice();
    this.emit('local');
  },

  setData(d, { local = true } = {}) {
    this.data = normalize(d);
    this.saveData();
    if (local) this.markChanged('Configuração inicial');
    else this.emit('remote');
  },

  setMeta(patch, label = 'Configurações') {
    this.data.meta = { ...this.data.meta, ...patch, updatedAt: Date.now() };
    this.markChanged(label);
  },

  // Um id excluído (lápide) pode ser recriado — ex.: a cotação mensal "px|inv|2026-12" ou o
  // ajuste de orçamento "2026-12|categoria". Nesse caso começa do zero, sem herdar a lápide,
  // mas com updatedAt maior que o dela para vencer na mesclagem.
  _merge(coll, id, rec, now) {
    const existing = this.data[coll][id];
    const prev = existing && !existing.deleted ? existing : {};
    const out = { ...prev, ...rec, id, updatedAt: Math.max(now, (existing?.updatedAt || 0) + 1) };
    delete out.deleted;
    if (!out.createdAt) out.createdAt = now;
    this.data[coll][id] = out;
    return out;
  },

  upsert(coll, rec, label) {
    const out = this._merge(coll, rec.id || uid(), rec, Date.now());
    this.markChanged(label);
    return out;
  },

  upsertMany(coll, recs, label) {
    const now = Date.now();
    for (const rec of recs) this._merge(coll, rec.id || uid() + Math.random().toString(36).slice(2, 5), rec, now);
    this.markChanged(label);
  },

  remove(coll, id, label) {
    const prev = this.data[coll][id];
    if (!prev) return;
    this.data[coll][id] = { id, deleted: true, updatedAt: Math.max(Date.now(), (prev.updatedAt || 0) + 1) };
    this.markChanged(label);
  },

  list(coll) {
    return Object.values(this.data[coll] || {}).filter((r) => r && !r.deleted);
  },
  get(coll, id) {
    const r = this.data[coll]?.[id];
    return r && !r.deleted ? r : null;
  },
};

// =====================================================================
// Cálculos — orçamento
// =====================================================================
export const meta = () => store.data.meta;
export const base = () => store.data.meta.baseCurrency;

export function rateFor(cur) {
  if (!cur || cur === base()) return 1;
  return Number(meta().fx?.[cur]) || 1;
}

/** Valor do lançamento na moeda-base (usa o câmbio gravado no lançamento). */
export function baseAmount(tx) {
  if (!tx.currency || tx.currency === base()) return Number(tx.amount) || 0;
  const r = Number(tx.fx) || rateFor(tx.currency);
  return round2((Number(tx.amount) || 0) / r);
}

/**
 * Saldo de uma conta: saldo inicial (no fim do dia openingDate) + movimentos depois dessa data.
 * Cartão: saldo negativo = valor devido. Devolve null se a conta não tem saldo inicial.
 * O custo de câmbio (spread) é só contábil — o dinheiro já saiu na própria transferência — e não entra.
 */
export function accountBalance(acc, asOf = todayISO()) {
  if (!acc || acc.openingDate == null || acc.openingDate === '') return null;
  const cur = acc.currency || base();
  let bal = Number(acc.openingBalance) || 0;
  let count = 0, approx = 0;
  const conv = (amount, currency, fx) => {
    if (!currency || currency === cur) return Number(amount) || 0;
    approx++;
    const inBase = currency === base() ? Number(amount) || 0 : (Number(amount) || 0) / (Number(fx) || rateFor(currency));
    return inBase * rateFor(cur);
  };
  for (const tx of store.list('transactions')) {
    if (!tx.date || tx.date <= acc.openingDate || tx.date > asOf || tx.linkKind === 'fx') continue;
    if (tx.type === 'transfer') {
      if (tx.accountId === acc.id) { bal -= conv(tx.amount, tx.currency, tx.fx); count++; }
      if (tx.toAccountId === acc.id) {
        bal += tx.toAmount && tx.toCurrency ? conv(tx.toAmount, tx.toCurrency, tx.toFx) : conv(tx.amount, tx.currency, tx.fx);
        count++;
      }
      continue;
    }
    // Poupança com destino nesta conta: entra aqui (e sai da conta de origem, abaixo).
    if (tx.type === 'expense' && tx.accountId !== acc.id && savingsDest(tx) === acc.id) { bal += conv(tx.amount, tx.currency, tx.fx); count++; continue; }
    if (tx.accountId !== acc.id) continue;
    const v = conv(tx.amount, tx.currency, tx.fx);
    bal += tx.type === 'income' ? v : -v;
    count++;
  }
  return { balance: round2(bal), count, approx, since: acc.openingDate, currency: cur };
}

export function categoriesSorted(type) {
  return store.list('categories')
    .filter((c) => !type || c.type === type)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
}

export function groupsOf(type = 'expense') {
  const g = [];
  for (const c of categoriesSorted(type)) if (!g.includes(c.group)) g.push(c.group);
  return g;
}

// =====================================================================
// Lançamento dividido entre categorias (ex.: uma nota com presentes e roupas).
// `splits`: [{ categoryId, amount }] na moeda do lançamento, somando o valor total.
// `categoryId` continua sendo a categoria da maior parte (versões antigas do app e
// regras de categoria seguem funcionando com ela).
// =====================================================================

/** Partes de um lançamento por categoria. Sem divisão: uma parte com o valor inteiro.
 *  Se a soma das partes não bater com o valor (ex.: valor editado num aparelho com versão
 *  antiga), a diferença fica na categoria principal. */
export function txParts(tx) {
  const amount = Number(tx?.amount) || 0;
  const sp = tx && tx.type !== 'transfer' && Array.isArray(tx.splits)
    ? tx.splits.filter((x) => x && x.categoryId && Number(x.amount)) : [];
  if (sp.length < 2) return [{ categoryId: tx?.categoryId || '', amount }];
  const parts = sp.map((x) => ({ categoryId: x.categoryId, amount: round2(Number(x.amount)) }));
  const diff = round2(amount - parts.reduce((a, x) => a + x.amount, 0));
  if (Math.abs(diff) >= 0.005) {
    const p = parts.find((x) => x.categoryId === tx.categoryId) || parts[0];
    p.amount = round2(p.amount + diff);
  }
  return parts;
}

export const isSplit = (tx) => txParts(tx).length > 1;

/** Ids das categorias de um lançamento (todas as partes). */
export const txCategoryIds = (tx) => [...new Set(txParts(tx).map((x) => x.categoryId))];

/** O lançamento (ou uma das suas partes) está nesta categoria? */
export const txHasCategory = (tx, id) => txParts(tx).some((x) => x.categoryId === id);

/**
 * Lista "por categoria": cada parte de um lançamento dividido vira uma cópia com a categoria
 * e o valor da parte (mesmo id, com `part` = {i, n, total}). Os demais passam como estão.
 */
export function byCategoryRows(txs) {
  const out = [];
  for (const tx of txs) {
    const parts = txParts(tx);
    if (parts.length < 2) { out.push(tx); continue; }
    parts.forEach((x, i) => out.push({ ...tx, categoryId: x.categoryId, amount: x.amount, part: { i, n: parts.length, total: Number(tx.amount) || 0 } }));
  }
  return out;
}

/**
 * Valida e normaliza as partes informadas no formulário: junta partes da mesma categoria,
 * exige soma igual ao total. Devolve { splits, categoryId } (splits null se sobrar uma parte só)
 * ou { error, sum }.
 */
export function normalizeSplits(rows, total) {
  const by = new Map();
  for (const r of rows) {
    const a = round2(Number(r.amount) || 0);
    if (!r.categoryId || !(a > 0)) return { error: 'part' };
    by.set(r.categoryId, round2((by.get(r.categoryId) || 0) + a));
  }
  const parts = [...by].map(([categoryId, amount]) => ({ categoryId, amount }));
  if (!parts.length) return { error: 'part' };
  const sum = round2(parts.reduce((a, x) => a + x.amount, 0));
  if (Math.abs(sum - round2(total)) >= 0.005) return { error: 'sum', sum };
  const main = parts.reduce((b, x) => (x.amount > b.amount ? x : b), parts[0]);
  return parts.length < 2 ? { splits: null, categoryId: parts[0].categoryId } : { splits: parts, categoryId: main.categoryId };
}

export function txOfMonth(mk) {
  return store.list('transactions').filter((t) => monthOf(t.date) === mk);
}

export function budgetFor(catId, mk) {
  const o = store.get('budgets', `${mk}|${catId}`);
  if (o) return Number(o.amount) || 0;
  return Number(store.get('categories', catId)?.budget) || 0;
}

/** Resumo do mês; com `until` (AAAA-MM-DD), só o que tem data até esse dia. */
export function monthSummary(mk, until = '') {
  const txs = until ? txOfMonth(mk).filter((t) => t.date <= until) : txOfMonth(mk);
  const byCat = {};
  const byPerson = {};
  let income = 0, expense = 0, savings = 0;
  for (const t of byCategoryRows(txs)) {
    if (t.type === 'transfer') continue; // transferências não são receita nem despesa
    const v = baseAmount(t);
    const cat = store.get('categories', t.categoryId);
    byCat[t.categoryId] = (byCat[t.categoryId] || 0) + v;
    if (t.type === 'income') income += v;
    else if (cat?.savings) savings += v;
    else {
      expense += v;
      const p = t.personId || 'fam';
      byPerson[p] = (byPerson[p] || 0) + v;
    }
  }
  const net = income - expense;
  return {
    income: round2(income), expense: round2(expense), savings: round2(savings),
    net: round2(net), savingsRate: income > 0 ? net / income : NaN,
    byCat, byPerson, count: txs.length,
  };
}

export function recurringDueIn(mk) {
  const txs = txOfMonth(mk);
  const recs = store.list('recurring')
    .filter((r) => r.active !== false && (!r.startMonth || r.startMonth <= mk) && (!r.endMonth || r.endMonth >= mk));
  const posted = new Map();
  const used = new Set();
  for (const r of recs) {
    const t = txs.find((x) => x.recurringId === r.id);
    if (t) { posted.set(r.id, t); used.add(t.id); }
  }
  // Lançamentos importados de extrato não têm recurringId: casa pelo tipo, categoria, conta e valor
  // (o par mais próximo primeiro, para não confundir, p. ex., celular e internet da mesma operadora).
  const pairs = [];
  for (const r of recs) {
    if (posted.has(r.id)) continue;
    const ra = Number(r.amount) || 0;
    if (!ra) continue;
    for (const t of txs) {
      if (used.has(t.id) || t.recurringId || t.type !== r.type || t.categoryId !== r.categoryId) continue;
      if (r.accountId && t.accountId && t.accountId !== r.accountId) continue;
      if ((t.currency || base()) !== (r.currency || base())) continue;
      const diff = Math.abs(Number(t.amount) - ra) / ra;
      if (diff <= (r.variable ? 0.35 : 0.02)) pairs.push({ r, t, diff });
    }
  }
  pairs.sort((a, b) => a.diff - b.diff);
  for (const { r, t } of pairs) {
    if (posted.has(r.id) || used.has(t.id)) continue;
    posted.set(r.id, t); used.add(t.id);
  }
  return recs.map((r) => ({ rec: r, posted: posted.get(r.id) || null }))
    .sort((a, b) => (a.rec.day || 1) - (b.rec.day || 1));
}

/** Aprende a categoria pela descrição (usado no lançamento rápido e na importação). */
/** Regras de categoria: { match: texto (normalizado) contido na descrição, categoryId, type? }.
 *  Vale a regra com o texto mais longo que aparece na descrição. */
export function ruleFor(desc, type = null) {
  const key = ` ${normDesc(desc)} `;
  if (!key.trim()) return null;
  let best = null;
  for (const r of store.list('rules')) {
    const m = normDesc(r.match);
    if (!m || (type && r.type && r.type !== type)) continue;
    if (key.includes(` ${m} `) || key.includes(` ${m}`)) {
      if (!best || m.length > normDesc(best.match).length) best = r;
    }
  }
  return best && store.get('categories', best.categoryId) ? best : null;
}

/** Sugestão de texto para uma regra a partir da descrição ("COSTCO WHSE #0326 PORT" → "costco whse"). */
export function ruleKey(desc) {
  const stop = new Set(['pix', 'zelle', 'pagamento', 'payment', 'pos', 'debit', 'credit', 'purchase', 'compra', 'dd', 'sq', 'tst', 'sp', 'pp', 'paypal', 'the', 'de', 'do', 'da', 'inc', 'llc', 'com', 'www']);
  const words = normDesc(desc).split(' ').filter((w) => w.length >= 3 && !stop.has(w));
  return words.slice(0, 2).join(' ');
}

export function guessCategory(desc, type = null) {
  const rule = ruleFor(desc, type);
  if (rule) return rule.categoryId;
  const key = normDesc(desc);
  if (!key) return null;
  const txs = store.list('transactions')
    .filter((t) => normDesc(t.desc) === key)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return txs[0]?.categoryId || null;
}

export function recentCategories(type, n = 8) {
  const seen = [];
  const txs = store.list('transactions').filter((t) => t.type === type)
    .sort((a, b) => (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0));
  for (const t of txs) {
    if (!seen.includes(t.categoryId) && store.get('categories', t.categoryId)) seen.push(t.categoryId);
    if (seen.length >= n) break;
  }
  return seen;
}

export function newTxDefaults(type = 'expense') {
  return {
    type, date: todayISO(), amount: '', desc: '', currency: base(),
    personId: store.device.me || 'fam', accountId: '', categoryId: '', notes: '',
  };
}

// =====================================================================
// Cálculos — investimentos
// Cada investimento tem um histórico de "atualizações" (invEntries):
// { date, value: saldo na data (moeda do investimento), flow: aporte(+)/resgate(−)
//   desde a atualização anterior, fx: moeda por 1 moeda-base naquela data }.
// =====================================================================
export const INV_CLASSES = ['cash', 'fixed', 'stocks', 'funds', 'pension', 'crypto', 'realestate', 'other'];
// Mercados com cotação automática (robô de cotações no repositório de dados).
export const MARKETS = ['US', 'B3', 'TD', 'FUND', 'CRYPTO', 'MANUAL'];
export const MARKET_CURRENCY = { US: 'USD', B3: 'BRL', TD: 'BRL', FUND: 'BRL' };
export const MARKET_CLASS = { US: 'stocks', B3: 'stocks', TD: 'fixed', FUND: 'funds', CRYPTO: 'crypto' };

/** Chave da cotação em prices.json (igual à do robô repo-dados/scripts/cotacoes.mjs). */
export function quoteKey(market, symbol) {
  const s = String(symbol || '').trim();
  if (market === 'FUND') return `FUND:${s.replace(/\D/g, '')}`;
  if (market === 'CRYPTO') return `CRYPTO:${s.toLowerCase()}`;
  if (market === 'TD') return `TD:${s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ')}`;
  return `${market}:${s.toUpperCase()}`;
}

export function invEntriesOf(invId) {
  return store.list('invEntries').filter((e) => e.investmentId === invId)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'price') - (b.kind === 'price') || (a.createdAt || 0) - (b.createdAt || 0));
}

/**
 * Investimento por quantidade: a posição é derivada das operações (compra/venda)
 * e das cotações. Custo pelo preço médio; taxas entram no custo da compra e saem
 * do valor da venda.
 */
export function unitsTimeline(inv) {
  let qty = 0, cost = 0, realized = 0, last = null, lastDate = null, lastSource = '';
  const points = [];
  for (const e of invEntriesOf(inv.id)) {
    let flow = 0;
    if (e.kind === 'trade') {
      const q = Math.abs(Number(e.qty) || 0), p = Number(e.price) || 0, fees = Number(e.fees) || 0;
      if (e.side === 'sell') {
        const avg = qty ? cost / qty : 0;
        const sq = Math.min(q, qty);
        cost -= avg * sq;
        realized += sq * p - fees - avg * sq;
        qty -= sq;
        flow = -(sq * p - fees);
      } else {
        qty += q;
        cost += q * p + fees;
        flow = q * p + fees;
      }
      // A posição inicial é registrada pelo preço médio (custo) — não é preço de mercado.
      // Só vale como cotação se ainda não houver nenhuma outra.
      const opening = e.opening || /^(Posição inicial|Opening position)$/.test(e.note || '');
      if (!opening || last == null) { last = p; lastDate = e.date; lastSource = ''; }
    } else if (e.kind === 'price') {
      last = Number(e.price) || 0; lastDate = e.date; lastSource = e.source || '';
    } else continue;
    points.push({ ...e, value: round2(qty * (last || 0)), flow: round2(flow), qtyAfter: qty, lastPrice: last });
  }
  qty = Math.round(qty * 1e8) / 1e8;
  return { points, qty, cost: round2(cost), realized: round2(realized), price: last, priceDate: lastDate, priceSource: lastSource };
}

/**
 * Para onde foi o dinheiro de um lançamento de poupança (categoria marcada como poupança):
 * id de um investimento ou de uma conta, ou '' (fora do app). Sem escolha no lançamento, vale o destino
 * padrão da categoria.
 */
export function savingsDest(tx) {
  if (!tx || tx.type !== 'expense' || isSplit(tx)) return '';
  const c = store.get('categories', tx.categoryId);
  if (!c?.savings) return '';
  return tx.destId != null ? tx.destId : (c.destId || '');
}

/** Aportes lançados como poupança com destino neste investimento/conta. */
export function savingsInto(id) {
  return store.list('transactions').filter((tx) => tx.type === 'expense' && savingsDest(tx) === id);
}

/**
 * Linha do tempo de saldos { date, value, flow, fx } — para os dois tipos de investimento.
 * Investimento por saldo: os aportes lançados como poupança com destino nele somam ao último saldo
 * informado; o próximo saldo informado (extrato) prevalece.
 */
export function invTimeline(inv) {
  if (inv.mode === 'units') return unitsTimeline(inv).points;
  const real = invEntriesOf(inv.id).filter((e) => e.kind !== 'trade' && e.kind !== 'price');
  const flows = savingsInto(inv.id);
  if (!flows.length) return real;
  const cur = inv.currency || base();
  const pts = [...real.map((e) => ({ e, date: e.date, ord: 1 })), ...flows.map((tx) => ({ tx, date: tx.date, ord: 0 }))]
    .sort((a, b) => a.date.localeCompare(b.date) || a.ord - b.ord || ((a.e || a.tx).createdAt || 0) - ((b.e || b.tx).createdAt || 0));
  const out = [];
  let value = 0;
  for (const p of pts) {
    if (p.e) { value = Number(p.e.value) || 0; out.push(p.e); continue; }
    const tx = p.tx;
    const amt = (tx.currency || base()) === cur ? Number(tx.amount) || 0 : round2(baseAmount(tx) * rateFor(cur));
    value = round2(value + amt);
    out.push({ id: `tx:${tx.id}`, virtual: true, txId: tx.id, investmentId: inv.id, date: tx.date, value, flow: round2(amt),
      fx: cur === base() ? 1 : rateFor(cur), note: tx.desc || '', createdAt: tx.createdAt });
  }
  return out;
}

export function invLatest(inv, upto = '9999-12-31') {
  const es = invTimeline(inv).filter((e) => e.date <= upto);
  return es[es.length - 1] || null;
}

/** Converte um valor na moeda `cur` para a moeda-base com a taxa dada (ou a atual). */
export const toBase = (value, cur, fx) => round2((Number(value) || 0) / (cur === base() ? 1 : (Number(fx) || rateFor(cur))));

/**
 * Resultado de um investimento no ano: saldo final − saldo inicial − aportes líquidos.
 * Base = último saldo antes de 1º/jan; se não houver, a primeira atualização do ano
 * (no modo quantidade, a primeira compra conta como aporte a partir de zero).
 * Percentual pelo método de Dietz simplificado: ganho ÷ (base + aportes/2).
 */
export function invStats(inv, year = currentYear()) {
  const es = invTimeline(inv);
  const last = es[es.length - 1] || null;
  const prev = es.length > 1 ? es[es.length - 2] : null;
  const y0 = `${year}-01-01`;
  const before = es.filter((e) => e.date < y0);
  let baseline = before[before.length - 1] || null;
  let startIdx;
  let baseValue;
  if (baseline) { startIdx = es.indexOf(baseline) + 1; baseValue = baseline.value; }
  else if (inv.mode === 'units') { startIdx = 0; baseValue = 0; baseline = es[0] || null; }
  else { baseline = es.find((e) => e.date >= y0) || null; startIdx = es.indexOf(baseline) + 1; baseValue = baseline?.value || 0; }
  let flows = 0;
  if (baseline) for (let i = startIdx; i < es.length; i++) if (es[i].date >= y0) flows += Number(es[i].flow) || 0;
  const lastInYear = last && last.date >= y0 ? last : null;
  const ytdGain = baseline && lastInYear ? round2(last.value - baseValue - flows) : 0;
  const denom = baseValue + flows / 2;
  return {
    last, prev,
    value: last ? Number(last.value) || 0 : 0,
    change: last && prev ? round2(last.value - prev.value - (Number(last.flow) || 0)) : null,
    ytdGain, ytdPct: denom > 0 ? ytdGain / denom : NaN, ytdFlows: round2(flows),
    daysSince: last ? Math.floor((Date.parse(todayISO()) - Date.parse(last.date)) / 864e5) : null,
  };
}
const currentYear = () => Number(todayISO().slice(0, 4));

/** Patrimônio na moeda-base ao fim de cada mês (taxa da época; mês atual usa a taxa de hoje). */
/** Cotação usada no fechamento de um mês passado (a mesma dos saldos de investimento daquele mês). */
function fxAtMonth(cur, mk) {
  if (cur === base()) return 1;
  const inCur = new Set(store.list('investments').filter((i) => (i.currency || base()) === cur).map((i) => i.id));
  const e = store.list('invEntries').filter((x) => inCur.has(x.investmentId) && x.fx && x.date?.startsWith(mk)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return e ? Number(e.fx) : null;
}

const endOfMonth = (mk) => {
  const [y, m] = mk.split('-').map(Number);
  return `${mk}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
};

/**
 * Saldo de uma conta (corrente ou cartão) que entra no patrimônio numa data, na moeda da conta, ou null.
 * Toda conta com saldo inicial soma a partir da data desse saldo; cartão entra negativo (valor devido).
 * Por isso os investimentos não devem incluir saldo de conta corrente.
 */
export function accountNetWorth(acc, asOf = todayISO()) {
  const from = acc?.openingDate;
  if (!from || asOf < from) return null;
  const b = accountBalance(acc, asOf);
  return b ? b.balance : null;
}

export function netWorthAt(mk, isCurrent) {
  let total = 0;
  for (const inv of store.list('investments')) {
    const e = invLatest(inv, `${mk}-31`);
    if (!e) continue;
    total += toBase(e.value, inv.currency, isCurrent ? null : e.fx);
  }
  const asOf = isCurrent ? todayISO() : endOfMonth(mk);
  for (const acc of store.list('accounts')) {
    const v = accountNetWorth(acc, asOf);
    if (v != null) total += toBase(v, acc.currency || base(), isCurrent ? null : fxAtMonth(acc.currency || base(), mk));
  }
  return round2(total);
}

/** Composição do patrimônio hoje: contas, cartões e investimentos — a soma fecha com netWorthAt(mês atual). */
export function netWorthBreakdown() {
  const today = todayISO();
  const accounts = store.list('accounts').map((a) => {
    const b = accountBalance(a, today);
    const v = accountNetWorth(a, today);
    const from = a.openingDate;
    const status = !b ? 'noOpening' : v == null ? 'later' : 'in';
    return { kind: 'account', acc: a, card: a.kind === 'card', currency: a.currency || base(), value: b ? b.balance : null,
      base: v != null ? toBase(v, a.currency || base(), null) : 0, status, from };
  });
  const investments = store.list('investments').map((inv) => {
    const e = invLatest(inv, `${today.slice(0, 7)}-31`);
    return { kind: 'investment', inv, currency: inv.currency || base(), value: e ? Number(e.value) || 0 : 0, date: e?.date || null,
      base: e ? toBase(e.value, inv.currency, null) : 0 };
  }).filter((r) => r.value);
  const total = round2(accounts.reduce((s, r) => s + r.base, 0) + investments.reduce((s, r) => s + r.base, 0));
  return { accounts, investments, total };
}
