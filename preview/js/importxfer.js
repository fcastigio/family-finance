// Importação de extrato: reconhece pagamento de fatura de cartão e transferências,
// e define de onde sai e para onde vai o dinheiro. Funções puras (testáveis).

const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Palavras que indicam pagamento (de fatura) na descrição do extrato.
const PAY_RE = /\b(pmt|pymt|paymnt|payment|pagamento|pagto|pgto|autopay|auto pay|epay|epayment|fatura|bill ?pay|boleto)\b/;
// Transferência genérica (sem cartão identificado).
const XFER_RE = /payment.*thank|autopay|pagamento (de )?fatura|online payment|online banking payment|transfer/;
// Crédito no cartão que é devolução, não pagamento.
const REFUND_RE = /\b(refund|return|estorno|devolu|reembolso|credit adj|cashback|reward)/;

const GENERIC = new Set(['card', 'cartao', 'credit', 'credito', 'store', 'prime', 'blue', 'gold', 'platinum', 'the', 'of', 'de', 'do', 'da', 'bank', 'banco', 'visa', 'mastercard', 'master', 'infinite', 'black']);
const ALIASES = { 'american express': ['amex'], amazon: ['syf', 'synchrony'], 'capital one': ['capital one', 'cap one', 'capitalone'] };

/** Termos que identificam um cartão na descrição de um pagamento: final do cartão, nome, banco. */
export function cardTerms(card) {
  const terms = [];
  if (card.last4) terms.push(card.last4);
  const words = norm(card.name).split(/[^a-z0-9]+/).filter((w) => w && !GENERIC.has(w));
  if (words.length >= 2) terms.push(`${words[0]} ${words[1]}`);
  if (words.length === 1 && words[0].length >= 4) terms.push(words[0]);
  for (const [k, al] of Object.entries(ALIASES)) if (norm(card.name).includes(k)) terms.push(...al);
  const inst = String(card.inst || '').split('-').pop();
  if (inst && inst.length >= 2 && !['bofa', 'other', 'outro'].includes(inst)) terms.push(inst);
  return [...new Set(terms)];
}

/** Cartão pago por esta linha do extrato do banco (ou null). Exige palavra de pagamento + algo do cartão. */
export function matchCard(desc, cards) {
  const d = ` ${norm(desc).replace(/[^a-z0-9]+/g, ' ')} `;
  if (!PAY_RE.test(d)) return null;
  const hits = cards.filter((c) => cardTerms(c).some((tm) => d.includes(` ${tm} `)));
  if (hits.length === 1) return hits[0];
  // Mais de um: o que bate pelo final do cartão vence.
  return hits.find((c) => c.last4 && d.includes(` ${c.last4} `)) || null;
}

const days = (a, b) => Math.abs((new Date(`${a}T12:00:00Z`) - new Date(`${b}T12:00:00Z`)) / 864e5);

/**
 * Classifica uma linha importada.
 * row: { date, desc, amount, type: 'income'|'expense' }   accountId: conta do extrato
 * ctx: { accounts, transactions, payFrom(card) -> accountId, billDue(card, date) -> valor da fatura em aberto | null }
 * Retorna null (gasto/receita normal), { untracked: true, card } (pagamento de fatura cujas compras não estão no app:
 * continua despesa) ou { fromId, toId, card, dup } para transferência.
 */
export function classifyTransfer(row, accountId, { accounts, transactions, payFrom, billDue }) {
  const acc = accounts.find((a) => a.id === accountId);
  const cards = accounts.filter((a) => a.kind === 'card' && a.id !== accountId);
  const d = norm(row.desc);
  let fromId = null, toId = null, card = null;
  if (acc?.kind === 'card') {
    // Extrato do cartão: crédito com cara de pagamento = veio da conta que paga a fatura.
    if (row.type !== 'income' || REFUND_RE.test(d) || !(PAY_RE.test(` ${d.replace(/[^a-z0-9]+/g, ' ')} `) || XFER_RE.test(d))) return null;
    fromId = payFrom(acc) || null; toId = accountId; card = acc;
  } else {
    card = row.type === 'expense' ? matchCard(row.desc, cards) : null;
    if (card) {
      // Só é transferência se o cartão tem uma fatura em aberto que comporta esse pagamento. Fatura de antes de o
      // cartão entrar no app (compras não lançadas) ou pagamento de outro cartão com nome parecido continua despesa.
      const due = billDue ? billDue(card, row.date) : null;
      if (due != null && !(due > 0.5 && row.amount <= due + 1)) return { untracked: true, card };
      fromId = accountId; toId = card.id;
    }
    else if (XFER_RE.test(d)) {
      if (row.type === 'income') { fromId = null; toId = accountId; } else { fromId = accountId; toId = null; }
    } else return null;
  }
  // Já lançada (ex.: importou o extrato do banco e agora o do cartão): mesmo valor, mesmas contas, até 5 dias.
  const dup = transactions.some((tx) => tx.type === 'transfer' && Math.abs(Number(tx.amount) - row.amount) < 0.005
    && days(tx.date, row.date) <= 5
    && ((card && tx.toAccountId === card.id) || ((tx.accountId || null) === fromId && (tx.toAccountId || null) === toId)));
  return { fromId, toId, card, dup };
}
