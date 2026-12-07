// Leitura de recibos e prints de compra — tudo no próprio aparelho (nada é enviado para fora).
// OCR: Tesseract.js (vendor/tesseract), carregado só quando usado e guardado em cache pelo app.
// parseReceipt() é puro (sem DOM) para poder ser testado no Node.

const MONTHS = {
  jan: 1, january: 1, janeiro: 1, feb: 2, february: 2, fev: 2, fevereiro: 2, mar: 3, march: 3, marco: 3, 'março': 3,
  apr: 4, april: 4, abr: 4, abril: 4, may: 5, mai: 5, maio: 5, jun: 6, june: 6, junho: 6, jul: 7, july: 7, julho: 7,
  aug: 8, august: 8, ago: 8, agosto: 8, sep: 9, sept: 9, september: 9, set: 9, setembro: 9, oct: 10, october: 10,
  out: 10, outubro: 10, nov: 11, november: 11, novembro: 11, dec: 12, december: 12, dez: 12, dezembro: 12,
};

const TOTAL_WORDS = /(grand\s*total|order\s*total|total\s*(a\s*pagar|pago|da\s*compra|geral|charged|due|paid)?|valor\s*(total|pago|a\s*pagar|da\s*compra)|amount\s*(paid|charged|due)?|you\s*paid|balance\s*due|importe|montant)/i;
const NOT_TOTAL = /(sub\s*-?\s*total|tax|imposto|tributo|tip|gorjeta|desconto|discount|saving|economia|troco|change|items?\s*:|qtd|quantidade|cashback|points|pontos|before\s*tax|frete\s*gr[aá]tis)/i;
const SKIP_MERCHANT = /(receipt|recibo|cupom|nota\s*fiscal|nfc-?e|danfe|cnpj|cpf|ie:|tel|phone|fone|www\.|http|rua |av\.|avenida|street|st\.|road|rd\.|suite|store\s*#|loja\s*\d|caixa|operador|cashier|order\s*(#|number|placed|details|summary)|pedido|data|date|hora|time|thank|obrigad|welcome|bem.vindo|^\W*$|\d{3}[-.\s]\d{3,4}|^\d)/i;

function num(s, decimalComma) {
  // "1.234,56" (BR) ou "1,234.56" (US) → número
  let x = s.replace(/[^\d.,-]/g, '');
  if (!x) return NaN;
  const lastComma = x.lastIndexOf(','), lastDot = x.lastIndexOf('.');
  let dec;
  if (lastComma > -1 && lastDot > -1) dec = lastComma > lastDot ? ',' : '.';
  else if (lastComma > -1) dec = /,\d{2}$/.test(x) ? ',' : (decimalComma ? ',' : '');
  else if (lastDot > -1) dec = /\.\d{2}$/.test(x) ? '.' : (decimalComma ? '' : '.');
  else dec = '';
  if (dec === ',') x = x.replace(/\./g, '').replace(',', '.');
  else if (dec === '.') x = x.replace(/,/g, '');
  else x = x.replace(/[.,]/g, '');
  return Number(x);
}

const PT_SIGNS = /(cnpj|cpf|nfc-?e|nfs-?e|cupom fiscal|nota fiscal|raz[aã]o social|prefeitura|inscri[cç][aã]o (municipal|estadual)|\bcep\b|valor total|pix|boleto|benefici[aá]rio)/gi;
const isPortuguese = (text) => (String(text).match(PT_SIGNS) || []).length >= 2;
function detectCurrency(text) {
  // O OCR às vezes lê "R$" como "RS" ou "R S".
  const brl = (text.match(/R\$|\bR\s?S\s?(?=\d)|\bBRL\b|\breais\b/g) || []).length + (isPortuguese(text) ? 3 : 0);
  const eur = (text.match(/€|\bEUR\b/g) || []).length;
  const usd = (text.match(/(?<!R)\$|\bUSD\b|US\$/g) || []).length;
  if (brl > 0 && brl >= usd && brl >= eur) return 'BRL';
  if (eur > usd) return 'EUR';
  if (usd > 0) return 'USD';
  return '';
}

function pad(n) { return String(n).padStart(2, '0'); }
function validDate(y, m, d) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
}

function detectDate(text, preferDMY, today) {
  const found = [];
  const t = text.replace(/\s+/g, ' ');
  // 2026-12-04
  for (const m of t.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) found.push(validDate(+m[1], +m[2], +m[3]));
  // 04/12/2026 ou 12/04/26
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)) {
    const a = +m[1], b = +m[2], y = +m[3];
    let d;
    if (a > 12) d = validDate(y, b, a);
    else if (b > 12) d = validDate(y, a, b);
    else d = preferDMY ? validDate(y, b, a) : validDate(y, a, b);
    found.push(d);
  }
  // "Dec 4, 2026" / "December 04 2026"
  for (const m of t.matchAll(/\b([A-Za-zÀ-ú]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/g)) {
    const mo = MONTHS[m[1].toLowerCase()];
    if (mo) found.push(validDate(+m[3], mo, +m[2]));
  }
  // "4 de dezembro de 2026" / "04 dez 2026" / "4 December 2026"
  for (const m of t.matchAll(/\b(\d{1,2})\s+(?:de\s+)?([A-Za-zÀ-ú]{3,9})\.?\s+(?:de\s+)?(20\d{2})\b/g)) {
    const mo = MONTHS[m[2].toLowerCase()];
    if (mo) found.push(validDate(+m[3], mo, +m[1]));
  }
  const ok = found.filter((d) => d && (!today || d <= today));
  return ok[0] || '';
}

// Rótulos que antecedem o nome de quem vendeu / prestou o serviço / recebeu o pagamento.
const SELLER_LABEL = /(?:sold by|vendido (?:e entregue )?por|nome\s*fantasia|nome\s*\/\s*raz[aã]o\s*social|raz[aã]o\s*social|emitente|benefici[aá]rio|favorecido|recebedor|pago\s*(?:a|para)|(?:store|loja|merchant|seller|estabelecimento|para)\s*:)\s*[:\-]?\s*(.*)$/i;
const SECTION_SELLER = /(prestador|emitente|dados do (?:prestador|emitente|benefici[aá]rio)|benefici[aá]rio|recebedor|quem recebeu|destino)/i;
const SECTION_BUYER = /(tomador|destinat[aá]rio(?! do pix)|consumidor|cliente|pagador|quem pagou|origem|dados do pagador)/i;
const BOILERPLATE = /(pix|transfer[eê]ncia|\bted\b|\bdoc\b|enviad[oa]|recebid[oa]|transaction|\bsale\b|venda|approved|aprovad|prefeitura|secretaria|munic[ií]pio|nota fiscal|eletr[oô]nica|nfs-?e|nfc-?e|danfe|documento auxiliar|usu[aá]rio|cupom|extrato|comprovante|receipt|recibo|invoice|fatura|order|pedido|thank|obrigad|welcome|bem.vindo|c[oó]digo|verifica|autentica|chave de acesso|protocolo|s[eé]rie|emiss[aã]o|data|hora|date|time|total|subtotal|valor|cnpj|cpf|inscri|cep|endere|rua |av\.|avenida|street|road|suite|tel|phone|fone|www\.|http|@)/i;
const LEGAL_SUFFIX = /\s*[-–,]?\s*\b(ltda\.?|me|epp|eireli|s\.?\s?\/?a\.?|inc\.?|llc|l\.l\.c\.|corp\.?|corporation|co\.|company|ltd\.?)\b\.?/gi;

const STREET = /\b(st|ave|av|rd|blvd|dr|ln|way|pkwy|hwy|pl|sq|street|avenue|road|rua|al|alameda|travessa|rodovia)\b\.?/i;
function nameScore(s, exclude) {
  const raw = String(s || '').trim();
  if (/^\d+\s+\S+/.test(raw) && STREET.test(raw)) return { t: '', score: -1 }; // endereço ("2258 Summer St")
  if (/\b[A-Z]{2}\s+\d{5}(-\d{4})?\b/.test(raw)) return { t: '', score: -1 }; // ex.: "Springfield IL 62701"
  const t = clean(raw.replace(/\s*(#|n[ºo°]\.?|store|loja)\s*\d+\s*$/i, '')).replace(/^[\W\d_]+/, '');
  if (t.length < 3 || t.length > 48) return { t, score: -1 };
  if (BOILERPLATE.test(t)) return { t, score: -1 };
  if (exclude.some((x) => x && new RegExp(`\\b${x}\\b`, 'i').test(t))) return { t, score: -1 };
  const words = t.split(/\s+/).filter((w) => /^[A-Za-zÀ-ú&'.-]{2,}$/.test(w));
  const letters = (t.match(/[A-Za-zÀ-ú]/g) || []).length;
  const digits = (t.match(/\d/g) || []).length;
  if (words.length < 1 || letters < 4 || digits > 2) return { t, score: -1 };
  // código tipo "AB1C-23DE" ou "A 1b2c": palavra com letra e número misturados
  if (/\b(?=\w*\d)(?=\w*[A-Za-z])\w+\b/.test(t) && words.length < 2) return { t, score: -1 };
  let score = words.length >= 2 ? 3 : 1;
  if (letters / t.length > 0.75) score += 1;
  if (LEGAL_SUFFIX.test(t)) score += 2;
  LEGAL_SUFFIX.lastIndex = 0;
  return { t, score };
}

function detectMerchant(lines, exclude = []) {
  const ex = exclude.map((x) => String(x).trim().split(/\s+/)[0]).filter((x) => x.length >= 3);
  // 1) Rótulo explícito ("Razão Social: X", "Sold by X", "Beneficiário X"); se o nome vier na linha de baixo, usa ela.
  let section = '';
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // Rótulo sozinho na linha ("Para", "Beneficiário", "To") e o nome na linha de baixo.
    if (/^(para|to|benefici[aá]rio|recebedor|favorecido|destino)\s*:?$/i.test(l.trim())) {
      const r = nameScore(lines[i + 1] || '', ex);
      if (r.score > 0) return r.t;
    }
    if (/^(de|from|origem|pagador)\s*:?$/i.test(l.trim())) { i += 1; continue; }
    if (SECTION_BUYER.test(l) && !SELLER_LABEL.test(l.replace(SECTION_BUYER, ''))) { section = 'buyer'; continue; }
    if (SECTION_SELLER.test(l)) section = 'seller';
    if (section === 'buyer') continue;
    const m = l.match(SELLER_LABEL);
    if (m) {
      const cands = [m[1], lines[i + 1] || ''];
      for (const c of cands) { const r = nameScore(c, ex); if (r.score > 0) return r.t; }
    }
    // Seção do vendedor/prestador sem rótulo na linha: o primeiro nome que aparecer nela.
    if (section === 'seller' && !SECTION_SELLER.test(l)) {
      const r = nameScore(l, ex);
      if (r.score >= 3) return r.t;
    }
  }
  // 2) Sem rótulo: melhor candidato entre as primeiras linhas (o topo do recibo costuma ter a loja).
  let best = { t: '', score: 0 };
  lines.slice(0, 12).forEach((l, i) => {
    const r = nameScore(l, ex);
    if (r.score > 0 && r.score - i * 0.15 > best.score) best = { t: r.t, score: r.score - i * 0.15 };
  });
  return best.t;
}

function tidyName(s) {
  return s.replace(LEGAL_SUFFIX, '').replace(/[\s\-–,.]+$/, '').replace(/\s{2,}/g, ' ').trim();
}

/** Serviço descrito na nota (NFS-e: "Código do serviço 1401 - Manutenção"). */
function detectService(lines) {
  for (const l of lines) {
    const m = l.match(/\b\d{4,5}\s*[-–]\s*([A-Za-zÀ-ú][A-Za-zÀ-ú ,]{3,40})/);
    if (m && !/(cep|cnpj|cpf)/i.test(l)) return m[1].trim().replace(/[\s,.]+$/, '');
  }
  return '';
}

function clean(s) {
  return s.replace(/[|_*#~=<>]+/g, ' ').replace(/\s{2,}/g, ' ').trim().replace(/[.,:;-]+$/, '');
}
function titleCase(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s&-])([a-zà-ú])/g, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(Da|De|Do|Das|Dos|E|Of|The|And)\b/g, (w, _x, i) => (i === 0 ? w : w.toLowerCase()));
}

/** Lê o texto do OCR e devolve { total, amounts[], currency, date, merchant }. */
export function parseReceipt(text, { today = '', preferDMY, exclude = [] } = {}) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const currency = detectCurrency(text);
  const dmy = preferDMY ?? (currency === 'BRL' || currency === 'EUR' || isPortuguese(text));
  const moneyRe = /(?:R\$|US\$|\$|€)?\s*-?\d{1,3}(?:[.,\s]\d{3})*[.,]\d{2}\b|(?:R\$|US\$|\$|€)\s*-?\d+(?:[.,]\d{2})?\b/g;
  const amounts = [];
  lines.forEach((l, i) => {
    const ms = [...l.matchAll(moneyRe)];
    if (!ms.length) return;
    const isTotal = TOTAL_WORDS.test(l) && !NOT_TOTAL.test(l);
    // "Total" sozinho numa linha e o valor na seguinte
    const prevTotal = i > 0 && TOTAL_WORDS.test(lines[i - 1]) && !NOT_TOTAL.test(lines[i - 1]) && !/\d[.,]\d{2}/.test(lines[i - 1]);
    for (const m of ms) {
      const v = num(m[0], dmy);
      if (!Number.isFinite(v) || v <= 0 || v > 1e6) continue;
      // descarta o que parece data/hora ou percentual
      if (/%/.test(l.slice(m.index + m[0].length, m.index + m[0].length + 2))) continue;
      const hasSym = /R\$|\$|€/.test(m[0]);
      amounts.push({ value: Math.round(v * 100) / 100, line: clean(l).slice(0, 60), total: isTotal || prevTotal, sym: hasSym, idx: i, not: NOT_TOTAL.test(l) });
    }
  });
  // Total: linha com "total" (a última costuma ser a final); senão, o maior valor que não é imposto/subtotal.
  const totals = amounts.filter((a) => a.total);
  let total = totals.length ? totals.reduce((best, a) => (a.value >= best.value ? a : best), totals[0]).value : null;
  if (total == null) {
    const cands = amounts.filter((a) => !a.not);
    if (cands.length) total = Math.max(...cands.map((a) => a.value));
  }
  const uniq = [];
  for (const a of amounts.sort((x, y) => (y.total - x.total) || (y.value - x.value))) {
    if (!uniq.some((u) => u.value === a.value)) uniq.push({ value: a.value, label: a.line, total: a.total });
  }
  return {
    total,
    amounts: uniq.slice(0, 6),
    currency,
    date: detectDate(text, dmy, today),
    merchant: titleCase(tidyName(detectMerchant(lines, exclude))),
    service: detectService(lines),
  };
}

/** Palavras-chave → categoria, para lojas que ainda não aparecem no histórico. */
export const RECEIPT_RULES = [
  [/costco|wegmans|stop\s*&?\s*shop|whole\s*foods|trader\s*joe|shoprite|aldi|instacart|stew\s*leonard|kroger|safeway|supermercado|mercado|atacad|carrefour|p[aã]o de a[cç][uú]car|hortifruti/i, 'c-mercado'],
  [/restaurant|restaurante|caf[eé]|coffee|starbucks|dunkin|pizza|burger|grill|bistro|sushi|doordash|uber\s*eats|grubhub|ifood|padaria|bakery|bar\b/i, 'c-restaurantes'],
  [/shell|exxon|mobil|chevron|sunoco|citgo|\bbp\b|gas\s*station|posto|ipiranga|petrobras|combust/i, 'c-combustivel'],
  [/cvs|walgreens|rite\s*aid|pharmacy|farm[aá]cia|drogaria|drogasil|raia/i, 'c-farmacia'],
  [/netflix|spotify|apple\.com|icloud|google\s*(one|storage)|youtube|disney\+?|hbo|max\.com|globoplay|prime\s*video|chatgpt|openai/i, 'c-assinaturas'],
  [/uber|lyft|mta|metro.?north|amtrak|parking|estacionamento|ped[aá]gio|e-?z\s*pass/i, 'c-pedagio-trem'],
  [/home\s*depot|lowe'?s|ikea|wayfair|bed\s*bath|target|walmart|amazon|crate\s*&?\s*barrel/i, 'c-moveis-utilidades'],
  [/gap|old\s*navy|zara|h&m|uniqlo|nike|adidas|macy|nordstrom|tj\s*maxx|marshalls|sephora|ulta|salon|sal[aã]o|barbear/i, 'c-roupas-cuidados'],
];
export function ruleCategory(text) {
  for (const [re, id] of RECEIPT_RULES) if (re.test(text || '')) return id;
  return null;
}

// ---------------------------------------------------------------------------------------------
// OCR no navegador

let workerP = null;
function loadScript(src) {
  return new Promise((res, rej) => {
    if (window.Tesseract) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('ocr-load'));
    document.head.appendChild(s);
  });
}
async function getWorker(onProgress) {
  if (!workerP) {
    workerP = (async () => {
      const root = new URL('vendor/tesseract/', document.baseURI).href;
      await loadScript(root + 'tesseract.min.js');
      return window.Tesseract.createWorker(['por', 'eng'], 1, {
        workerPath: root + 'worker.min.js',
        corePath: root,
        langPath: root + 'lang',
        cacheMethod: 'write',
        logger: (m) => onProgress && onProgress(m),
      });
    })().catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

/** Reduz e realça a imagem antes do OCR (mais rápido e mais preciso). */
async function prepare(file) {
  const bmp = await createImageBitmap(file);
  const max = 2000;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    y = Math.max(0, Math.min(255, (y - 128) * 1.35 + 128));
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export async function readReceipt(file, onProgress) {
  const worker = await getWorker(onProgress);
  const canvas = await prepare(file);
  const { data } = await worker.recognize(canvas);
  return data.text || '';
}
