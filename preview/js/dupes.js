// Possíveis lançamentos duplicados: erro de lançamento (lançado à mão e depois importado,
// ou importado duas vezes) ou cobrança real em dobro (o extrato mostra a mesma compra duas vezes).
// Funções puras (testáveis). Nada aqui altera dados: o app só mostra a lista e a pessoa decide.

const DAY = 864e5;
const days = (a, b) => Math.abs((new Date(`${a}T12:00:00Z`) - new Date(`${b}T12:00:00Z`)) / DAY);

// Palavras que não identificam o comerciante (prefixos de maquininha, meios de pagamento, sufixos).
const STOP = new Set(['dd', 'doordash', 'sq', 'tst', 'sp', 'pp', 'pos', 'debit', 'credit', 'purchase', 'compra', 'pix', 'zelle',
  'payment', 'pagamento', 'pagto', 'pgto', 'inc', 'llc', 'ltd', 'ltda', 'corp', 'com', 'www', 'the', 'and', 'des', 'dos', 'das',
  'card', 'cartao', 'online', 'web', 'store', 'mktp', 'recurring', 'transferencia', 'transfer', 'usa', 'paypal']);

/** Palavras que identificam o comerciante ("DD *DOORDASH MERCADO" → {mercado}). */
export function descWords(desc) {
  return new Set(String(desc || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)));
}

/** Descrições do mesmo comerciante: têm ao menos uma palavra em comum que o identifica. */
export function similarDesc(a, b) {
  const A = descWords(a), B = descWords(b);
  for (const w of A) if (B.has(w)) return true;
  return false;
}

// Números de referência longos (passagem, pedido). Se os dois têm e são diferentes, são compras diferentes.
const refs = (desc) => new Set((String(desc || '').match(/\d{6,}/g) || []));
function differentRefs(a, b) {
  const A = refs(a), B = refs(b);
  if (!A.size || !B.size) return false;
  for (const r of A) if (B.has(r)) return false;
  return true;
}

const imported = (tx) => tx.source === 'csv' || tx.source === 'extrato';
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export const DUP_RULES = {
  manualDays: 5,    // lançado à mão × extrato: o cartão costuma lançar alguns dias depois da compra
  importDays: 3,    // importado duas vezes: o banco às vezes muda a data entre um extrato e outro
  chargeDays: 3,    // a mesma cobrança duas vezes no mesmo extrato
  chargeMin: 25,    // na moeda-base; compras pequenas repetidas (café, passagem, máquina) costumam ser reais
  batchMs: 60e3,    // lançamentos gravados juntos (mesma importação)
};

/**
 * Classifica um par: null (não parece duplicado) ou o tipo de suspeita.
 * - 'manual': um lançado à mão e o outro importado (ou os dois à mão) — erro de lançamento.
 * - 'import': importados em importações diferentes — o mesmo extrato entrou duas vezes.
 * - 'charge': na mesma importação — o próprio extrato traz a cobrança duas vezes (pagamento em dobro?).
 * toBase(tx) devolve o valor na moeda-base (para o mínimo de 'charge').
 */
export function dupKind(a, b, { toBase = (tx) => Number(tx.amount) || 0, rules = DUP_RULES } = {}) {
  if (a.id === b.id || a.deleted || b.deleted) return null;
  if (a.type !== b.type || a.type === 'transfer') return null; // transferências entre contas próprias ficam de fora
  if (a.linkKind || b.linkKind || a.linkedTo === b.id || b.linkedTo === a.id) return null;
  if ((a.currency || '') !== (b.currency || '')) return null;
  if (Math.abs((Number(a.amount) || 0) - (Number(b.amount) || 0)) >= 0.005 || !(Number(a.amount) > 0)) return null;
  if (!a.date || !b.date) return null;
  const dd = days(a.date, b.date);
  // Conta fixa do mesmo modelo em meses diferentes: é a cobrança do mês, não duplicado.
  if (a.recurringId && a.recurringId === b.recurringId && a.date.slice(0, 7) !== b.date.slice(0, 7)) return null;
  const sameAcc = (a.accountId || '') === (b.accountId || '');
  const oneNoAcc = !a.accountId || !b.accountId;
  const sim = similarDesc(a.desc, b.desc);

  if (!imported(a) || !imported(b)) {
    if (dd > rules.manualDays) return null;
    if (sameAcc || (oneNoAcc && sim)) return 'manual';
    return null;
  }
  if (!sameAcc || !sim || differentRefs(a.desc, b.desc)) return null;
  const sameBatch = Math.abs((a.createdAt || 0) - (b.createdAt || 0)) <= rules.batchMs;
  if (!sameBatch) return dd <= rules.importDays ? 'import' : null;
  if (dd > rules.chargeDays) return null;
  return Math.abs(toBase(a)) >= rules.chargeMin ? 'charge' : null;
}

/**
 * Procura possíveis duplicados. transactions: lista (sem excluídos); kept: Set de pairKey já marcados "manter".
 * Devolve grupos [{ kind, txs: [...], pairs: [chave...] }], do mais recente para o mais antigo.
 * Pares que se ligam (A~B, B~C) formam um grupo só.
 */
export function findDuplicates(transactions, { kept = new Set(), toBase, rules } = {}) {
  const byAmt = new Map();
  for (const tx of transactions) {
    if (!tx || tx.deleted || tx.type === 'transfer') continue;
    const k = `${tx.type}|${tx.currency || ''}|${(Number(tx.amount) || 0).toFixed(2)}`;
    if (!byAmt.has(k)) byAmt.set(k, []);
    byAmt.get(k).push(tx);
  }
  const pairs = [];
  for (const list of byAmt.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const key = pairKey(list[i].id, list[j].id);
        if (kept.has(key)) continue;
        const kind = dupKind(list[i], list[j], { toBase, rules });
        if (kind) pairs.push({ a: list[i], b: list[j], kind, key });
      }
    }
  }
  // Une os pares em grupos.
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const add = (x) => { if (!parent.has(x)) parent.set(x, x); };
  for (const p of pairs) { add(p.a.id); add(p.b.id); parent.set(find(p.a.id), find(p.b.id)); }
  const groups = new Map();
  const rank = { charge: 0, import: 1, manual: 2 };
  for (const p of pairs) {
    const root = find(p.a.id);
    if (!groups.has(root)) groups.set(root, { kind: p.kind, txs: new Map(), pairs: [] });
    const g = groups.get(root);
    g.txs.set(p.a.id, p.a); g.txs.set(p.b.id, p.b); g.pairs.push(p.key);
    if (rank[p.kind] > rank[g.kind]) g.kind = p.kind; // erro de lançamento pesa mais que cobrança em dobro
  }
  return [...groups.values()]
    .map((g) => ({ ...g, txs: [...g.txs.values()].sort((x, y) => x.date.localeCompare(y.date) || (x.createdAt || 0) - (y.createdAt || 0)) }))
    .sort((x, y) => y.txs[y.txs.length - 1].date.localeCompare(x.txs[x.txs.length - 1].date));
}

/**
 * Na importação: esta linha do extrato já foi lançada à mão (mesma conta e valor, até alguns dias de diferença)?
 * Complementa a checagem de mesma data, que já existe.
 */
export function manualMatch(row, accountId, transactions, rules = DUP_RULES) {
  return transactions.find((tx) => !tx.deleted && !imported(tx) && tx.type === row.type && tx.type !== 'transfer'
    && (tx.accountId || '') === (accountId || '') && Math.abs((Number(tx.amount) || 0) - row.amount) < 0.005
    && tx.date && row.date && days(tx.date, row.date) <= rules.manualDays) || null;
}
