// Idioma da interface (por aparelho). As chaves são os textos em português;
// o dicionário inglês fica em i18n-en.js. Texto sem tradução cai no português.

import { EN } from './i18n-en.js';
import { setUtilLang } from './util.js';
import { GROUPS, LEGACY_GROUPS, CATEGORY_INFO } from './store.js';

let LANG = 'pt';

export function setLang(l) {
  LANG = l === 'en' ? 'en' : 'pt';
  setUtilLang(LANG);
  if (typeof document !== 'undefined') document.documentElement.lang = LANG === 'en' ? 'en' : 'pt-BR';
}
export const lang = () => LANG;

export function t(s, params) {
  let out = LANG === 'en' ? (EN[s] ?? s) : s;
  if (params) out = out.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
  return out;
}

const GROUP_BY_PT = Object.fromEntries(Object.values(GROUPS).map((g) => [g.pt, g]));

/** Nome do grupo no idioma atual (grupos criados pelo usuário aparecem como foram digitados). */
export function groupName(g) {
  if (LANG === 'pt') return g;
  return GROUP_BY_PT[g]?.en || LEGACY_GROUPS[g] || g;
}

/** Nome da categoria no idioma atual.
 *  - Inglês: o nome em inglês salvo na categoria (nameEn) > tradução do plano padrão > dicionário > como foi digitado.
 *  - Português: o nome salvo. */
export function catName(c) {
  if (!c) return '';
  const info = CATEGORY_INFO[c.id];
  const isDefault = info && c.name === info.pt;
  if (LANG !== 'en') return c.name;
  return c.nameEn || (isDefault ? info.en : EN[c.name]) || c.name;
}

/** "O que entra aqui" no idioma atual (mesma regra do nome). */
export function catHint(c) {
  if (!c) return '';
  const info = CATEGORY_INFO[c.id];
  const isDefault = info && c.name === info.pt;
  if (LANG !== 'en') return c.hint || (isDefault ? info.hpt : '');
  return c.hintEn || (!c.hint && isDefault ? info.hen : EN[c.hint]) || c.hint || '';
}

/** O que o app mostraria sem nada salvo pelo usuário (para o formulário de categoria):
 *  categoria do plano padrão com o nome original → textos do plano; senão → dicionário, se houver. */
export function catDefaults(c) {
  const info = c && CATEGORY_INFO[c.id];
  if (info && c.name === info.pt) return { en: info.en, hpt: info.hpt, hen: c.hint ? (EN[c.hint] || '') : info.hen };
  return { en: (c && EN[c.name]) || '', hpt: '', hen: (c && c.hint && EN[c.hint]) || '' };
}

const CLASSES = {
  cash: ['Caixa & conta remunerada', 'Cash & savings'],
  fixed: ['Renda fixa', 'Fixed income'],
  stocks: ['Ações & ETFs', 'Stocks & ETFs'],
  funds: ['Fundos', 'Funds'],
  pension: ['Previdência & aposentadoria', 'Retirement (401k, IRA, pension)'],
  crypto: ['Cripto', 'Crypto'],
  realestate: ['Imóveis', 'Real estate'],
  other: ['Outros', 'Other'],
};
export const className = (k) => (CLASSES[k] || CLASSES.other)[LANG === 'en' ? 1 : 0];
