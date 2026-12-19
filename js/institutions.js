// Catálogo de instituições financeiras para contas e cartões.
//
// Ícones: o app NÃO embute logotipos (são marcas registradas dos bancos). Ele exibe
// o ícone oficial que cada banco publica no próprio site (favicon), carregado na hora
// por um serviço público de favicons. Só o domínio do banco é consultado — nenhum dado
// financeiro. Sem internet ou sem ícone, aparece um monograma neutro com as iniciais.
// Também é possível enviar uma imagem própria em cada conta.

// [id, nome, domínio, país, tipo, palavras de busca]
// Top 10 EUA por ativos (Federal Reserve, 2026) e top 10 Brasil por ativos (BCB IF.data, mar/2026),
// excluindo o BNDES (não atende pessoa física) — o Inter entra como 10º.
const RAW = [
  // --- EUA: 10 maiores bancos
  ['us-chase', 'Chase', 'chase.com', 'US', 'bank', 'jpmorgan jp morgan sapphire freedom'],
  ['us-bofa', 'Bank of America', 'bankofamerica.com', 'US', 'bank', 'bofa boa merrill'],
  ['us-citi', 'Citi', 'citi.com', 'US', 'bank', 'citibank'],
  ['us-wells', 'Wells Fargo', 'wellsfargo.com', 'US', 'bank', 'wf'],
  ['us-goldman', 'Goldman Sachs / Marcus', 'goldmansachs.com', 'US', 'bank', 'marcus gs'],
  ['us-usbank', 'U.S. Bank', 'usbank.com', 'US', 'bank', 'us bancorp'],
  ['us-capone', 'Capital One', 'capitalone.com', 'US', 'bank', 'venture quicksilver savor'],
  ['us-pnc', 'PNC', 'pnc.com', 'US', 'bank', ''],
  ['us-truist', 'Truist', 'truist.com', 'US', 'bank', 'suntrust bb&t'],
  ['us-bny', 'BNY', 'bny.com', 'US', 'bank', 'bank of new york mellon'],
  // --- EUA: emissores de cartão, corretoras e regionais
  ['us-amex', 'American Express', 'americanexpress.com', 'US', 'card', 'amex gold platinum'],
  ['us-discover', 'Discover', 'discover.com', 'US', 'card', ''],
  ['us-synchrony', 'Synchrony', 'synchrony.com', 'US', 'card', 'store card'],
  ['us-merrill', 'Merrill', 'merrilledge.com', 'US', 'broker', 'merrill lynch edge'],
  ['us-schwab', 'Charles Schwab', 'schwab.com', 'US', 'broker', ''],
  ['us-fidelity', 'Fidelity', 'fidelity.com', 'US', 'broker', '401k'],
  ['us-santander', 'Santander US', 'santanderbank.com', 'US', 'bank', ''],
  ['us-td', 'TD Bank', 'td.com', 'US', 'bank', ''],
  ['us-citizens', 'Citizens', 'citizensbank.com', 'US', 'bank', ''],
  ['us-webster', 'Webster Bank', 'websterbank.com', 'US', 'bank', 'connecticut'],
  // --- EUA: carteiras digitais
  ['us-paypal', 'PayPal', 'paypal.com', 'US', 'wallet', 'pay pal carteira digital wallet'],
  ['us-venmo', 'Venmo', 'venmo.com', 'US', 'wallet', 'carteira digital wallet paypal'],
  // --- Cartões co-branded (o banco emissor fica nas observações do cartão)
  ['cb-amazon', 'Amazon (cartão)', 'amazon.com', 'CB', 'card', 'prime visa chase store card synchrony'],
  ['cb-apple', 'Apple Card', 'apple.com', 'CB', 'card', 'goldman'],
  ['cb-costco', 'Costco (cartão)', 'costco.com', 'CB', 'card', 'citi'],
  ['cb-tjx', 'TJX Rewards (cartão)', 'tjx.com', 'CB', 'card', 'tj maxx tjmaxx marshalls homegoods sierra homesense synchrony'],
  // --- Brasil: 10 maiores bancos de varejo
  ['br-itau', 'Itaú', 'itau.com.br', 'BR', 'bank', 'itau unibanco personnalite'],
  ['br-bb', 'Banco do Brasil', 'bb.com.br', 'BR', 'bank', 'bb ourocard'],
  ['br-caixa', 'Caixa', 'caixa.gov.br', 'BR', 'bank', 'caixa economica federal cef'],
  ['br-bradesco', 'Bradesco', 'bradesco.com.br', 'BR', 'bank', ''],
  ['br-santander', 'Santander Brasil', 'santander.com.br', 'BR', 'bank', 'santander brasil'],
  ['br-btg', 'BTG Pactual', 'btgpactual.com', 'BR', 'bank', 'btg'],
  ['br-nubank', 'Nubank', 'nubank.com.br', 'BR', 'bank', 'nu roxinho'],
  ['br-xp', 'XP', 'xpi.com.br', 'BR', 'broker', 'xp investimentos rico clear'],
  ['br-safra', 'Safra', 'safra.com.br', 'BR', 'bank', ''],
  ['br-inter', 'Inter', 'inter.co', 'BR', 'bank', 'banco inter'],
  ['br-c6', 'C6 Bank', 'c6bank.com.br', 'BR', 'bank', 'c6'],
];

export const INSTITUTIONS = RAW.map(([id, name, domain, country, type, kw]) => ({ id, name, domain, country, type, kw }));
export const INST = Object.fromEntries(INSTITUTIONS.map((i) => [i.id, i]));

export const NETWORKS = {
  visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', elo: 'Elo', discover: 'Discover', hipercard: 'Hipercard',
};

// Cores de cartão (para o "cartãozinho" desenhado pelo app — genérico, sem marca).
export const CARD_COLORS = {
  black: '#1e1f22', graphite: '#4a4e57', silver: '#c3c8cf', platinum: '#8f9aa6', gold: '#c6a15b',
  white: '#f1f1ee', blue: '#1f4e8c', sky: '#4f8fd6', purple: '#5b2a86', red: '#b3261e', orange: '#e2671b', green: '#1d6b52',
};

/** URLs do ícone, em ordem de preferência (o app tenta a próxima se uma falhar). */
export function iconUrls(domain) {
  return [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
    `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`,
  ];
}

export function initials(name) {
  const stop = new Set(['of', 'the', 'de', 'do', 'da', 'dos', 'das', 'e', '&']);
  const words = String(name || '?').replace(/[()/.]/g, ' ').split(/\s+/).filter((w) => w && !stop.has(w.toLowerCase()));
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Cor neutra e estável para o monograma (não imita a cor de nenhuma marca). */
export function monoColor(seed) {
  const palette = ['#5b6b7a', '#6b5b7a', '#7a6b5b', '#5b7a6b', '#4f6f8f', '#7a5b62', '#5f7a4f', '#6f6f6f'];
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

export function searchInstitutions(q) {
  const s = String(q || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!s) return INSTITUTIONS;
  return INSTITUTIONS.filter((i) => `${i.name} ${i.kw} ${i.domain}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(s));
}

/** Reduz uma imagem enviada pelo usuário para 96×96 (cabe bem no JSON sincronizado). */
export async function imageToDataUrl(file, size = 96) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const k = Math.min(size / bmp.width, size / bmp.height);
  const w = bmp.width * k, h = bmp.height * k;
  ctx.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h);
  let url = c.toDataURL('image/png');
  if (url.length > 40000) url = c.toDataURL('image/jpeg', 0.85);
  return url;
}

/**
 * Fechamento e vencimento da fatura aberta de um cartão.
 * Retorna { start, end, due } (YYYY-MM-DD) ou null se o dia de fechamento não foi informado.
 */
export function openStatement(closingDay, dueDay, todayISO) {
  if (!closingDay) return null;
  const [y, m, d] = todayISO.split('-').map(Number);
  const clamp = (yy, mm, dd) => {
    const last = new Date(yy, mm, 0).getDate();
    return new Date(yy, mm - 1, Math.min(dd, last));
  };
  const end = d <= closingDay ? clamp(y, m, closingDay) : clamp(y, m + 1, closingDay);
  const prevEnd = clamp(end.getFullYear(), end.getMonth(), closingDay); // mês anterior ao fechamento
  const start = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() + 1);
  let due = null;
  if (dueDay) {
    due = dueDay > closingDay ? clamp(end.getFullYear(), end.getMonth() + 1, dueDay)
      : clamp(end.getFullYear(), end.getMonth() + 2, dueDay);
  }
  const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return { start: iso(start), end: iso(end), due: due ? iso(due) : null };
}
