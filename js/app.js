// Finanças da Família — app principal (JavaScript puro, sem build e sem CDN).

import {
  $, $$, esc, uid, money, pct, parseAmount, round2, todayISO, currentMonth, monthOf,
  addMonths, monthLabel, monthShort, dayLabel, shortDate, monthProgress, daysInMonth, pad, debounce,
  download, normDesc, dateLocale,
} from './util.js';
import {
  store, newHousehold, mergeData, normalize, migrate, meta, base, rateFor, baseAmount,
  categoriesSorted, groupsOf, txOfMonth, budgetFor, monthSummary, recurringDueIn,
  guessCategory, ruleFor, ruleKey, recentCategories, newTxDefaults, CURRENCIES, INV_CLASSES, invEntriesOf, invStats,
  netWorthAt, toBase, MARKETS, MARKET_CURRENCY, MARKET_CLASS, quoteKey, unitsTimeline, invTimeline,
  ensureTemplateCategory, fxTransferCost, accountBalance, netWorthBreakdown, invLatest, savingsDest,
  txParts, isSplit, txHasCategory, byCategoryRows, normalizeSplits,
} from './store.js';
import { estimate, quarterlyPlan, taxParams, parsePaystub } from './tax.js';
import { cashForecast, cardPayFrom, addDays, billDueOn } from './forecast.js';
import { classifyTransfer } from './importxfer.js';
import { findDuplicates, manualMatch } from './dupes.js';
import { GitHubStore, makeInvite, parseInvite, serialize } from './github.js';
import { parseCSV, guessMapping, rowsToTx, toCSV } from './csv.js';
import { ratesOn, rateFromBRL, fxTable } from './fx.js';
import { parseInvestmentsCsv, similarity } from './invimport.js';
import {
  placeKey, placeLabel, hasCity, normPlace, countryName, countryFlag, usedPlaces, searchCities, resolveTyped, pickPlace, citiesOf, topCities,
  parseStatementPlace, parseCityCell, parseReceiptPlace, spendByPlace, onlineCity, suggestedGroups, confirmPlace,
} from './places.js';
import { t, setLang, lang, catName, catHint, catDefaults, groupName, className } from './i18n.js';
import {
  INST, NETWORKS, CARD_COLORS, iconUrls, initials, monoColor, searchInstitutions, imageToDataUrl, openStatement,
} from './institutions.js';

// ---------------------------------------------------------------------
// Estado de tela (não sincronizado)
// ---------------------------------------------------------------------
const S = {
  view: 'painel',
  month: currentMonth(),
  q: '',
  f: { cat: '', person: '', account: '', type: '' },
  budgetTab: 'mes',
  budgetEdit: 'padrao',
  sync: { status: 'local', msg: '' },
  imp: null,
  onboarding: null,
  geo: { period: 'tudo', cc: '', sel: null, view: null, all: false }, // relatório "Gastos no mapa"
  connectMode: null,
  showArchived: false,
  fxBusy: false,
  instQ: '',
  instTab: 'US',
  hideEmpty: (() => { try { return !!localStorage.getItem('ff.hideEmpty'); } catch { return false; } })(),
  // Mês em resumo: 'mtd' = só o que já está lançado até hoje; 'proj' = como o mês deve fechar (inclui contas fixas a lançar)
  mView: (() => { try { return localStorage.getItem('ff.mView') === 'mtd' ? 'mtd' : 'proj'; } catch { return 'proj'; } })(),
};

const APP_VERSION = '5.24';
const svg = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  painel: svg('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
  lancamentos: svg('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>'),
  orcamento: svg('<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>'),
  investimentos: svg('<path d="M3 20h18"/><path d="M5 16l4-5 4 3 6-8"/><path d="M15 6h4v4"/>'),
  relatorios: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  recorrentes: svg('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>'),
  metas: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>'),
  impostos: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h7M9 16h7M9 8h3"/>'),
  ajustes: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  mais: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
};
const VIEWS = {
  painel: { label: 'Painel' },
  lancamentos: { label: 'Lançamentos' },
  orcamento: { label: 'Orçamento' },
  relatorios: { label: 'Relatórios' },
  investimentos: { label: 'Investimentos' },
  recorrentes: { label: 'Contas fixas' },
  metas: { label: 'Metas' },
  impostos: { label: 'Impostos' },
  ajustes: { label: 'Ajustes' },
  mais: { label: 'Mais', mobileOnly: true },
};

const fm = (v, o) => money(v, base(), store.device.numberLocale, o);
const fmc = (v, cur) => money(v, cur, store.device.numberLocale);
const fmc0 = (v, cur) => money(v, cur, store.device.numberLocale, { cents: false });
const fm0 = (v) => fm(v, { cents: false });
const fmRate = (v) => new Intl.NumberFormat(store.device.numberLocale, { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(v);
const CLASS_ICON = { cash: '💵', fixed: '🏛️', stocks: '📈', funds: '🧺', pension: '🏖️', crypto: '🪙', realestate: '🏠', other: '💼' };
const invIcon = (inv) => inv.icon || CLASS_ICON[inv.class] || '📈';
const NO_CAT = { id: '', name: 'Sem categoria', icon: '❔', group: 'Outros', type: 'expense' };
const cat = (id) => store.get('categories', id) || NO_CAT;
const cname = (c) => (c === NO_CAT ? t('Sem categoria') : catName(c));
const account = (id) => store.get('accounts', id);

// ---------- Contas: tipo e ícone ----------
function acctKind(a) {
  if (a.kind) return a.kind;
  if (/cartao|card/.test(a.id)) return 'card';
  if (/dinheiro|cash/.test(a.id)) return 'cash';
  return 'bank';
}
/** Ícone de uma instituição/conta: imagem própria › ícone do site oficial › monograma › emoji. */
function logoHtml({ logo, inst, name, emoji }, cls = '') {
  if (logo) return `<span class="logo-box ${cls}"><img class="logo-img" src="${esc(logo)}" alt=""></span>`;
  const it = INST[inst];
  if (it) {
    const [u1, u2] = iconUrls(it.domain);
    return `<span class="logo-box ${cls}" data-mono="${esc(initials(it.name))}" data-color="${monoColor(it.id)}"><img class="logo-img" src="${u1}" data-alt="${u2}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  }
  if (emoji) return `<span class="logo-box emoji ${cls}">${esc(emoji)}</span>`;
  return `<span class="logo-box mono ${cls}" style="background:${monoColor(name)}">${esc(initials(name))}</span>`;
}
const acctLogo = (a, cls = '') => logoHtml({ logo: a.logo, inst: a.inst, name: a.name, emoji: a.inst ? '' : a.icon }, cls);

function cardTile(a, { withStatement = true } = {}) {
  const color = CARD_COLORS[a.color] || CARD_COLORS.graphite;
  const light = ['silver', 'white', 'gold', 'platinum'].includes(a.color);
  let st = '';
  if (withStatement) {
    const s = openStatement(Number(a.closingDay) || 0, Number(a.dueDay) || 0, todayISO());
    if (s) {
      const total = store.list('transactions').filter((tx) => tx.accountId === a.id && tx.type !== 'transfer' && tx.date >= s.start && tx.date <= s.end)
        .reduce((acc, tx) => acc + (tx.type === 'income' ? -1 : 1) * (Number(tx.amount) || 0), 0);
      st = `<div class="cc-st"><span>${t('Fatura aberta')}</span><b class="amt-line">${flag(a.currency)}${fmc(total, a.currency || base())}</b>
        <small>${t('fecha {d}', { d: shortDate(s.end).slice(0, 5) })}${s.due ? ` · ${t('vence {d}', { d: shortDate(s.due).slice(0, 5) })}` : ''}</small></div>`;
    }
  }
  return `<button class="cc ${light ? 'light' : ''}" style="--cc:${color}" data-act="editAccount" data-id="${a.id}">
    <span class="cc-top">${acctLogo(a, 'sm')}<span class="cc-name">${esc(a.name)}</span>${flag(a.currency)}</span>
    <span class="cc-num">•••• ${esc(a.last4 || '····')}</span>
    <span class="cc-bottom"><span>${esc(personName(a.personId))}</span>${a.network ? `<span class="cc-net">${esc(NETWORKS[a.network] || a.network)}</span>` : ''}</span>
  </button>${st}`;
}
const plural = (n, one, many) => t(n === 1 ? one : many, { n });

function personName(id) {
  if (!id || id === 'fam') return t('Família');
  return meta().people.find((p) => p.id === id)?.name || '—';
}

// =====================================================================
// Inicialização
// =====================================================================
function init() {
  store.load();
  setLang(store.device.lang);
  applyTheme();
  // Com sincronização, a migração roda depois de baixar os dados (evita migrar uma cópia velha).
  if (store.data && !store.device.sync?.token && migrate(store.data)) store.markChanged(t('Migração do plano de categorias'));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  bindGlobalEvents();
  trackViewport();
  store.subscribe((kind) => {
    scheduleRender(kind);
    if (kind === 'local') scheduleSync();
  });
  window.addEventListener('hashchange', () => { readHash(); render(); });
  readHash();
  setupSync();
  render();
  if (store.ready) {
    if (gh) syncNow({ silent: true });
    else autoFx();
  }
  setInterval(() => { if (document.visibilityState === 'visible') syncNow({ silent: true }); }, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow({ silent: true });
  });
  window.addEventListener('online', () => (gh ? syncNow({ silent: true }) : autoFx()));
}

/** Área visível da tela em variáveis CSS. No iPhone o teclado não encolhe a página, então a janela
 *  (modal) usa estes valores para ficar acima do teclado, com o botão Salvar à vista. */
function trackViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement.style;
  const set = () => {
    if (Math.abs(vv.scale - 1) > 0.01) return; // com zoom de pinça, mantém o último valor
    root.setProperty('--vv-h', vv.height + 'px');
    root.setProperty('--vv-top', vv.offsetTop + 'px');
  };
  vv.addEventListener('resize', set);
  vv.addEventListener('scroll', set);
  set();
}

function readHash() {
  const v = location.hash.replace(/^#\/?/, '').split('?')[0];
  if (VIEWS[v]) S.view = v;
}
function go(view) {
  if (location.hash !== '#/' + view) location.hash = '#/' + view;
  else { S.view = view; render(); }
  window.scrollTo(0, 0);
}

function applyTheme() {
  const th = store.device.theme || 'auto';
  if (th === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', th);
}

// =====================================================================
// Câmbio automático (uma vez por dia útil; quem abrir primeiro atualiza para todos)
// =====================================================================
async function autoFx({ force = false } = {}) {
  if (!store.ready || meta().fxAuto === false && !force) return;
  if (!navigator.onLine) return;
  const last = store.device.fxCheckedAt || 0;
  if (!force && Date.now() - last < 3 * 3600e3) return;
  try {
    S.fxBusy = true;
    const r = await ratesOn(todayISO());
    store.device.fxCheckedAt = Date.now();
    store.saveDevice();
    const table = fxTable(r.brlPer, base(), Object.keys(CURRENCIES));
    const cur = meta().fx || {};
    const differs = Object.entries(table).some(([k, v]) => Math.abs((cur[k] || 0) - v) > 1e-6);
    if (r.date !== meta().fxDate || differs) {
      store.setMeta({ fx: { ...cur, ...table }, fxDate: r.date, fxSource: r.source },
        t('Câmbio atualizado ({src}, {d})', { src: r.source, d: shortDate(r.date) }));
    }
    if (force) toast(t('Câmbio atualizado ({src}, {d})', { src: r.source, d: shortDate(r.date) }));
  } catch (e) {
    if (force) toast(e.message, 'err');
  } finally {
    S.fxBusy = false;
  }
}

/** Preenche o câmbio do formulário de lançamento com a cotação oficial da data. */
async function fillFxForDate(f) {
  const cur = f.currency.value;
  const note = f.querySelector('.fx-src');
  if (cur === base() || f.fx.dataset.manual === '1') return;
  const date = f.date.value || todayISO();
  note.textContent = t('buscando cotação…');
  try {
    const r = await ratesOn(date);
    if (f.currency.value !== cur || f.fx.dataset.manual === '1') return;
    const rate = rateFromBRL(r.brlPer, cur, base());
    if (!rate) throw new Error('—');
    f.fx.value = rate;
    note.textContent = `${r.source} · ${shortDate(r.date)}`;
    updateFx(f);
    updateXfer(f);
  } catch {
    note.textContent = t('cotação do dia indisponível — usando a dos Ajustes');
  }
}

// =====================================================================
// Sincronização
// =====================================================================
let gh = null;
let syncing = false;
let syncAgain = false;

function setupSync() {
  gh = store.device.sync?.token ? new GitHubStore(store.device.sync) : null;
  S.sync = gh ? { status: store.dirty ? 'pending' : 'ok' } : { status: 'local' };
}

const scheduleSync = debounce(() => syncNow({ silent: true }), 1500);

function commitMessage(labels) {
  const who = personName(store.device.me);
  if (!labels.length) return `${who}: ${t('sincronização')}`;
  const head = labels.slice(0, 3).join('; ');
  return `${who}: ${head}${labels.length > 3 ? ` (+${labels.length - 3})` : ''}`;
}

async function syncNow({ silent = false } = {}) {
  if (!gh || !store.data) { S.sync = { status: 'local' }; paintSync(); return; }
  if (syncing) { syncAgain = true; return; }
  if (!navigator.onLine) { S.sync = { status: 'offline' }; paintSync(); return; }
  syncing = true;
  S.sync = { status: 'syncing' };
  paintSync();
  try {
    for (let attempt = 0; ; attempt++) {
      const remote = await gh.read();
      // Bloco síncrono: mescla com o estado local mais recente.
      const labels = store.changeLog.slice();
      const { data, pushNeeded: merged, pulled } = mergeData(store.data, remote?.data);
      const migrated = migrate(data);
      if (migrated) labels.push(t('Migração do plano de categorias'));
      const pushNeeded = merged || migrated;
      store.data = data;
      store.saveData();
      store.dirty = false;
      store.changeLog = [];
      store.saveDevice();
      if (pulled || migrated) store.emit('remote');
      if (!pushNeeded && remote) break;
      try {
        await gh.write(data, remote?.sha, commitMessage(labels));
        break;
      } catch (e) {
        store.changeLog = labels.concat(store.changeLog);
        store.dirty = true;
        store.saveDevice();
        if (e.conflict && attempt < 4) continue; // outra pessoa gravou no meio: relê e mescla
        throw e;
      }
    }
    store.device.lastSync = Date.now();
    if (gh?.tokenExpiry && /^\d{4}-\d{2}-\d{2}$/.test(gh.tokenExpiry)) store.device.tokenExpiry = gh.tokenExpiry;
    store.saveDevice();
    S.sync = { status: store.dirty ? 'pending' : 'ok' };
    loadQuotes().then(scheduleQuoteRetry);
    flushReceipts();
  } catch (e) {
    S.sync = { status: e.status === 0 ? 'offline' : 'error', msg: t(e.message) };
    if (!silent) toast(t(e.message), 'err');
  } finally {
    syncing = false;
    paintSync();
    if (syncAgain || store.dirty) { syncAgain = false; if (store.dirty) scheduleSync(); }
  }
  autoFx();
}

function syncChip() {
  const s = S.sync.status;
  const last = store.device.lastSync
    ? new Date(store.device.lastSync).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) : '';
  const map = {
    local: [t('Só neste aparelho'), 'muted'],
    ok: [t('Sincronizado {h}', { h: last }), 'ok'],
    syncing: [t('Sincronizando…'), 'busy'],
    pending: [t('Alterações pendentes'), 'warn'],
    offline: [t('Offline — salvo no aparelho'), 'warn'],
    error: [t('Erro de sincronização'), 'err'],
  };
  const [txt, cls] = map[s] || map.local;
  const title = S.sync.msg ? ` title="${esc(S.sync.msg)}"` : '';
  return `<button class="sync-chip ${cls}" data-act="${s === 'local' ? 'goSyncSettings' : 'syncNow'}"${title}>
    <span class="dot"></span><span class="txt">${esc(txt)}</span></button>`;
}
function paintSync() {
  $$('.sync-slot').forEach((el) => { el.innerHTML = syncChip(); });
}

// =====================================================================
// Renderização
// =====================================================================
let renderQueued = false;
let renderOnBlur = false;
function scheduleRender(kind) {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    // Dados chegaram do outro aparelho enquanto alguém digita em um formulário
    // da tela (ex.: Ajustes): espera sair do campo para não apagar o que foi digitado.
    if (kind === 'remote' && document.activeElement?.closest('#main form')) {
      if (!renderOnBlur) {
        renderOnBlur = true;
        document.addEventListener('focusout', () => { renderOnBlur = false; setTimeout(render, 0); }, { once: true });
      }
      return;
    }
    render();
  });
}

function render() {
  const app = $('#app');
  const tipEl = $('#tip');
  if (tipEl) tipEl.hidden = true; // o elemento do gráfico some ao redesenhar; o balão não pode ficar preso
  if (!store.ready) { app.className = 'onboarding'; app.innerHTML = renderOnboarding(); return; }
  if (!store.device.me && meta().people.length) { app.className = 'onboarding'; app.innerHTML = renderWhoAmI(); return; }

  // Preserva foco/caret ao redesenhar (ex.: busca e campos de orçamento).
  const ae = document.activeElement;
  const focusId = ae && ae.id && app.contains(ae) ? ae.id : null;
  const sel = focusId && 'selectionStart' in ae ? [ae.selectionStart, ae.selectionEnd] : null;
  const scrollY = window.scrollY;

  app.className = 'shell';
  app.innerHTML = `
    <aside class="sidebar">
      <div class="brand"><span class="logo">$</span><div><b>${esc(meta().household)}</b><small>${t('Finanças da família')}</small></div></div>
      <nav>${Object.entries(VIEWS).filter(([, v]) => !v.mobileOnly).map(([k, v]) =>
        `<a href="#/${k}" class="${S.view === k ? 'active' : ''}"><span class="ic">${ICON[k]}</span>${t(v.label)}</a>`).join('')}</nav>
      <button class="btn primary block" data-act="newTx">+ ${t('Novo lançamento')}</button>
      <div class="sync-slot">${syncChip()}</div>
      <div class="me">${t('Neste aparelho:')} <b>${esc(personName(store.device.me))}</b></div>
    </aside>
    <main id="main">${renderView()}</main>
    <nav class="tabbar">
      ${tab('painel')}${tab('lancamentos')}
      <button class="tab-add" data-act="newTx" aria-label="${t('Novo lançamento')}">+</button>
      ${tab('orcamento')}${tab('mais', ['mais', 'relatorios', 'investimentos', 'recorrentes', 'metas', 'impostos', 'ajustes'])}
    </nav>`;

  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) {
      el.focus({ preventScroll: true });
      if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch { /* */ }
    }
  }
  window.scrollTo(0, scrollY);
  if (S.view === 'relatorios') paintGeo();
}

function tab(k, actives = [k]) {
  return `<a href="#/${k}" class="tab ${actives.includes(S.view) ? 'active' : ''}"><span class="ic">${ICON[k]}</span><span>${t(VIEWS[k].label)}</span></a>`;
}

function renderView() {
  switch (S.view) {
    case 'lancamentos': return viewTransactions();
    case 'orcamento': return viewBudget();
    case 'investimentos': return viewInvestments();
    case 'recorrentes': return viewRecurring();
    case 'metas': return viewGoals();
    case 'ajustes': return viewSettings();
    case 'mais': return viewMore();
    case 'relatorios': return viewReports();
    case 'impostos': return viewTaxes();
    default: return viewDashboard();
  }
}

function pageHeader(title, { month = true, actions = '' } = {}) {
  return `<header class="page-head">
    <div class="ph-title"><h1>${title}</h1><div class="sync-slot mobile-only">${syncChip()}</div></div>
    <div class="ph-tools">
      ${month ? `<div class="month-nav">
        <button class="icon-btn" data-act="month" data-d="-1" aria-label="${t('Mês anterior')}">‹</button>
        <button class="month-label" data-act="month" data-d="0" title="${t('Voltar para o mês atual')}">${monthLabel(S.month)}</button>
        <button class="icon-btn" data-act="month" data-d="1" aria-label="${t('Próximo mês')}">›</button>
      </div>` : ''}
      ${actions}
    </div>
  </header>`;
}

// ---------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------
/** Categorias com conta fixa ativa no mês: são pagas de uma vez, então não têm "ritmo". */
function fixedCats(mk) {
  return new Set(recurringDueIn(mk).filter((d) => d.rec.type !== 'income').map((d) => d.rec.categoryId));
}
const paceOf = (c, mk, prog, fixed) => (c.type !== 'expense' || c.savings || fixed.has(c.id) ? null : prog);

function viewDashboard() {
  const mk = S.month;
  const isCurM = mk === currentMonth();
  const mtd = isCurM && S.mView === 'mtd';
  const s = monthSummary(mk, mtd ? todayISO() : '');
  const prog = monthProgress(mk);
  const expCats = categoriesSorted('expense');
  const fixed = fixedCats(mk);
  const due = recurringDueIn(mk);
  const pending = mtd ? [] : due.filter((d) => !d.posted);
  // Projetado: o lançado mais as contas fixas ainda não lançadas, por categoria
  const pendBy = {};
  for (const d of pending) pendBy[d.rec.categoryId] = (pendBy[d.rec.categoryId] || 0) + baseAmount({ amount: d.rec.amount, currency: d.rec.currency });

  let budTotal = 0, budSpent = 0, fixedBud = 0;
  const alerts = [];
  for (const c of expCats) {
    if (c.savings) continue;
    const b = budgetFor(c.id, mk);
    const sp = (s.byCat[c.id] || 0) + (pendBy[c.id] || 0);
    budTotal += b;
    budSpent += sp;
    if (fixed.has(c.id)) fixedBud += b;
    if (b > 0 && sp > b) alerts.push({ c, sp, b, kind: 'over' });
    else if (mtd && b > 0 && !fixed.has(c.id) && prog < 1 && sp / b > prog + 0.15 && sp / b > 0.5) alerts.push({ c, sp, b, kind: 'pace' });
    else if (!b && sp > 0) alerts.push({ c, sp, b, kind: 'nobudget' });
  }
  const prio = { over: 0, pace: 1, nobudget: 2 };
  alerts.sort((a, b) => prio[a.kind] - prio[b.kind] || (b.sp - b.b) - (a.sp - a.b));
  // Ritmo esperado: contas fixas contam inteiras; o resto proporcional aos dias.
  const paceAmt = fixedBud + (budTotal - fixedBud) * prog;
  const paceTotal = budTotal ? paceAmt / budTotal : prog;

  const pendingExp = pending.filter((d) => d.rec.type !== 'income')
    .reduce((acc, d) => acc + baseAmount({ amount: d.rec.amount, currency: d.rec.currency }), 0);

  const pendingInc = pending.filter((d) => d.rec.type === 'income')
    .reduce((acc, d) => acc + baseAmount({ amount: d.rec.amount, currency: d.rec.currency }), 0);
  const incProj = s.income + pendingInc, expProj = s.expense + pendingExp;
  const netProj = incProj - expProj; // mesma conta do "saldo do mês" (poupança/investimento não é gasto)
  const rateProj = incProj > 0 ? netProj / incProj : null;
  const isCur = mk === currentMonth();
  const fc = isCur ? cashForecast(30) : [];
  const drillKpi = (label, val, type) => `<button type="button" class="mk drill" data-act="monthDrill" data-v="${type}" data-m="${mk}" data-mode="${mtd ? 'mtd' : 'proj'}" aria-label="${t('Ver as transações de {k}', { k: label })}">
    <span><i class="dot ${type === 'income' ? 'inc' : 'exp'}"></i>${label} <i class="drill-ic">›</i></span><b>${fm0(val)}</b></button>`;
  const scale = Math.max(incProj, expProj, 1);
  const paceTxt = !mtd && isCurM
    ? (budSpent <= budTotal ? `<span class="muted">${t('deve sobrar {v}', { v: fm0(budTotal - budSpent) })}</span>` : `<span class="neg">${t('deve estourar {v}', { v: fm0(budSpent - budTotal) })}</span>`)
    : prog < 1 && prog > 0
    ? (budSpent <= paceAmt + 1 ? `<span class="muted">${t('dentro do ritmo')}</span>` : `<span class="neg">${t('{v} acima do ritmo', { v: fm0(budSpent - paceAmt) })}</span>`)
    : budSpent <= budTotal ? `<span class="muted">${t('Sobrou {v}', { v: fm0(budTotal - budSpent) })}</span>` : `<span class="neg">${t('Estourou {v}', { v: fm0(budSpent - budTotal) })}</span>`;
  const budAlerts = alerts.filter((a) => a.kind !== 'nobudget');

  return `${pageHeader(t('Painel'))}
  ${attentionSection(mk, due, fc)}
  <section class="card month-card">
    <div class="card-head"><h2>${t('Mês em resumo')}</h2>${isCurM ? `<div class="seg mini" role="tablist" aria-label="${t('Mostrar')}">
      <button type="button" role="tab" aria-selected="${mtd}" class="${mtd ? 'on' : ''}" data-act="mView" data-v="mtd" title="${t('Só o que já está lançado, com data até hoje')}">${t('Até hoje')}</button>
      <button type="button" role="tab" aria-selected="${!mtd}" class="${mtd ? '' : 'on'}" data-act="mView" data-v="proj" title="${t('Como o mês deve fechar: o lançado mais as contas fixas a lançar')}">${t('Mês projetado')}</button></div>`
      : `<a href="#/relatorios" class="link">${t('Relatórios')}</a>`}</div>
    <div class="mk3">
      ${drillKpi(t('Receitas'), incProj, 'income')}
      ${drillKpi(t('Despesas'), expProj, 'expense')}
      <div class="mk"><span>${t('Saldo')}</span><b class="${netProj < 0 ? 'neg' : 'pos'}">${fm0(netProj)}</b>${rateProj != null && rateProj > 0 ? `<small>${t('poupança {p}', { p: pct(rateProj) })}</small>` : ''}</div>
    </div>
    <div class="ie-bars" role="img" aria-label="${esc(`${t('Receitas')} ${fm0(incProj)} · ${t('Despesas')} ${fm0(expProj)}`)}">
      <i class="inc" style="width:${((incProj / scale) * 100).toFixed(1)}%"></i><i class="exp" style="width:${((expProj / scale) * 100).toFixed(1)}%"></i>
    </div>
    ${budTotal ? `<div class="big-progress">
      <div class="bp-nums"><b>${t('Orçamento')}</b> ${fm0(budSpent)} ${t('de')} ${fm0(budTotal)} · ${paceTxt}<a href="#/orcamento" class="link">${t('Ver')}</a></div>
      ${progressBar(budSpent, budTotal, !mtd && isCurM ? undefined : paceTotal)}
      ${budAlerts.length ? `<ul class="alerts">${budAlerts.slice(0, 3).map((a) => `
        <li class="${a.kind}"><span class="a-ic">${a.kind === 'over' ? '▲' : '◆'}</span>
          <span class="a-name">${esc(a.c.icon)} ${esc(cname(a.c))}</span>
          <span class="a-txt">${a.kind === 'over' ? (!mtd && isCurM ? t('deve estourar {v}', { v: fm0(a.sp - a.b) }) : t('estourou {v}', { v: fm0(a.sp - a.b) })) : t('{p} usado', { p: pct(a.sp / a.b) })}</span></li>`).join('')}</ul>` : ''}
    </div>` : ''}
  </section>

  ${isCur ? nextDaysSection(mk, due, fc) : upcomingSection(mk, due)}
  ${netWorthCard(mk)}
  ${goalsMini() ? `<section class="card">${goalsMini()}</section>` : ''}`;
}

/** O que pede ação agora: token, itens para revisar, conta que fica negativa, contas atrasadas, faturas vencendo. */
function attentionSection(mk, due, fc) {
  const items = [];
  const n = tokenDaysLeft();
  if (n != null && n <= 30) {
    items.push(`<a class="at neg" href="#/ajustes"><span class="at-ic">🔑</span><span class="at-t">${n < 0 ? t('O token do GitHub deste aparelho venceu') : t('O token do GitHub deste aparelho vence em {n} dias', { n })}</span><span class="at-go">${t('Renovar')} ›</span></a>`);
  }
  const rv = reviewList().length;
  const nd = dupGroups().length;
  if (nd) items.push(`<a class="at warn" href="#/lancamentos" data-act="goDupes"><span class="at-ic">⧉</span><span class="at-t">${plural(nd, '{n} possível lançamento duplicado', '{n} possíveis lançamentos duplicados')}</span><span class="at-go">${t('Conferir')} ›</span></a>`);
  if (rv) items.push(`<a class="at warn" href="#/lancamentos" data-act="goReview"><span class="at-ic"><b class="rb-n">${rv}</b></span><span class="at-t">${plural(rv, 'lançamento para revisar', 'lançamentos para revisar')}</span><span class="at-go">›</span></a>`);
  if (mk === currentMonth()) {
    for (const r of fc) {
      if (!r.tracked || r.min >= 0) continue;
      items.push(`<button type="button" class="at neg" data-act="nextTab" data-v="saldo" data-id="${r.acc.id}"><span class="at-ic">⚠️</span><span class="at-t">${t('{a} fica negativa em {d}', { a: esc(r.acc.name), d: shortDate(r.minDate).slice(0, 5) })}</span><span class="at-go"><b>${fmc0(r.min, r.currency)}</b> ›</span></button>`);
    }
    const today = Number(todayISO().slice(8, 10));
    const late = due.filter((d) => !d.posted && Math.min(d.rec.day || 1, daysInMonth(mk)) < today);
    if (late.length) items.push(`<button type="button" class="at warn" data-act="nextTab" data-v="contas"><span class="at-ic">⏰</span><span class="at-t">${plural(late.length, '{n} conta fixa atrasada', '{n} contas fixas atrasadas')}</span><span class="at-go">›</span></button>`);
    const soon = addDays(todayISO(), 7);
    for (const r of fc) {
      for (const e of r.events) {
        if (e.kind !== 'card' || e.partial || e.dueDate > soon) continue;
        items.push(`<button type="button" class="at ${e.late ? 'neg' : ''}" data-act="nextTab" data-v="saldo" data-id="${r.acc.id}"><span class="at-ic">💳</span><span class="at-t">${t('Fatura {c}', { c: esc(e.label) })}</span><span class="at-go"><span class="${e.late ? 'neg' : ''}">${e.late ? `${t('atrasada')} · ` : ''}${shortDate(e.dueDate).slice(0, 5)}</span> · <b>${fmc0(-e.amount, r.currency)}</b> ›</span></button>`);
      }
    }
  }
  return items.length ? `<nav class="attn" aria-label="${t('Pede atenção')}">${items.join('')}</nav>` : '';
}

/** Mês atual: um cartão com duas abas — contas fixas a lançar e saldo previsto por conta. */
function nextDaysSection(mk, due, fc) {
  const rows = fc.filter((r) => r.tracked);
  const pend = due.filter((d) => !d.posted);
  const today = Number(todayISO().slice(8, 10));
  const soonN = pend.filter((d) => Math.min(d.rec.day || 1, daysInMonth(mk)) <= today + 7).length;
  const tab = rows.length ? (S.nextTab || 'contas') : 'contas';
  const tabBtn = (v, label) => `<button type="button" role="tab" aria-selected="${tab === v}" class="${tab === v ? 'on' : ''}" data-act="nextTab" data-v="${v}">${label}</button>`;
  return `<section class="card next-card" id="proximos">
    <div class="card-head"><h2>${t('Próximos dias')}</h2>${tab === 'contas' ? `<a href="#/recorrentes" class="link">${t('Ver todas')}</a>` : ''}</div>
    ${rows.length ? `<div class="seg" role="tablist">${tabBtn('contas', `${t('Contas a lançar')}${soonN ? ` <b class="cnt">${soonN}</b>` : ''}`)}${tabBtn('saldo', t('Saldo por conta'))}</div>` : ''}
    ${tab === 'saldo' ? forecastBody(rows) : dueBody(mk, due)}
  </section>`;
}

// ---------- Saldo previsto por conta (próximos 30 dias): hoje → fim; detalhe ao tocar ----------
function forecastBody(rows) {
  const open = S.fcOpen || (S.fcOpen = {});
  const until = rows[0].until;
  const ev = (e, cur) => `<li class="${e.late ? 'late' : ''}">
      <span class="fc-d">${shortDate(e.date).slice(0, 5)}</span>
      <span class="fc-l">${e.kind === 'card' ? `💳 ${t('Fatura {c}', { c: esc(e.label) })}` : esc(e.label)}${e.late ? ` <small class="neg">${t('atrasada')}</small>` : ''}${e.partial ? ` <small class="muted">${t('parcial')}</small>` : ''}${e.variable ? ' <small class="muted">~</small>' : ''}</span>
      <span class="fc-v ${e.amount < 0 ? '' : 'pos'}">${e.amount > 0 ? '+' : '−'}${fmc0(Math.abs(e.amount), cur)}</span>
      <span class="fc-r ${e.running < 0 ? 'neg' : ''}">${fmc0(e.running, cur)}</span></li>`;
  return `<div class="fc-cols muted"><span></span><span>${t('Hoje')}</span><span>${t('Em {d}', { d: shortDate(until).slice(0, 5) })}</span></div>
    <ul class="fc-list">${rows.map((r) => {
      const cur = r.currency;
      const isOpen = open[r.acc.id] ?? r.min < 0;
      return `<li class="${isOpen ? 'open' : ''}">
        <button type="button" class="fc-h" ${r.events.length ? `data-act="fcToggle" data-id="${r.acc.id}" data-open="${isOpen ? 1 : 0}" aria-expanded="${isOpen}"` : 'disabled'}>
          <span class="fc-name">${acctLogo(r.acc, 'xs')}<span>${esc(r.acc.name)}</span></span>
          <span class="fc-now">${flag(cur)}${fmc0(r.start, cur)}</span>
          <b class="fc-end ${r.end < 0 ? 'neg' : ''}">${fmc0(r.end, cur)}</b>
          ${r.min < 0 ? `<small class="fc-min neg">${t('mínimo {v} em {d}', { v: fmc0(r.min, cur), d: shortDate(r.minDate).slice(0, 5) })}</small>` : ''}
        </button>
        ${isOpen && r.events.length ? `<ul class="fc-events">${r.events.map((e) => ev(e, cur)).join('')}</ul>` : ''}
      </li>`;
    }).join('')}</ul>`;
}

/** Contas fixas pendentes nos próximos 7 dias (e as atrasadas do mês). Em outros meses: todas as pendentes. */
function dueBody(mk, due) {
  if (!due.length) return `<p class="empty">${t('Cadastre aluguel, escola, internet… e lance todo mês com um toque.')} <a href="#/recorrentes" class="link">${t('Cadastrar')}</a></p>`;
  const isCur = mk === currentMonth();
  const today = Number(todayISO().slice(8, 10));
  const dayOf = (r) => Math.min(r.day || 1, daysInMonth(mk));
  const pend = due.filter((d) => !d.posted);
  const soon = isCur ? pend.filter((d) => dayOf(d.rec) <= today + 7) : pend;
  const row = ({ rec }) => {
    const inc = rec.type === 'income';
    const late = isCur && dayOf(rec) < today;
    return `<li class="${late ? 'late' : ''}">
      <span class="d-day">${pad(dayOf(rec))}</span>
      <span class="d-name">${esc(cat(rec.categoryId).icon)} ${esc(rec.desc)}${late ? ` <em class="tag warn">${t('atrasada')}</em>` : ''}</span>
      <span class="d-amt ${inc ? 'pos' : ''}">${flag(rec.currency)}${inc ? '+' : ''}${fmc(rec.amount, rec.currency || base())}${rec.variable ? '<em>~</em>' : ''}</span>
      <button class="btn sm" data-act="postRecurring" data-id="${rec.id}">${inc ? t('Receber') : t('Lançar')}</button></li>`;
  };
  return `${soon.length ? `<ul class="due-list">${soon.sort((a, b) => dayOf(a.rec) - dayOf(b.rec)).map(row).join('')}</ul>`
      : `<p class="ok-note">✓ ${isCur ? t('Nada a lançar nos próximos 7 dias.') : t('Nada pendente.')}</p>`}
    ${soon.filter((d) => !d.rec.variable).length > 1 ? `<button class="btn ghost sm" data-act="postAllRecurring">${t('Lançar todas as de valor fixo')}</button>` : ''}`;
}

function upcomingSection(mk, due) {
  return `<section class="card">
    <div class="card-head"><h2>${t('Contas fixas pendentes')}</h2><a href="#/recorrentes" class="link">${t('Ver todas')}</a></div>
    ${dueBody(mk, due)}
  </section>`;
}

// ---------- Patrimônio: total + variação; composição (contas, cartões, investimentos) fechada até tocar ----------
function netWorthCard(mk) {
  const invs = store.list('investments');
  const nb = netWorthBreakdown();
  const accIn = nb.accounts.filter((r) => r.status === 'in');
  if (!invs.length && !accIn.length) return netWorthSection(mk);
  const cm = currentMonth();
  const nw = (m) => netWorthAt(m, m === cm);
  const now = nw(mk), pm = nw(addMonths(mk, -1));
  const hasNW = (m) => invs.some((inv) => invTimeline(inv).some((x) => x.date <= `${m}-31`));
  const brl = rateFor('BRL');
  const head = `<div class="card-head"><h2>${t('Patrimônio')}</h2><a href="#/relatorios" class="link">${t('Detalhes')}</a></div>
    <div class="nw-row"><b class="nw-big">${fm0(now)}</b>${base() !== 'BRL' ? `<small class="muted">≈ ${fmc0(now * brl, 'BRL')}</small>` : ''}</div>
    ${hasNW(addMonths(mk, -1)) ? `<div class="vars">${varLine(t('vs. fim de {m}', { m: monthLabel(addMonths(mk, -1), true) }), now, pm)}</div>` : ''}`;
  if (mk !== cm) return `<section class="card nw-compact">${head}</section>`;

  const open = S.nwOpen || (S.nwOpen = {});
  const shown = accIn.filter((r) => Math.abs(r.base) >= 0.5); // sem saldo inicial ou zerado: só em Ajustes
  const name = (logo, label, title = '') => `<div class="nw-n"${title ? ` title="${esc(title)}"` : ''}>${logo}<span>${label}</span></div>`;
  const own = (v, cur) => (cur === base() ? '' : `${flag(cur)}${fmc0(v, cur)}`);
  const cells = (first, mid, last, cls = '') => (mid ? `<td>${first}</td><td class="num">${mid}</td>` : `<td colspan="2">${first}</td>`) + `<td class="num ${cls}">${last}</td>`;
  const accRow = (r) => `<tr class="leaf">${cells(name(acctLogo(r.acc, 'xs'), esc(r.acc.name)), own(r.value, r.currency), fm0(r.base), r.base < 0 ? 'neg' : '')}</tr>`;
  const banks = shown.filter((r) => !r.card), cards = shown.filter((r) => r.card);
  const sum = (rows) => rows.reduce((a, r) => a + r.base, 0);
  const group = (key, label, rows, body) => rows.length ? `
    <tbody class="nw-g">
      <tr class="g-head" data-act="nwToggle" data-k="${key}" aria-expanded="${!!open[key]}"><th colspan="2">${name(`<span class="caret">${open[key] ? '▾' : '▸'}</span>`, `${esc(label)} <small class="muted">· ${rows.length}</small>`)}</th><th class="num ${sum(rows) < 0 ? 'neg' : ''}">${fm0(sum(rows))}</th></tr>
      ${open[key] ? body : ''}
    </tbody>` : '';
  const classes = INV_CLASSES.map((k) => [k, nb.investments.filter((r) => (r.inv.class || 'other') === k).sort((a, b) => b.base - a.base)]).filter(([, rows]) => rows.length);
  const invBody = classes.map(([k, rows]) => `
    <tr class="sub" data-act="nwToggle" data-k="c-${k}"><td colspan="2">${name(`<span class="caret">${open[`c-${k}`] ? '▾' : '▸'}</span>`, `${CLASS_ICON[k] || ''} ${esc(className(k))} <small class="muted">· ${rows.length}</small>`)}</td><td class="num">${fm0(sum(rows))}</td></tr>
    ${open[`c-${k}`] ? rows.map((r) => `<tr class="leaf l2">${cells(name('', esc(r.inv.name), r.date ? t('atualizado em {d}', { d: shortDate(r.date) }) : ''), own(r.value, r.currency), fm0(r.base))}</tr>`).join('') : ''}`).join('');
  const nwNow = netWorthAt(cm, true);
  const ok = Math.abs(nwNow - nb.total) < 1;
  return `<section class="card nw-compact">${head}
    <table class="nw-table">
      <colgroup><col><col class="c2"><col class="c3"></colgroup>
      ${group('banks', t('Contas'), banks, banks.map(accRow).join(''))}
      ${group('cards', t('Cartões'), cards, cards.map(accRow).join(''))}
      ${group('inv', t('Investimentos'), nb.investments, invBody)}
    </table>
    ${ok ? '' : `<p class="muted small nw-foot">⚠️ ${t('Diferença de {v} para o patrimônio do painel.', { v: fm0(nwNow - nb.total) })}</p>`}
  </section>`;
}

// ---------- Detalhe de Receitas / Despesas do mês (toque no "Mês em resumo") ----------
function openMonthDrill(type, mk, mode = 'proj') {
  const isInc = type === 'income';
  const pm = addMonths(mk, -1);
  const mtd = mode === 'mtd' && mk === currentMonth();
  S.drillMode = mode;
  const day = todayISO().slice(8, 10);
  const isSav = (tx) => !!store.get('categories', tx.categoryId)?.savings;
  // Até hoje: só datas até hoje, comparando com os mesmos dias do mês anterior
  const pick = (m) => byCategoryRows(txOfMonth(m)).filter((tx) => tx.type === type && (isInc || !isSav(tx)) && (!mtd || tx.date.slice(8, 10) <= day));
  const txs = pick(mk).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : baseAmount(b) - baseAmount(a)));
  const prevBy = {};
  for (const tx of pick(pm)) prevBy[tx.categoryId] = (prevBy[tx.categoryId] || 0) + baseAmount(tx);
  const prevTotal = Object.values(prevBy).reduce((a, v) => a + v, 0);
  const pending = mtd ? [] : recurringDueIn(mk).filter((d) => !d.posted && (isInc ? d.rec.type === 'income' : d.rec.type !== 'income' && !store.get('categories', d.rec.categoryId)?.savings));
  const pendAmt = (d) => baseAmount({ amount: d.rec.amount, currency: d.rec.currency });
  const real = txs.reduce((a, tx) => a + baseAmount(tx), 0);
  const pend = pending.reduce((a, d) => a + pendAmt(d), 0);
  const total = real + pend;
  const savingsOut = isInc ? [] : byCategoryRows(txOfMonth(mk)).filter((tx) => tx.type === 'expense' && isSav(tx));
  // Agrupa por categoria (lançado + a lançar), maior primeiro
  const groups = {};
  const g = (cid) => (groups[cid || ''] ||= { cid: cid || '', real: 0, pend: 0, txs: [], recs: [] });
  for (const tx of txs) { const x = g(tx.categoryId); x.real += baseAmount(tx); x.txs.push(tx); }
  for (const d of pending) { const x = g(d.rec.categoryId); x.pend += pendAmt(d); x.recs.push(d.rec); }
  const list = Object.values(groups).sort((a, b) => (b.real + b.pend) - (a.real + a.pend));
  const open = S.drillOpen || (S.drillOpen = {});
  const dayOf = (r) => `${mk}-${pad(Math.min(r.day || 1, daysInMonth(mk)))}`;
  const row = (tx) => {
    const a = account(tx.accountId);
    const foreign = (tx.currency || base()) !== base();
    return `<li class="dr-tx" data-act="drillEdit" data-id="${tx.id}">
      <span class="dr-d">${shortDate(tx.date).slice(0, 5)}</span>
      <span class="dr-l"><b>${esc(tx.desc || cname(cat(tx.categoryId)))}</b>${a || tx.part ? `<small class="muted">${tx.part ? `✂️ ${t('parte de {v}', { v: fmc(tx.part.total, tx.currency || base()) })}${a ? ' · ' : ''}` : ''}${a ? esc(a.name) : ''}${tx.receipt?.path ? ' · 📎' : ''}${tx.review ? ` · ${t('para revisar')}` : ''}</small>` : ''}</span>
      <span class="dr-v">${fm(baseAmount(tx))}${foreign ? `<small class="muted">${flag(tx.currency)}${fmc(tx.amount, tx.currency)}</small>` : ''}</span></li>`;
  };
  const recRow = (r) => `<li class="dr-tx pend">
      <span class="dr-d">${shortDate(dayOf(r)).slice(0, 5)}</span>
      <span class="dr-l"><b>${esc(r.desc)}</b><small class="muted">${t('conta fixa ainda não lançada')}${r.variable ? ` · ${t('valor estimado')}` : ''}</small></span>
      <span class="dr-v">${fm(baseAmount({ amount: r.amount, currency: r.currency }))}<button class="btn sm" data-act="drillPost" data-id="${r.id}" data-type="${type}" data-m="${mk}">${isInc ? t('Receber') : t('Lançar')}</button></span></li>`;
  const html = `${modalHead(`${isInc ? t('Receitas') : t('Despesas')} · ${monthLabel(mk)}${mtd ? ` · ${t('até hoje')}` : ''}`)}
    <div class="drill">
      <div class="dr-sum">
        <div><span>${t('Lançado')}</span><b>${fm0(real)}</b><small>${plural(txs.length, '{n} lançamento', '{n} lançamentos')}</small></div>
        ${pend ? `<div><span>${t('A lançar')}</span><b>${fm0(pend)}</b><small>${plural(pending.length, '{n} conta fixa', '{n} contas fixas')}</small></div>` : ''}
        <div class="tot"><span>${pend ? t('Previsto') : t('Total')}</span><b>${fm0(total)}</b>${prevTotal ? varLine(mtd ? t('vs. mesmos dias de {m}', { m: monthLabel(pm, true) }) : t('vs. {m}', { m: monthLabel(pm, true) }), total, prevTotal, { inverse: !isInc }) : ''}</div>
      </div>
      ${!list.length ? `<p class="empty">${t('Nada lançado neste mês.')}</p>` : `<ul class="dr-groups">${list.map((x) => {
        const c = cat(x.cid);
        const sum = x.real + x.pend;
        const prev = prevBy[x.cid] || 0;
        const delta = sum - prev;
        const isOpen = open[`${type}:${x.cid}`] ?? list.length <= 3;
        return `<li class="dr-g ${isOpen ? 'open' : ''}">
          <button type="button" class="dr-gh" data-act="drillToggle" data-k="${type}:${esc(x.cid)}" data-type="${type}" data-m="${mk}">
            <span class="dr-cat">${c ? `${esc(c.icon)} ${esc(cname(c))}` : t('Sem categoria')}<small class="muted">${plural(x.txs.length, '{n} lançamento', '{n} lançamentos')}${x.recs.length ? ` + ${plural(x.recs.length, '{n} a lançar', '{n} a lançar')}` : ''}</small></span>
            <span class="dr-num"><b>${fm0(sum)}</b><small class="muted">${pct(total ? sum / total : 0)}${prev || sum ? ` · <span class="${!delta ? '' : (delta > 0) === isInc ? 'pos' : 'neg'}">${delta >= 0 ? '+' : '−'}${fm0(Math.abs(delta))} ${t('vs. {m}', { m: monthLabel(pm, true) })}</span>` : ''}</small></span>
            <span class="dr-bar"><i style="width:${total ? Math.max(2, (sum / total) * 100) : 0}%"></i></span>
          </button>
          ${isOpen ? `<ul class="dr-list">${x.recs.map(recRow).join('')}${x.txs.map(row).join('')}</ul>` : ''}
        </li>`;
      }).join('')}</ul>`}
      ${savingsOut.length ? `<p class="muted small">${t('Aportes em poupança e investimentos ({v}) não contam como despesa.', { v: fm0(savingsOut.reduce((a, tx) => a + baseAmount(tx), 0)) })}</p>` : ''}
      <p class="muted small">${t('Transferências entre contas não entram. Toque num lançamento para editar.')}</p>
      <div class="modal-actions"><button type="button" class="btn ghost" data-act="drillToList" data-type="${type}" data-m="${mk}">${t('Abrir em Lançamentos')}</button></div>
    </div>`;
  openModal(html, { wide: true });
}

function viewReports() {
  const mk = S.month;
  const s = monthSummary(mk);
  return `${pageHeader(t('Relatórios'))}
  ${netWorthSection(mk)}
  <section class="card rep-card">
    <div class="card-head"><h2>${t('Receitas e despesas')}</h2>
      <div class="legend"><span><i class="sw inc"></i>${t('Receitas')}</span><span><i class="sw exp"></i>${t('Despesas')}</span></div></div>
    ${trendChart(mk)}
  </section>
  ${spendMapSection(mk)}
  <div class="grid2">
    <section class="card rep-card">
      <div class="card-head"><h2>${t('Despesas por grupo')} · ${monthLabel(mk, true)}</h2>${categoriesSorted('expense').some((c) => budgetFor(c.id, mk) > 0) ? `<div class="legend"><span><i class="sw bar"></i>${t('Gasto')}</span><span><i class="sw tk"></i>${t('Orçamento')}</span></div>` : ''}</div>
      ${groupBreakdown(mk, s)}
    </section>
    <section class="card rep-card">
      <div class="card-head"><h2>${t('Maiores despesas')} · ${monthLabel(mk, true)}</h2><a href="#/lancamentos" class="link">${t('Ver todas')}</a></div>
      ${topExpenses(mk)}
    </section>
  </div>`;
}

// ---------- Gastos no mapa (mundo → país → cidade) ----------
// As mesmas despesas dos outros relatórios: sem transferências, receitas e aportes em poupança.
function geoRows(mk = S.month) {
  const p = S.geo.period;
  return byCategoryRows(store.list('transactions').filter((tx) => tx.type === 'expense' && (p === 'tudo' || (tx.date || '').startsWith(p === 'ano' ? mk.slice(0, 4) : mk))))
    .filter((tx) => !store.get('categories', tx.categoryId)?.savings)
    .map((tx) => ({ tx, v: baseAmount(tx) }));
}
const geoPeriod = (mk = S.month) => (S.geo.period === 'tudo' ? t('todo o período') : S.geo.period === 'ano' ? mk.slice(0, 4) : monthLabel(mk));
const ccName = (cc) => countryName(cc, lang());

function spendMapSection(mk) {
  const g = S.geo;
  const sum = spendByPlace(geoRows(mk));
  const c = g.cc ? sum.countries.find((x) => x.cc === g.cc) || { cc: g.cc, v: 0, n: 0, cities: [], noCity: { v: 0, n: 0 } } : null;
  const nLanc = (n) => plural(n, '{n} lançamento', '{n} lançamentos');
  const row = ({ act, k, icon, name, sub, v, tot, cls = '' }) => `<li><button type="button" class="geo-row ${cls}" data-act="${act}" data-k="${esc(k)}">
      <span class="gr-n">${icon ? `<i>${icon}</i>` : ''}<span>${esc(name)}<small class="muted">${sub}</small></span></span>
      <span class="gr-v"><b>${fm0(v)}</b><small class="muted">${pct(tot ? v / tot : 0)}</small></span>
      <span class="hb-track"><i style="width:${tot ? Math.max(1, (v / tot) * 100) : 0}%"></i></span></button></li>`;
  const guess = (x) => (x.guess <= 0.5 ? '' : x.guess > x.v - 0.5 ? ` · ${t('sugerida')}` : ` · ${t('{v} sugeridos', { v: fm0(x.guess) })}`);
  const online = (x) => (x.online > 0.5 ? ` · 🌐 ${fm0(x.online)}` : '');
  const list = [];
  let more = 0;
  if (c) {
    const shown = g.all ? c.cities : c.cities.slice(0, 10);
    more = c.cities.length - shown.length;
    for (const x of shown) list.push(row({ act: 'geoDrill', k: x.key, name: placeLabel(x.place), sub: nLanc(x.n) + guess(x) + online(x) + (x.place.lat == null ? ` · ${t('sem ponto no mapa')}` : ''), v: x.v, tot: c.v }));
    if (c.noCity.n && !more) list.push(row({ act: 'geoDrill', k: `${c.cc}||`, icon: '❔', name: t('Cidade não informada'), sub: nLanc(c.noCity.n), v: c.noCity.v, tot: c.v, cls: 'rest' }));
  } else {
    for (const x of sum.countries) list.push(row({ act: 'geoOpen', k: x.cc, icon: countryFlag(x.cc), name: ccName(x.cc), sub: `${plural(x.cities.length, '{n} cidade', '{n} cidades')} · ${nLanc(x.n)}${guess(x)}`, v: x.v, tot: sum.total }));
    if (sum.none.n) list.push(row({ act: 'geoDrill', k: '', icon: '❔', name: t('Sem cidade'), sub: `${nLanc(sum.none.n)} · ${t('toque para ver e preencher')}`, v: sum.none.v, tot: sum.total, cls: 'rest' }));
    if (sum.online.n) list.push(row({ act: 'geoDrill', k: 'online', icon: '🌐', name: t('Online'), sub: `${nLanc(sum.online.n)} · ${t('já contadas nas cidades')}`, v: sum.online.v, tot: sum.total, cls: 'rest' }));
  }
  const onMap = sum.countries.reduce((a, x) => a + x.v, 0);
  const sug = placeGroups();
  const nWeak = sug.filter((x) => x.weak).length;
  return `<section class="card rep-card geo-card" id="mapa">
    <div class="card-head"><h2>${t('Gastos no mapa')}</h2>
      <div class="seg mini" role="group" aria-label="${t('Período')}">${[['mes', monthLabel(mk, true)], ['ano', mk.slice(0, 4)], ['tudo', t('Tudo')]].map(([k, l]) => `<button type="button" class="${g.period === k ? 'on' : ''}" aria-pressed="${g.period === k}" data-act="geoPeriod" data-k="${k}">${l}</button>`).join('')}</div></div>
    <div class="geo-bar">${c
      ? `<button type="button" class="btn ghost sm" data-act="geoWorld">‹ ${t('Mundo')}</button><span><b>${countryFlag(c.cc)} ${esc(ccName(c.cc))}</b> ${fm0(c.v)}</span>`
      : `<span>${t('{v} de {tot} têm lugar', { v: `<b>${fm0(onMap)}</b>`, tot: fm0(sum.total) })} · ${pct(sum.total ? onMap / sum.total : 0)}</span>`}</div>
    <div class="geo-wrap"><div class="geo-map" id="geo-map" data-cc="${g.cc}"><span class="spinner"></span></div>
      <div class="geo-zoom"><button type="button" class="gz-all" data-act="geoZoom" data-k="all" aria-label="${t('Ver o mapa inteiro')}">⤢</button><button type="button" data-act="geoZoom" data-k="in" aria-label="${t('Aproximar')}">+</button><button type="button" data-act="geoZoom" data-k="out" aria-label="${t('Afastar')}">−</button></div></div>
    <div class="geo-cap" id="geo-cap" aria-live="polite">${geoCaption(sum)}</div>
    ${list.length ? `<ul class="geo-list">${list.join('')}</ul>` : `<p class="empty">${c ? t('Nenhum gasto neste país no período.') : t('Sem despesas neste período.')}</p>`}
    ${more > 0 ? `<button type="button" class="link" data-act="geoAll">${t('Ver as outras {n} cidades', { n: more })}</button>` : ''}
    ${sug.length ? `<button type="button" class="btn ghost geo-sug" data-act="placeReview">${t('Revisar cidades sugeridas')} <small class="muted">${plural(sug.length, '{n} grupo', '{n} grupos')}${nWeak ? ` · ${plural(nWeak, '{n} palpite fraco', '{n} palpites fracos')}` : ''}</small></button>` : ''}
  </section>`;
}

/** Texto embaixo do mapa: o que está selecionado (com botão) ou como usar. */
function geoCaption(sum) {
  const sel = S.geo.sel;
  if (!sel) return `<span class="muted">${S.geo.cc ? t('Toque duas vezes num grupo para separar, ou numa cidade para ver os gastos.') : t('Toque duas vezes num país para ver as cidades.')}</span>`;
  const box = (name, v, btn) => `<span><b>${esc(name)}</b> ${v}</span>${btn}`;
  if (sel.kind === 'country') {
    const c = sum.countries.find((x) => x.cc === sel.key);
    return box(sel.key ? ccName(sel.key) : '—', c ? fm0(c.v) : `<span class="muted">${t('sem gastos')}</span>`, c ? `<button type="button" class="btn sm" data-act="geoOpen" data-k="${sel.key}">${t('Ver cidades')}</button>` : '');
  }
  const cities = sum.countries.find((x) => x.cc === S.geo.cc)?.cities || [];
  const got = cities.filter((x) => (sel.keys || [sel.key]).includes(x.key));
  if (!got.length) return '';
  const v = fm0(got.reduce((a, x) => a + x.v, 0));
  if (got.length === 1) return box(placeLabel(got[0].place), v, `<button type="button" class="btn sm" data-act="geoDrill" data-k="${esc(got[0].key)}">${t('Ver lançamentos')}</button>`);
  return box(`${got.slice(0, 3).map((x) => x.place.city).join(', ')}${got.length > 3 ? ` +${got.length - 3}` : ''}`, v, `<button type="button" class="btn sm" data-act="geoFocus">${t('Separar')}</button>`);
}

let geoApi = null;
let geoMod = null;
async function paintGeo() {
  const host = $('#geo-map');
  if (!host) return;
  const g = S.geo;
  geoApi = null;
  const sum = spendByPlace(geoRows());
  const c = sum.countries.find((x) => x.cc === g.cc);
  const open = (cc) => { S.geo = { ...S.geo, cc, sel: null, view: null, all: false }; render(); };
  try {
    geoMod ||= import('./spendmap.js').catch((e) => { geoMod = null; throw e; });
    const M = await geoMod;
    if (!host.isConnected) return;
    geoApi = await M.drawSpendMap(host, {
      cc: g.cc,
      points: (c?.cities || []).map((x) => ({ key: x.key, lat: x.place.lat, lon: x.place.lon, v: x.v, name: x.place.city })),
      totals: Object.fromEntries(sum.countries.map((x) => [x.cc, { v: x.v, name: ccName(x.cc) }])),
      money: fm0, view: g.view, selected: g.sel?.key || '',
      aria: g.cc ? t('Mapa de gastos por cidade: {c}', { c: ccName(g.cc) }) : t('Mapa-múndi de gastos por país'),
      onSelect: (sel) => { S.geo.sel = sel; const cap = $('#geo-cap'); if (cap) cap.innerHTML = geoCaption(sum); },
      onOpen: open,
      onOpenCity: (key) => openPlaceDrill(key),
      onView: (v) => { S.geo.view = v; },
    });
  } catch (e) {
    console.warn(e);
    if (host.isConnected) host.innerHTML = `<p class="muted small">${t('Não consegui baixar o mapa (sem conexão?). A lista abaixo continua valendo.')}</p>`;
  }
}

/** Lançamentos de um lugar: cidade, 'online' (todas as compras pela internet), '' (sem lugar) ou 'XX||' (país sem cidade). */
function openPlaceDrill(key) {
  const rows = geoRows().filter(({ tx }) => (key === 'online' ? tx.place?.online : placeKey(tx.place?.country ? tx.place : null) === key));
  const noPlace = key === '' || key.endsWith('||');
  rows.sort(noPlace ? (a, b) => b.v - a.v : (a, b) => b.tx.date.localeCompare(a.tx.date));
  const total = rows.reduce((a, r) => a + r.v, 0);
  const title = key === '' ? t('Sem cidade') : key === 'online' ? t('Online') : key.endsWith('||') ? `${ccName(key.slice(0, 2))} · ${t('Cidade não informada')}` : placeLabel(rows[0]?.tx.place);
  const MAX = 100;
  openModal(`${modalHead(`${esc(title)} · ${geoPeriod()}`)}
    <div class="drill"><div class="dr-sum"><div class="tot"><span>${t('Total')}</span><b>${fm0(total)}</b><small>${plural(new Set(rows.map((r) => r.tx.id)).size, '{n} lançamento', '{n} lançamentos')}</small></div></div>
    <p class="muted small">${noPlace ? t('Do maior para o menor. Toque num lançamento para informar a cidade.') : t('Toque num lançamento para editar.')}</p>
    <ul class="dr-list geo-dr">${rows.slice(0, MAX).map(({ tx, v }) => {
      const foreign = (tx.currency || base()) !== base();
      return `<li class="dr-tx" data-act="drillEdit" data-id="${tx.id}"><span class="dr-d">${shortDate(tx.date).slice(0, 5)}</span>
        <span class="dr-l"><b>${esc(tx.desc || cname(cat(tx.categoryId)))}</b><small class="muted">${tx.date.slice(0, 4)} · ${esc(cname(cat(tx.categoryId)))}${tx.part ? ' · ✂️' : ''}${key === 'online' && tx.place.city ? ` · ${esc(tx.place.city)}` : key !== 'online' && tx.place?.online ? ' · 🌐' : ''}${tx.place?.src === 'guess' ? ` · ${tx.place.weak ? t('palpite fraco') : t('cidade sugerida')}` : ''}</small></span>
        <span class="dr-v">${fm(v)}${foreign ? `<small class="muted">${flag(tx.currency)}${fmc(tx.amount, tx.currency)}</small>` : ''}</span></li>`;
    }).join('')}</ul>
    ${rows.length > MAX ? `<p class="muted small">${t('Mostrando {a} de {n}.', { a: MAX, n: rows.length })}</p>` : ''}</div>`, { wide: true });
}

// ---------- Revisão das cidades sugeridas, por quem recebeu ----------
// Todas as entradas entram aqui: despesas, receitas e transferências (o mapa soma só despesas).
const placeGroups = () => suggestedGroups(store.list('transactions').map((tx) => ({ tx, v: baseAmount(tx) })));
function openPlaceReview() {
  const all = placeGroups();
  if (!all.length) { closeModal(); return; }
  const nWeak = all.filter((g) => g.weak).length;
  if (!S.placeOnly || (S.placeOnly === 'weak' && !nWeak)) S.placeOnly = nWeak ? 'weak' : 'all';
  const list = S.placeOnly === 'weak' ? all.filter((g) => g.weak) : all;
  const shown = list.slice(0, S.placeMax || 30);
  const kind = { income: t('Receita'), transfer: t('Transferência') };
  openModal(`${modalHead(t('Cidades sugeridas'))}
    <div class="place-rev">
    <p class="muted small">${t('Cada grupo é quem recebeu ou pagou. Confirme com ✓ ou troque a cidade: vale para todos os lançamentos do grupo.')}</p>
    <div class="seg small" role="group">${[['weak', `${t('Palpites fracos')} (${nWeak})`], ['all', `${t('Todas')} (${all.length})`]].map(([k, l]) => `<button type="button" class="${S.placeOnly === k ? 'on' : ''}" aria-pressed="${S.placeOnly === k}" data-act="placeOnly" data-k="${k}">${l}</button>`).join('')}</div>
    <ul class="review-list">${shown.map((g) => `<li>
      <div class="rv-top"><b>${esc(g.desc || '—')}</b><span class="amt-line">${fm0(g.v)}</span></div>
      <small class="muted">${plural(g.txs.length, '{n} lançamento', '{n} lançamentos')}${kind[g.type] ? ` · ${kind[g.type]}` : ''}${g.why ? ` · ${esc(g.why)}` : ''}</small>
      <div class="rv-act"><span class="pr-city">${g.place.online ? '🌐 ' : ''}${countryFlag(g.place.country)} ${esc(placeLabel(g.place) || ccName(g.place.country))}${g.weak && S.placeOnly === 'all' ? ` <em class="tag">${t('palpite fraco')}</em>` : ''}</span>
        <button type="button" class="btn sm" data-act="placeChange" data-k="${esc(g.key)}">${t('Trocar')}</button>
        ${g.place.city ? `<button type="button" class="btn sm primary" data-act="placeOk" data-k="${esc(g.key)}" aria-label="${t('Confirmar')} ${esc(g.desc)}">✓</button>` : ''}</div></li>`).join('')}</ul>
    ${list.length > shown.length ? `<button type="button" class="link" data-act="placeMore">${t('Ver os outros {n} grupos', { n: list.length - shown.length })}</button>` : ''}
    </div>`);
}
/** Troca a cidade de um grupo (ou só dos lançamentos marcados). */
function openPlaceGroup(key) {
  const g = placeGroups().find((x) => x.key === key);
  if (!g) { openPlaceReview(); return; }
  const one = g.txs[0];
  const txs = [...g.txs].sort((a, b) => b.date.localeCompare(a.date));
  openModal(`${modalHead(esc(g.desc || '—'))}
    <form data-form="placeGroup" class="form">
      <input type="hidden" name="desc" value="${esc(g.desc)}"><input type="hidden" name="type" value="${g.type}"><input type="hidden" name="currency" value="${esc(one.currency || base())}">
      ${g.why ? `<p class="muted small">${t('Sugestão')}: ${esc(placeLabel(g.place))}. ${esc(g.why)}</p>` : ''}
      ${placeField({ type: g.type, place: g.place }, one.currency || base())}
      <div class="pg-list"><span class="flabel">${t('Vale para')}</span>${txs.map((tx) => `<label class="check small"><input type="checkbox" name="ids" value="${tx.id}" checked><span>${esc(dayLabel(tx.date))} · ${esc(tx.desc)}</span><b>${fmc(tx.amount, tx.currency || base())}</b></label>`).join('')}</div>
      <div class="form-actions"><button type="button" class="btn ghost" data-act="placeReview">${t('Voltar')}</button><button class="btn primary">${t('Salvar')}</button></div>
    </form>`, {
    onMount: (m) => { const f = m.querySelector('form'); setPlace(f, null, { touched: false }); f.online.checked = !!g.place.online; updatePlace(f); f.city.focus(); },
  });
}
const savePlaces = (txs, of, label) => store.upsertMany('transactions', txs.map((tx) => ({ id: tx.id, place: of(tx), updatedBy: store.device.me })), label);

/** Linha de variação: "vs. nov/26  +$1,234 (+12,3%)" — verde quando melhora, vermelha quando piora.
 *  Sem registros no período de comparação → "sem dados" (evita "+$total vs. $0").
 *  Base zero com dados → % não calculável, mostra "(n/d)". */
function varLine(label, cur, prev, { inverse = false, pp = false, noData = false } = {}) {
  if (noData) return `<i class="var muted">${label} — ${t('sem dados')}</i>`;
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return `<i class="var muted">${label} —</i>`;
  const d = cur - prev;
  if (Math.abs(d) < (pp ? 1e-4 : 0.5)) return `<i class="var muted">${label} = ${pp ? '' : `(${fmtPct(0)}%)`}</i>`;
  const better = inverse ? d < 0 : d > 0;
  const sign = d > 0 ? '+' : '−';
  const pctTxt = prev !== 0 ? `${sign}${fmtPct(Math.abs(d / prev) * 100)}%` : 'n/d';
  const txt = pp
    ? `${sign}${fmtPct(Math.abs(d * 100))} p.p.`
    : `${sign}${fm0(Math.abs(d))} (${pctTxt})`;
  return `<i class="var ${better ? 'good' : 'bad'}">${label} <b>${txt}</b></i>`;
}
const fmtPct = (x) => new Intl.NumberFormat(store.device.numberLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** Patrimônio total (investimentos e contas de saldo) no fim do mês escolhido. */
function netWorthSection(mk) {
  const invs = store.list('investments');
  if (!invs.length) {
    return `<section class="card nw-card empty-nw"><div class="card-head"><h2>${t('Patrimônio total')}</h2><a href="#/investimentos" class="link">${t('Cadastrar investimentos')}</a></div>
      <p class="muted small">${t('Cadastre investimentos e contas (corretora, 401(k), previdência, conta remunerada) para acompanhar o patrimônio total aqui.')}</p></section>`;
  }
  const cm = currentMonth();
  const nw = (m) => netWorthAt(m, m === cm);
  const now = nw(mk), pm = nw(addMonths(mk, -1));
  const hasNW = (m) => invs.some((inv) => invTimeline(inv).some((x) => x.date <= `${m}-31`));
  const series = Array.from({ length: 12 }, (_, i) => addMonths(chartEnd(mk), i - 11)).map((m) => ({ m, nw: nw(m) }));
  // Composição no fim do mês, por classe.
  const byClass = {};
  for (const inv of invs) {
    const e = invTimeline(inv).filter((x) => x.date <= `${mk}-31`).pop();
    if (!e) continue;
    const v = toBase(e.value, inv.currency, mk === cm ? null : e.fx);
    byClass[inv.class || 'other'] = (byClass[inv.class || 'other'] || 0) + v;
  }
  const classes = Object.entries(byClass).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  const year = Number(mk.slice(0, 4));
  const ytd = mk.slice(0, 4) === cm.slice(0, 4)
    ? invs.reduce((acc, inv) => acc + toBase(invStats(inv, year).ytdGain, inv.currency), 0) : null;
  const brl = rateFor('BRL');
  return `<section class="card nw-card">
    <div class="card-head"><h2>${t('Patrimônio')}</h2><a href="#/investimentos" class="link">${t('Investimentos')}</a></div>
    <div class="nw-grid">
      <div class="nw-main">
        <b class="nw-big">${fm0(now)}</b>
        ${base() !== 'BRL' ? `<small class="muted">≈ ${fmc0(now * brl, 'BRL')}</small>` : ''}
        ${hasNW(addMonths(mk, -1)) ? `<div class="vars">${varLine(t('vs. fim de {m}', { m: monthLabel(addMonths(mk, -1), true) }), now, pm)}</div>` : ''}
        ${ytd !== null ? `<p class="nw-ytd">${t('Rendimento no ano')} <b class="${ytd < 0 ? 'neg' : 'pos'}">${ytd >= 0 ? '+' : ''}${fm0(ytd)}</b></p>` : ''}
        <ul class="hbars nw-mix">${classes.slice(0, 5).map(([k, v]) => `<li><span class="hb-name">${esc(className(k))}</span>
          <span class="hb-track"><i class="goal" style="width:${(v / now) * 100}%"></i></span>
          <span class="hb-val">${compact(v)} <small class="muted">${pct(v / now)}</small></span></li>`).join('')}</ul>
      </div>
      <div class="nw-chart">${barChart(series, [{ key: 'nw', cls: 'nw', label: t('Patrimônio') }], { onClickAct: 'setMonth', selected: mk, aria: t('Patrimônio nos últimos 12 meses') })}</div>
    </div>
  </section>`;
}

function progressBar(v, total, pace = null) {
  const r = total > 0 ? v / total : 0;
  const cls = r > 1 ? 'over' : pace != null && pace > 0 && pace < 1 && r > pace + 0.1 ? 'warn' : '';
  return `<div class="pbar ${cls}"><i style="width:${Math.min(100, r * 100).toFixed(1)}%"></i>${
    pace != null && pace > 0 && pace < 1 ? `<b class="pace" style="left:${(pace * 100).toFixed(1)}%" title="${t('Hoje')}"></b>` : ''}</div>`;
}

function niceStep(x) {
  const p = Math.pow(10, Math.floor(Math.log10(x || 1)));
  const n = x / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
function compact(v) {
  const a = Math.abs(v);
  const s = v < 0 ? '−' : '';
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
  if (a >= 1e3) return s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return s + String(Math.round(a));
}

/** Gráfico de colunas em HTML/CSS (texto nativo, responsivo). series: [{key, cls, label}] */
function barChart(points, series, { onClickAct = null, selected = null, aria = '' } = {}) {
  const max = Math.max(1, ...points.flatMap((p) => series.map((s) => p[s.key] || 0)));
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + 0.001; v += step) ticks.push(v);
  return `<div class="chart" role="img" aria-label="${esc(aria)}">
    <div class="chart-grid">${ticks.map((tk) => `<div class="gl" style="bottom:${(tk / top) * 100}%"><span>${compact(tk)}</span></div>`).join('')}</div>
    <div class="chart-cols" style="grid-template-columns:repeat(${points.length},1fr)">${points.map((p) => `
      <button class="col ${p.m === selected ? 'sel' : ''}" ${onClickAct ? `data-act="${onClickAct}" data-m="${p.m}"` : 'tabindex="-1"'}
        data-tip="<b>${esc(monthLabel(p.m))}</b>${series.map((s) => `<br>${esc(s.label)} ${esc(fm0(p[s.key] || 0))}`).join('')}${p.extra ? `<br>${esc(p.extra)}` : ''}">
        <span class="bars">${series.map((s) => `<i class="b ${s.cls}" style="height:${(Math.max(0, p[s.key] || 0) / top) * 100}%"></i>`).join('')}</span>
        <span class="lbl">${monthShort(p.m)}</span>
      </button>`).join('')}</div>
  </div>`;
}

/** Fim da janela de 12 meses dos gráficos: fica no mês atual, para a barra tocada não sair do lugar.
 *  Só anda se o mês escolhido estiver fora da janela. */
function chartEnd(mk) {
  const cm = currentMonth();
  if (mk > cm) return mk;
  return mk < addMonths(cm, -11) ? addMonths(mk, 11) : cm;
}

function trendChart(selMk) {
  const endMk = chartEnd(selMk);
  let data = Array.from({ length: 12 }, (_, i) => addMonths(endMk, i - 11)).map((m) => {
    const s = monthSummary(m);
    return { m, income: s.income, expense: s.expense, net: s.net, extra: `${t('Saldo')} ${fm0(s.net)}` };
  });
  // Meses antes do primeiro lançamento não dizem nada: começa no primeiro mês com dados (mínimo 6 colunas)
  const first = data.findIndex((d) => d.income || d.expense);
  if (first < 0) return `<p class="empty">${t('Nada lançado neste período.')}</p>`;
  const selIdx = data.findIndex((d) => d.m === selMk);
  const from = Math.min(first, data.length - 6, selIdx < 0 ? Infinity : selIdx);
  if (from > 0) data = data.slice(from);
  return `${barChart(data, [
    { key: 'income', cls: 'inc', label: t('Receitas') }, { key: 'expense', cls: 'exp', label: t('Despesas') },
  ], { onClickAct: 'setMonth', selected: S.month, aria: t('Receitas e despesas dos últimos 12 meses') })}
  <details class="table-view"><summary>${t('Ver como tabela')}</summary>
    <table class="tbl"><thead><tr><th>${t('Mês')}</th><th class="r">${t('Receitas')}</th><th class="r">${t('Despesas')}</th><th class="r">${t('Saldo')}</th></tr></thead>
    <tbody>${data.filter((d) => d.income || d.expense).reverse().map((d) => `<tr class="${d.m === selMk ? 'sel' : ''}"><td>${monthLabel(d.m, true)}</td><td class="r">${fm0(d.income)}</td><td class="r">${fm0(d.expense)}</td><td class="r ${d.net < 0 ? 'neg' : ''}">${fm0(d.net)}</td></tr>`).join('')}</tbody></table>
  </details>`;
}

function groupBreakdown(mk, s) {
  const rows = groupsOf('expense').map((g) => {
    const cats = categoriesSorted('expense').filter((c) => c.group === g);
    const spent = cats.reduce((acc, c) => acc + (s.byCat[c.id] || 0), 0);
    const bud = cats.reduce((acc, c) => acc + budgetFor(c.id, mk), 0);
    return { g, spent, bud };
  }).filter((r) => r.spent > 0 || r.bud > 0).sort((a, b) => b.spent - a.spent);
  const noCat = s.byCat[''] || 0;
  if (!rows.length && !noCat) return `<p class="empty">${t('Sem despesas neste mês.')}</p>`;
  const max = Math.max(...rows.map((r) => Math.max(r.spent, r.bud)), noCat, 1);
  return `<ul class="hbars">${rows.map((r) => `
    <li data-tip="<b>${esc(groupName(r.g))}</b><br>${esc(t('Gasto'))} ${esc(fm0(r.spent))}${r.bud ? `<br>${esc(t('Orçado'))} ${esc(fm0(r.bud))}` : ''}">
      <span class="hb-name">${esc(groupName(r.g))}</span>
      <span class="hb-track"><i class="${r.bud && r.spent > r.bud ? 'over' : ''}" style="width:${(r.spent / max) * 100}%"></i>
        ${r.bud ? `<b class="tick" style="left:${(r.bud / max) * 100}%"></b>` : ''}</span>
      <span class="hb-val">${fm0(r.spent)}</span>
    </li>`).join('')}</ul>`;
}

// ---- Vencimento do token do GitHub (cada aparelho tem o seu) -----------------------------------
function tokenDaysLeft() {
  const d = store.device.tokenExpiry;
  if (!d || !store.device.sync) return null;
  return Math.ceil((new Date(`${d}T23:59:59`) - new Date()) / 864e5);
}
// ---- Possíveis duplicados --------------------------------------------------------------------
// Só mostra: nada é apagado sem a pessoa tocar em "Apagar". "Manter" grava o par em dupMarks
// (sincroniza como os outros registros) para não aparecer de novo.
function dupGroups() {
  const kept = new Set(store.list('dupMarks').map((m) => m.id));
  return findDuplicates(store.list('transactions'), { kept, toBase: baseAmount });
}
const DUP_WHY = {
  manual: 'Lançado à mão e também importado do extrato?',
  import: 'O mesmo extrato foi importado duas vezes?',
  charge: 'O extrato traz a mesma cobrança duas vezes. Pagamento em dobro?',
};
function dupesSection() {
  const groups = dupGroups();
  if (!groups.length) return '';
  const row = (tx) => {
    const a = account(tx.accountId);
    const src = tx.source === 'csv' || tx.source === 'extrato' ? t('extrato') : t('lançado à mão');
    return `<li class="dup-tx">
      <button type="button" class="dup-open" data-act="editTx" data-id="${tx.id}">
        <span class="dup-d"><b>${esc(tx.desc || cname(cat(tx.categoryId)))}</b>
          <small class="muted">${esc(dayLabel(tx.date))}${a ? ` · ${esc(a.name)}` : ''} · ${src}${tx.createdBy ? ` · ${esc(personName(tx.createdBy))}` : ''}${tx.receipt?.path ? ' · 📎' : ''}</small></span>
        <span class="amt-line ${tx.type === 'income' ? 'pos' : ''}">${flag(tx.currency)}${tx.type === 'income' ? '+' : '−'} ${fmc(tx.amount, tx.currency || base())}</span>
      </button>
      <button type="button" class="btn ghost sm danger" data-act="dupDelete" data-id="${tx.id}">${t('Apagar')}</button></li>`;
  };
  return `<section class="card dup-card" id="duplicados">
    <div class="card-head"><h2>${t('Possíveis duplicados')} <span class="count">${groups.length}</span></h2></div>
    <p class="muted small">${t('Mesmo valor e mesma conta, com poucos dias de diferença. Apague o que estiver repetido ou toque em "Manter" se forem gastos diferentes. Nada é apagado sem você.')}</p>
    <ul class="dup-list">${groups.map((g) => `<li class="dup-group">
      <p class="dup-why">${t(DUP_WHY[g.kind])}</p>
      <ul>${g.txs.map(row).join('')}</ul>
      <div class="dup-act"><button type="button" class="btn sm" data-act="dupKeep" data-keys="${esc(g.pairs.join(','))}">${g.txs.length > 2 ? t('Manter todos') : t('Manter os dois')}</button></div>
    </li>`).join('')}</ul>
  </section>`;
}

// ---- Fila "Para revisar" ----------------------------------------------------------------------
const reviewList = () => store.list('transactions').filter((tx) => tx.review && tx.type !== 'transfer').sort((a, b) => b.date.localeCompare(a.date));
function reviewSection() {
  const all = reviewList();
  if (!all.length) return '';
  const list = all.slice(0, 25);
  const opts = (tx) => categoriesSorted(tx.type === 'income' ? 'income' : 'expense')
    .map((c) => `<option value="${c.id}" ${c.id === tx.categoryId ? 'selected' : ''}>${esc(c.icon)} ${esc(cname(c))}</option>`).join('');
  return `<section class="card review-card" id="revisar">
    <div class="card-head"><h2>${t('Para revisar')} <span class="count">${all.length}</span></h2>
      <button class="btn ghost sm" data-act="reviewAll">${t('Confirmar os {n} visíveis', { n: list.length })}</button></div>
    <p class="muted small">${t('Lançamentos importados sem categoria certa ou marcados "verificar". Troque a categoria se precisar e toque ✓. Ao trocar, o app oferece criar uma regra para as próximas vezes.')}</p>
    <ul class="review-list">${list.map((tx) => `<li data-id="${tx.id}">
      <div class="rv-top"><b>${esc(tx.desc || '—')}</b><span class="amt-line ${tx.type === 'income' ? 'pos' : ''}">${flag(tx.currency)}${tx.type === 'income' ? '+' : '−'} ${fmc(tx.amount, tx.currency || base())}</span></div>
      <small class="muted">${esc(dayLabel(tx.date))}${account(tx.accountId) ? ` · ${esc(account(tx.accountId).name)}` : ''}${tx.notes ? ` · ${esc(tx.notes)}` : ''}</small>
      <div class="rv-act">${isSplit(tx) ? `<button type="button" class="link small" data-act="editTx" data-id="${tx.id}">✂️ ${esc(txParts(tx).map((x) => cname(cat(x.categoryId))).join(' + '))}</button>` : `<select data-change="reviewCat" data-id="${tx.id}" aria-label="${t('Categoria')}">${opts(tx)}</select>`}
        <button class="btn sm primary" data-act="reviewOk" data-id="${tx.id}" aria-label="${t('Confirmar')}">✓</button></div>
      ${S.ruleFor === tx.id && rulePrompt(tx) ? `<div class="rv-rule">${rulePrompt(tx)}</div>` : ''}</li>`).join('')}</ul>
    ${all.length > list.length ? `<p class="muted small">${t('Mostrando 25 de {n}.', { n: all.length })}</p>` : ''}
  </section>`;
}
/** Linha "Criar regra?" depois de trocar a categoria de um lançamento. */
function rulePrompt(tx) {
  if (isSplit(tx)) return '';
  const key = ruleKey(tx.desc);
  if (!key || ruleFor(tx.desc, tx.type)?.categoryId === tx.categoryId) return '';
  const same = store.list('transactions').filter((x) => x.id !== tx.id && x.type === tx.type && x.categoryId !== tx.categoryId
    && ` ${normDesc(x.desc)} `.includes(` ${key} `) && (x.review || x.categoryId === 'c-outros-gastos' || x.categoryId === 'c-outras-receitas'));
  return `<span>${t('Sempre usar {c} quando a descrição tiver', { c: `<b>${esc(cname(cat(tx.categoryId)))}</b>` })}</span>
    <input class="rule-key" value="${esc(key)}" aria-label="${t('Texto da regra')}">
    ${same.length ? `<label class="check small"><input type="checkbox" class="rule-apply" checked> ${plural(same.length, 'aplicar também a {n} lançamento parecido', 'aplicar também a {n} lançamentos parecidos')}</label>` : ''}
    <button class="btn sm" data-act="ruleCreate" data-id="${tx.id}">${t('Criar regra')}</button>
    <button class="btn ghost sm" data-act="ruleSkip">${t('Agora não')}</button>`;
}

function topExpenses(mk) {
  const list = byCategoryRows(txOfMonth(mk)).filter((tx) => tx.type === 'expense' && !cat(tx.categoryId).savings)
    .sort((a, b) => baseAmount(b) - baseAmount(a)).slice(0, 6);
  if (!list.length) return `<p class="empty">${t('Sem despesas neste mês.')}</p>`;
  const tot = monthSummary(mk).expense;
  return `<ul class="top-list">${list.map((tx) => {
    const c = cat(tx.categoryId);
    const v = baseAmount(tx);
    return `<li><button type="button" data-act="editTx" data-id="${tx.id}">
      <span class="tl-ic">${esc(c.icon || '•')}</span>
      <span class="tl-l"><b>${esc(tx.desc || cname(c))}</b><small class="muted">${shortDate(tx.date).slice(0, 5)} · ${esc(cname(c))}${tx.part ? ` · ✂️ ${t('parte de {v}', { v: fmc(tx.part.total, tx.currency || base()) })}` : ''}</small></span>
      <span class="tl-v">${fm0(v)}<small class="muted">${tot ? pct(v / tot) : ''}</small></span></button></li>`;
  }).join('')}</ul>`;
}

/** Quem deu entrada no lançamento (o aparelho de quem lançou). */
function byLine(rec) {
  const who = rec.createdBy && personName(rec.createdBy);
  const ed = rec.updatedBy && rec.updatedBy !== rec.createdBy && personName(rec.updatedBy);
  if (!who && !ed) return '';
  const when = rec.createdAt ? dayLabel(new Date(rec.createdAt).toISOString().slice(0, 10)) : '';
  return `<p class="muted small by-line">${who ? t('Lançado por {n}', { n: esc(who) }) + (when ? ` · ${esc(when)}` : '') : ''}${ed ? ` · ${t('editado por {n}', { n: esc(ed) })}` : ''}</p>`;
}
const initial = (id) => (personName(id) || '').trim().charAt(0).toUpperCase();

function personBreakdown(s) {
  const entries = [...meta().people.map((p) => [p.id, p.name]), ['fam', t('Família (conjunto)')]]
    .map(([id, name]) => ({ id, name, v: s.byPerson[id] || 0 }));
  const tot = entries.reduce((acc, e) => acc + e.v, 0);
  if (!tot) return `<p class="empty">${t('Sem despesas neste mês.')}</p>`;
  return `<ul class="hbars people">${entries.map((e) => `
    <li><span class="hb-name">${esc(e.name)}</span>
      <span class="hb-track"><i class="p" style="width:${(e.v / tot) * 100}%"></i></span>
      <span class="hb-val">${fm0(e.v)} <small class="muted">${pct(e.v / tot)}</small></span></li>`).join('')}</ul>`;
}

/**
 * Valor guardado numa meta. Ligada a uma categoria de poupança: o último valor informado
 * mais os lançamentos dessa categoria feitos depois dele.
 */
function goalCurrent(g) {
  const cur = Number(g.current) || 0;
  if (!g.catId) return cur;
  const since = g.sinceAt || 0;
  return round2(cur + store.list('transactions')
    .filter((tx) => tx.type === 'expense' && tx.categoryId === g.catId && (tx.createdAt || 0) > since)
    .reduce((a, tx) => a + baseAmount(tx), 0));
}

function goalsMini() {
  const goals = store.list('goals');
  if (!goals.length) return '';
  return `<div class="card-head sub"><h2>${t('Metas')}</h2><a href="#/metas" class="link">${t('Ver')}</a></div>
    <ul class="hbars">${goals.map((g) => `
      <li><span class="hb-name">${esc(g.icon || '◎')} ${esc(g.name)}</span>
      <span class="hb-track"><i class="goal" style="width:${Math.min(100, (goalCurrent(g) / g.target) * 100 || 0)}%"></i></span>
      <span class="hb-val">${pct(goalCurrent(g) / g.target)}</span></li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------------
// Lançamentos
// ---------------------------------------------------------------------
function filteredTx() {
  const q = normDesc(S.q);
  const qRaw = S.q.trim().toLowerCase();
  let list = qRaw ? store.list('transactions') : txOfMonth(S.month);
  if (qRaw) {
    list = list.filter((tx) => normDesc(tx.desc).includes(q) || (tx.desc || '').toLowerCase().includes(qRaw)
      || (tx.notes || '').toLowerCase().includes(qRaw) || (tx.place && (placeLabel(tx.place).toLowerCase().includes(qRaw) || (tx.place.online && qRaw === 'online'))) || txParts(tx).some((x) => cname(cat(x.categoryId)).toLowerCase().includes(qRaw))
      || String(tx.amount).includes(qRaw));
  }
  const { cat: fc, person, account: fa, type } = S.f;
  if (fc) list = list.filter((tx) => (fc.startsWith('g:') ? txParts(tx).some((x) => cat(x.categoryId).group === fc.slice(2)) : txHasCategory(tx, fc)));
  if (person) list = list.filter((tx) => (tx.createdBy || '') === person);
  if (fa) list = list.filter((tx) => (tx.accountId || '') === fa || (tx.type === 'transfer' && fa && tx.toAccountId === fa));
  if (type) list = list.filter((tx) => tx.type === type);
  return list.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

function viewTransactions() {
  const list = filteredTx();
  const inc = list.filter((tx) => tx.type === 'income').reduce((s, tx) => s + baseAmount(tx), 0);
  const exp = list.filter((tx) => tx.type === 'expense').reduce((s, tx) => s + baseAmount(tx), 0);
  const byDay = {};
  for (const tx of list) (byDay[tx.date] ||= []).push(tx);
  const anyFilter = S.q || Object.values(S.f).some(Boolean);

  return `${pageHeader(t('Lançamentos'), {
    month: !S.q,
    actions: `<button class="btn ghost sm" data-act="openImport">${t('Importar extrato')}</button>
      <button class="btn ghost sm" data-act="exportCsv">${t('Exportar')}</button>`,
  })}
  ${dupesSection()}
  ${reviewSection()}
  <section class="filters">
    <input id="q" type="search" placeholder="${t('Buscar em todos os meses…')}" value="${esc(S.q)}" data-input="q" autocomplete="off">
    <select id="f-cat" data-change="filter" data-k="cat" aria-label="${t('Categoria')}"><option value="">${t('Todas as categorias')}</option>
      ${groupsOf('expense').concat(groupsOf('income')).map((g) => `<optgroup label="${esc(groupName(g))}">
        <option value="g:${esc(g)}" ${S.f.cat === 'g:' + g ? 'selected' : ''}>${t('Todo o grupo {g}', { g: esc(groupName(g)) })}</option>
        ${categoriesSorted().filter((c) => c.group === g).map((c) => `<option value="${c.id}" ${S.f.cat === c.id ? 'selected' : ''}>${esc(c.icon)} ${esc(cname(c))}</option>`).join('')}
      </optgroup>`).join('')}</select>
    <select id="f-person" data-change="filter" data-k="person" aria-label="${t('Lançado por')}"><option value="">${t('Lançado por: todos')}</option>${personOptions(S.f.person, { withFamily: false })}</select>
    <select id="f-acc" data-change="filter" data-k="account" aria-label="${t('Conta')}"><option value="">${t('Todas as contas')}</option>${store.list('accounts').map((a) => `<option value="${a.id}" ${S.f.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
    <select id="f-type" data-change="filter" data-k="type" aria-label="${t('Tipo')}"><option value="">${t('Receitas e despesas')}</option>
      <option value="expense" ${S.f.type === 'expense' ? 'selected' : ''}>${t('Só despesas')}</option>
      <option value="income" ${S.f.type === 'income' ? 'selected' : ''}>${t('Só receitas')}</option>
      <option value="transfer" ${S.f.type === 'transfer' ? 'selected' : ''}>${t('Só transferências')}</option></select>
    ${anyFilter ? `<button class="btn ghost sm" data-act="clearFilters">${t('Limpar')}</button>` : ''}
  </section>
  <section class="sumline">
    <span>${plural(list.length, '{n} lançamento', '{n} lançamentos')}</span>
    <span class="pos">+ ${fm(inc)}</span><span class="neg">− ${fm(exp)}</span>
  </section>
  ${(() => {
    const a = S.f.account && account(S.f.account);
    const b = a && accountBalance(a);
    if (!a) return '';
    return `<section class="acct-bal-line"><span>${acctLogo(a, 'xs')} ${esc(a.name)}</span>${b
      ? `<span>${acctKind(a) === 'card' ? t('Devido hoje') : t('Saldo hoje')} <b class="${b.balance < 0 && acctKind(a) !== 'card' ? 'neg' : ''}">${flag(b.currency)}${fmc(acctKind(a) === 'card' ? -b.balance : b.balance, b.currency)}</b></span>
         <button class="link small" data-act="editAccount" data-id="${a.id}">${t('Conferir com o banco')}</button>`
      : `<button class="link small" data-act="editAccount" data-id="${a.id}">${t('Informar saldo inicial')}</button>`}</section>`;
  })()}
  ${list.length ? Object.entries(byDay).map(([d, txs]) => `
    <section class="day">
      <h3>${S.q ? `${dayLabel(d)} ${d.slice(0, 4)}` : dayLabel(d)}<span>${fm(txs.reduce((s, tx) => s + (tx.type === 'income' ? 1 : tx.type === 'transfer' ? 0 : -1) * baseAmount(tx), 0))}</span></h3>
      <ul class="tx-list">${txs.map(txRow).join('')}</ul>
    </section>`).join('')
    : `<div class="empty big">${anyFilter ? t('Nada encontrado com esses filtros.') : t('Nenhum lançamento em {m}.', { m: monthLabel(S.month) })}
        <div><button class="btn primary" data-act="newTx">+ ${t('Lançar')}</button> <button class="btn ghost" data-act="openImport">${t('Importar extrato CSV')}</button></div></div>`}`;
}

function txRow(tx) {
  const isT = tx.type === 'transfer';
  const c = isT ? { icon: '⇄', name: t('Transferência') } : cat(tx.categoryId);
  const a = account(tx.accountId);
  const to = isT ? account(tx.toAccountId) : null;
  const foreign = tx.currency && tx.currency !== base();
  const side = (x) => (x ? `${acctLogo(x, 'xs')}${esc(x.name)}` : esc(t('fora do app')));
  const parts = isT ? [] : txParts(tx);
  const split = parts.length > 1;
  const cur = tx.currency || base();
  const meta1 = isT
    ? `${esc(t('Transferência'))} · ${side(a)} → ${side(to)}`
    : split
      ? parts.map((x) => `${esc(cname(cat(x.categoryId)))} ${fmc(x.amount, cur)}`).join(' + ') + (a ? ` · ${acctLogo(a, 'xs')}${esc(a.name)}` : '')
      : [cname(c)].filter(Boolean).map(esc).join(' · ') + (a ? ` · ${acctLogo(a, 'xs')}${esc(a.name)}` : '');
  return `<li><button class="tx" data-act="editTx" data-id="${tx.id}">
    <span class="tx-ic">${split ? '✂️' : esc(c.icon)}</span>
    <span class="tx-main"><b>${esc(tx.desc || (isT ? t('Transferência') : cname(c)))}</b><small ${split ? `title="${esc(parts.map((x) => `${cname(cat(x.categoryId))}: ${fmc(x.amount, cur)}`).join(' · '))}"` : ''}>${tx.createdBy ? `<i class="by" title="${esc(t('Lançado por {n}', { n: personName(tx.createdBy) }))}">${esc(initial(tx.createdBy))}</i>` : ''}${meta1}${hasCity(tx.place) && !normPlace(tx.desc).includes(normPlace(tx.place.city)) ? ` · ${tx.place.online ? '🌐 ' : ''}${esc(tx.place.city)}` : ''}${tx.recurringId ? ' · ↻' : ''}${tx.notes ? ' · ✎' : ''}${tx.receipt?.path ? ' · 📎' : ''}</small></span>
    <span class="tx-amt ${tx.type === 'income' ? 'pos' : isT ? 'xfer' : ''}"><span class="amt-line">${flag(tx.currency)}${tx.type === 'income' ? '+' : isT ? '⇄' : '−'} ${fmc(tx.amount, tx.currency || base())}</span>
      ${isT && tx.toAmount ? `<small>→ ${fmc(tx.toAmount, tx.toCurrency)}</small>` : foreign ? `<small>≈ ${fm(baseAmount(tx))}</small>` : ''}</span>
  </button></li>`;
}

function personOptions(selected, { withFamily = true } = {}) {
  const opts = meta().people.map((p) => `<option value="${p.id}" ${selected === p.id ? 'selected' : ''}>${esc(p.name)}</option>`);
  if (withFamily) opts.push(`<option value="fam" ${selected === 'fam' ? 'selected' : ''}>${t('Família (conjunto)')}</option>`);
  return opts.join('');
}

// ---------------------------------------------------------------------
// Orçamento
// ---------------------------------------------------------------------
function viewBudget() {
  return `${pageHeader(t('Orçamento'), { month: S.budgetTab === 'mes' })}
  <div class="seg">
    <button class="${S.budgetTab === 'mes' ? 'on' : ''}" data-act="budgetTab" data-v="mes">${t('Mês')}</button>
    <button class="${S.budgetTab === 'ano' ? 'on' : ''}" data-act="budgetTab" data-v="ano">${t('Ano')} ${S.month.slice(0, 4)}</button>
  </div>
  ${S.budgetTab === 'ano' ? budgetYear() : budgetMonth()}`;
}

function budgetMonth() {
  const mk = S.month;
  const s = monthSummary(mk);
  const prog = monthProgress(mk);
  const fixed = fixedCats(mk);
  const sumBud = (type, pred = () => true) =>
    categoriesSorted(type).filter(pred).reduce((acc, c) => acc + budgetFor(c.id, mk), 0);
  const plannedIncome = sumBud('income');
  const plannedExp = sumBud('expense', (c) => !c.savings);
  const plannedSav = sumBud('expense', (c) => c.savings);
  const toAllocate = plannedIncome - plannedExp - plannedSav;

  const editing = S.budgetMode === 'editar';
  const viewRow = (c, type) => {
    const b = budgetFor(c.id, mk);
    const sp = s.byCat[c.id] || 0;
    const left = b - sp;
    return `<div class="brow view">
      <span class="b-name">${esc(c.icon)} ${esc(cname(c))}</span>
      <span class="b-nums"><b>${fm0(sp)}</b> <small class="muted">${b ? `${t('de')} ${fm0(b)}` : t('sem orçamento')}</small></span>
      <span class="b-left ${type === 'expense' && left < 0 ? 'neg' : ''}">${b ? (type === 'income' ? pct(sp / b) : left >= 0 ? t('resta {v}', { v: fm0(left) }) : t('estourou {v}', { v: fm0(-left) })) : ''}</span>
      ${b ? `<span class="b-bar">${progressBar(sp, b, type === 'expense' ? paceOf(c, mk, prog, fixed) : null)}</span>` : ''}
    </div>`;
  };
  const section = (type, groups) => groups.map((g) => {
    let cats = categoriesSorted(type).filter((c) => c.group === g);
    if (!editing || S.hideEmpty) cats = cats.filter((c) => budgetFor(c.id, mk) || s.byCat[c.id] || (editing && c.budget));
    if (!cats.length) return '';
    if (!editing) {
      const gb = cats.reduce((acc, c) => acc + budgetFor(c.id, mk), 0);
      const gs = cats.reduce((acc, c) => acc + (s.byCat[c.id] || 0), 0);
      const over = type === 'expense' && gb && gs > gb;
      return `<details class="bgroup" open><summary><span>${esc(groupName(g))}</span><span class="bg-tot ${over ? 'neg' : ''}">${fm0(gs)}${gb ? ` <small>${t('de')} ${fm0(gb)}</small>` : ''}</span></summary>
        ${cats.map((c) => viewRow(c, type)).join('')}</details>`;
    }
    if (!cats.length) return '';
    const gb = cats.reduce((acc, c) => acc + budgetFor(c.id, mk), 0);
    const gs = cats.reduce((acc, c) => acc + (s.byCat[c.id] || 0), 0);
    return `<section class="bgroup">
      <h3><span>${esc(groupName(g))}</span><span class="bg-tot">${fm0(gs)} <small>${t('de')} ${fm0(gb)}</small></span></h3>
      ${cats.map((c) => {
        const b = budgetFor(c.id, mk);
        const sp = s.byCat[c.id] || 0;
        const override = !!store.get('budgets', `${mk}|${c.id}`);
        const val = S.budgetEdit === 'padrao' ? (c.budget || '') : (b || '');
        const left = b - sp;
        const hint = catHint(c);
        return `<div class="brow">
          <span class="b-name">${esc(c.icon)} ${esc(cname(c))}${override ? ` <em class="tag" title="${t('Valor ajustado só para este mês')}">${t('ajustado')}</em>` : ''}${hint ? `<small class="hint">${esc(hint)}</small>` : ''}</span>
          <label class="b-in"><span class="cur">${CURRENCIES[base()]?.symbol || ''}</span>
            <input id="b-${c.id}" inputmode="decimal" value="${val}" placeholder="0" data-change="budget" data-id="${c.id}" aria-label="${t('Orçamento')} ${esc(cname(c))}"></label>
          <span class="b-spent">${type === 'income' ? t('recebido') : t('gasto')} <b>${fm0(sp)}</b></span>
          <span class="b-left ${type === 'expense' && left < 0 ? 'neg' : ''}">${b ? (type === 'income' ? `${pct(sp / b)}` : left >= 0 ? t('resta {v}', { v: fm0(left) }) : `−${fm0(-left)}`) : ''}</span>
          ${b ? `<span class="b-bar">${progressBar(sp, b, paceOf(c, mk, prog, fixed))}</span>` : '<span class="b-bar"></span>'}
        </div>`;
      }).join('')}
    </section>`;
  }).join('');

  return `
  <section class="card plan">
    <div class="plan-grid">
      <div><span>${t('Receita prevista')}</span><b>${fm0(plannedIncome)}</b><small>${t('realizado {v}', { v: fm0(s.income) })}</small></div>
      <div><span>${t('Despesas orçadas')}</span><b>${fm0(plannedExp)}</b><small>${t('gasto {v}', { v: fm0(s.expense) })}</small></div>
      <div><span>${t('Poupança planejada')}</span><b>${fm0(plannedSav)}</b><small>${t('realizado {v}', { v: fm0(s.savings) })}</small></div>
      <div class="${toAllocate < 0 ? 'neg' : toAllocate > 0 ? 'warnc' : 'pos'}"><span>${t('Saldo a alocar')}</span><b>${fm0(toAllocate)}</b>
        <small>${!plannedIncome && !plannedExp && !plannedSav ? t('sem orçamento') : toAllocate === 0 ? t('orçamento base zero ✓') : toAllocate > 0 ? t('receita ainda sem destino') : t('orçado acima da receita')}</small></div>
    </div>
  </section>
  ${!editing ? `<div class="edit-mode view-tools">
    <button class="btn sm" data-act="budgetMode" data-v="editar">✎ ${t('Editar orçamento')}</button>
    <a class="btn ghost sm" href="#/recorrentes">↻ ${t('Contas fixas')}</a>
  </div>` : `<div class="edit-mode">
    <button class="btn primary sm" data-act="budgetMode" data-v="ver">✓ ${t('Concluir')}</button>
    <span>${t('Editar valores:')}</span>
    <div class="seg small">
      <button class="${S.budgetEdit === 'padrao' ? 'on' : ''}" data-act="budgetEdit" data-v="padrao">${t('Padrão (todo mês)')}</button>
      <button class="${S.budgetEdit === 'mes' ? 'on' : ''}" data-act="budgetEdit" data-v="mes">${t('Só {m}', { m: monthLabel(mk) })}</button>
    </div>
    ${S.budgetEdit === 'mes' ? `<small class="muted">${t('Deixe em branco para voltar ao padrão.')}</small>` : ''}
    <button class="btn ghost sm" data-act="copyBudgetFromActuals">${t('Sugerir pela média de 3 meses')}</button>
    <label class="check-inline"><input type="checkbox" data-change="hideEmpty" ${S.hideEmpty ? 'checked' : ''}> ${t('Ocultar categorias zeradas')}</label>
  </div>`}
  ${(() => {
    const inc = section('income', groupsOf('income')), exp = section('expense', groupsOf('expense'));
    const none = !editing && !plannedIncome && !plannedExp && !plannedSav;
    return `${none ? `<p class="muted empty-note">${t('Ainda não há orçamento para {m}. Toque em “Editar orçamento” para definir os valores.', { m: monthLabel(mk) })}</p>` : ''}
      ${inc.trim() ? `<h2 class="sec-title">${t('Receitas')}</h2>${inc}` : ''}
      ${exp.trim() ? `<h2 class="sec-title">${t('Despesas')}</h2>${exp}` : ''}`;
  })()}`;
}

function budgetYear() {
  const y = S.month.slice(0, 4);
  const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`);
  const sums = Object.fromEntries(months.map((m) => [m, monthSummary(m)]));
  const cm = currentMonth();
  const row = (c) => {
    const vals = months.map((m) => sums[m].byCat[c.id] || 0);
    const buds = months.map((m) => budgetFor(c.id, m));
    const tot = vals.reduce((a, b) => a + b, 0);
    const bud = buds.reduce((a, b) => a + b, 0);
    if (!tot && !bud) return '';
    // Variação só até o mês atual: comparar com o orçamento de meses que ainda não chegaram não faz sentido.
    const elapsed = months.map((m) => m <= cm);
    const budToDate = buds.reduce((acc, b, i) => acc + (elapsed[i] ? b : 0), 0);
    const totToDate = vals.reduce((acc, v, i) => acc + (elapsed[i] ? v : 0), 0);
    const hasElapsed = elapsed.some(Boolean);
    const varc = c.type === 'income' ? totToDate - budToDate : budToDate - totToDate;
    return `<tr><td class="sticky">${esc(c.icon)} ${esc(cname(c))}</td>${vals.map((v, i) =>
      months[i] > cm && !v && buds[i] ? `<td class="r fut plan">${compactMoney(buds[i])}</td>`
        : `<td class="r ${months[i] > cm ? 'fut' : ''}">${v ? compactMoney(v) : ''}</td>`).join('')}
      <td class="r b">${compactMoney(tot)}</td><td class="r">${compactMoney(bud)}</td>
      <td class="r ${hasElapsed && budToDate ? (varc < 0 ? 'neg' : 'pos') : 'muted'}">${hasElapsed && budToDate ? compactMoney(varc) : '—'}</td></tr>`;
  };
  // Meses futuros sem nada lançado mostram o planejado (em itálico).
  const plan = (m) => {
    const sum = (type, pred = () => true) => categoriesSorted(type).filter(pred).reduce((acc, c) => acc + budgetFor(c.id, m), 0);
    const income = sum('income'), expense = sum('expense', (c) => !c.savings), savings = sum('expense', (c) => c.savings);
    return { income, expense, savings, net: income - expense - savings };
  };
  const plans = Object.fromEntries(months.map((m) => [m, plan(m)]));
  const isPlan = (m) => m > cm && !sums[m].income && !sums[m].expense;
  const tline = (label, fn, cls = '') => `<tr class="tot ${cls}"><td class="sticky">${label}</td>${months.map((m) =>
    isPlan(m) && fn(plans[m]) ? `<td class="r plan">${compactMoney(fn(plans[m]))}</td>` : `<td class="r">${compactMoney(fn(sums[m]))}</td>`).join('')}<td class="r b">${compactMoney(months.reduce((acc, m) => acc + fn(sums[m]), 0))}</td><td class="r">${compactMoney(months.reduce((acc, m) => acc + fn(plans[m]), 0))}</td><td></td></tr>`;
  return `
  <div class="year-nav"><button class="icon-btn" data-act="year" data-d="-1">‹</button><b>${y}</b><button class="icon-btn" data-act="year" data-d="1">›</button>
    <small class="muted">${t('Valores em {c}, sem centavos.', { c: base() })} ${t('Realizado por mês (em itálico: o orçado dos meses que ainda não chegaram) · Orçado = soma dos 12 meses · Var. = realizado vs. orçado até o mês atual; positiva = melhor que o orçado')}</small></div>
  <div class="table-wrap"><table class="tbl year">
    <thead><tr><th class="sticky">${t('Categoria')}</th>${months.map((m) => `<th class="r"><button class="link" data-act="setMonth" data-m="${m}" data-go="mes">${monthShort(m)}</button></th>`).join('')}
      <th class="r">${t('Total')}</th><th class="r">${t('Orçado')}</th><th class="r">${t('Var.')}</th></tr></thead>
    <tbody>
      ${tline(t('Receitas'), (s) => s.income, 'inc')}
      ${tline(t('Despesas'), (s) => s.expense, 'exp')}
      ${tline(t('Poupança/investido'), (s) => s.savings)}
      ${tline(t('Saldo'), (s) => s.net, 'net')}
      <tr class="sep"><td colspan="16"></td></tr>
      ${categoriesSorted('income').map(row).join('')}
      ${groupsOf('expense').map((g) => {
        const rows = categoriesSorted('expense').filter((c) => c.group === g).map(row).join('');
        return rows ? `<tr class="grp"><td class="sticky" colspan="16">${esc(groupName(g))}</td></tr>${rows}` : '';
      }).join('')}
    </tbody></table></div>`;
}
// Tabela anual: um só padrão — valor inteiro com separador de milhar, sem símbolo (a moeda vai no cabeçalho).
const compactMoney = (v) => {
  const n = Math.round(Number(v) || 0);
  if (!n) return '0';
  return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString(store.device.numberLocale || 'en-US', { maximumFractionDigits: 0 });
};

// ---------------------------------------------------------------------
// Investimentos
// ---------------------------------------------------------------------
function invRows() {
  return store.list('investments')
    .filter((i) => S.showArchived || !i.archived)
    .map((inv) => {
      const st = invStats(inv);
      return { inv, st, baseNow: toBase(st.value, inv.currency) };
    });
}

function viewInvestments() {
  const all = store.list('investments');
  const cm = currentMonth();
  const rows = invRows();
  const active = rows.filter((r) => !r.inv.archived);
  const total = active.reduce((acc, r) => acc + r.baseNow, 0);
  const prevNW = netWorthAt(addMonths(cm, -1), false);
  const nowNW = netWorthAt(cm, true);
  const ytd = rows.reduce((acc, r) => acc + toBase(r.st.ytdGain, r.inv.currency), 0);
  const brlRate = rateFor('BRL');
  const hasUnits = all.some((i) => i.mode === 'units' && !i.archived && i.market && i.market !== 'MANUAL');
  const hasBalance = active.some((r) => r.inv.mode !== 'units');
  const waiting = awaitingQuote();
  const waitingIds = new Set(waiting.map((i) => i.id));
  const actions = `${hasUnits ? `<button class="btn ghost sm" data-act="refreshQuotes">${t('Atualizar cotações')}</button>` : ''}
    <button class="btn ghost sm" data-act="invClose" ${hasBalance ? '' : 'disabled'}>${t('Atualizar saldos')}</button>
    <button class="btn ghost sm" data-act="invImport">${t('Importar (CSV)')}</button>
    <button class="btn primary sm" data-act="editInvestment">+ ${t('Investimento')}</button>`;
  const qi = store.device.quotesInfo;
  const quotesNote = hasUnits ? `<p class="quotes-note ${qi?.updatedAt ? '' : 'warn-note'}">${qi?.updatedAt
    ? `${t('Cotações automáticas de {d}', { d: new Date(qi.updatedAt).toLocaleString(dateLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) })} · B3, Tesouro, CVM, Nasdaq, CoinGecko${qi.errors && Object.keys(qi.errors).length ? ` · <a href="#" class="link" data-act="showQuoteErrors">${plural(Object.keys(qi.errors).length, '{n} aviso', '{n} avisos')}</a>` : ''}`
    : t('Cotações automáticas ainda não chegaram. Instale o robô de cotações no repositório de dados (README, seção "Robô de cotações") ou toque em Atualizar cotações.')}</p>
    ${waiting.length ? `<p class="quotes-note warn-note">${t('{n} aguardando a primeira cotação ({s}) — por enquanto mostram o preço de compra.', { n: plural(waiting.length, '{n} ativo', '{n} ativos'), s: waiting.slice(0, 6).map((i) => esc(i.symbol)).join(', ') + (waiting.length > 6 ? '…' : '') })}
      ${actionsUrl() ? `<a class="link" href="${actionsUrl()}" target="_blank" rel="noopener">${t('Rodar o robô agora no GitHub')} ↗</a>` : ''}</p>` : ''}` : '';

  if (!all.length) {
    return `${pageHeader(t('Investimentos'), { month: false, actions })}
    <div class="empty big">${t('Cadastre contas de investimento, previdência, 401(k), corretoras no Brasil e nos EUA. Atualize o saldo uma vez por mês e acompanhe patrimônio, alocação e rendimento.')}
      <div><button class="btn primary" data-act="editInvestment">+ ${t('Cadastrar investimento')}</button>
        <button class="btn ghost" data-act="invImport">${t('Importar (CSV)')}</button></div></div>`;
  }

  const series = Array.from({ length: 12 }, (_, i) => addMonths(cm, i - 11))
    .map((m) => ({ m, nw: netWorthAt(m, m === cm) }));
  const alloc = (keyFn, labelFn, htmlFn = null) => {
    const map = {};
    for (const r of active) { const k = keyFn(r); map[k] = (map[k] || 0) + r.baseNow; }
    const list = Object.entries(map).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!list.length) return `<p class="empty">${t('Sem saldos.')}</p>`;
    return `<ul class="hbars alloc">${list.map(([k, v]) => `<li><span class="hb-name">${htmlFn ? htmlFn(k) : ''}${esc(labelFn(k))}</span>
      <span class="hb-track"><i class="goal" style="width:${(v / total) * 100}%"></i></span>
      <span class="hb-val">${pct(v / total)} <small class="muted">${compact(v)}</small></span></li>`).join('')}</ul>`;
  };
  const kpi = (label, val, sub = '', cls = '') =>
    `<div class="kpi ${cls}"><span>${label}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const delta = nowNW - prevNW;

  return `${pageHeader(t('Investimentos'), { month: false, actions })}
  ${quotesNote}
  <section class="kpis">
    ${kpi(t('Patrimônio investido'), fm0(total), base() !== 'BRL' ? `≈ ${fmc0(total * brlRate, 'BRL')}` : '')}
    ${kpi(t('Variação no mês'), (delta >= 0 ? '+' : '') + fm0(delta), t('vs. fim de {m} (inclui câmbio)', { m: monthLabel(addMonths(cm, -1), true) }), delta < 0 ? 'neg' : '')}
    ${kpi(t('Rendimento no ano'), (ytd >= 0 ? '+' : '') + fm0(ytd), t('sem aportes/resgates e sem efeito câmbio'), ytd < 0 ? 'neg' : '')}
    ${kpi(t('Câmbio'), `R$ ${fmRate(brlRate)}`, meta().fxSource ? `${esc(meta().fxSource)} · ${shortDate(meta().fxDate)}` : t('manual'))}
  </section>
  <div class="grid2">
    <section class="card">
      <div class="card-head"><h2>${t('Evolução do patrimônio')}</h2></div>
      ${barChart(series, [{ key: 'nw', cls: 'nw', label: t('Patrimônio') }], { aria: t('Patrimônio nos últimos 12 meses') })}
      <p class="muted small">${t('Saldo informado em cada fim de mês, convertido pelo câmbio da época.')}</p>
    </section>
    <section class="card">
      <div class="card-head"><h2>${t('Alocação')}</h2></div>
      <h3 class="mini">${t('Por classe')}</h3>${alloc((r) => r.inv.class || 'other', className)}
      <h3 class="mini">${t('Por moeda')}</h3>${alloc((r) => r.inv.currency, (k) => k, flag)}
    </section>
  </div>
  ${INV_CLASSES.map((k) => {
    const list = rows.filter((r) => (r.inv.class || 'other') === k).sort((a, b) => b.baseNow - a.baseNow);
    if (!list.length) return '';
    const sub = list.filter((r) => !r.inv.archived).reduce((acc, r) => acc + r.baseNow, 0);
    return `<section class="inv-group">
      <h3><span>${esc(className(k))}</span><span>${fm0(sub)}</span></h3>
      <ul class="tx-list">${list.map(({ inv, st, baseNow }) => `<li class="${inv.archived ? 'off' : ''}"><button class="tx inv" data-act="invDetail" data-id="${inv.id}">
        <span class="tx-ic">${esc(invIcon(inv))}</span>
        <span class="tx-main"><b>${esc(inv.name)}${inv.mode === 'units' && inv.symbol && !inv.name.toLowerCase().includes(inv.symbol.toLowerCase()) ? ` <em class="tag">${esc(inv.symbol)}</em>` : ''}</b><small>${[inv.institution, inv.currency].filter(Boolean).map(esc).join(' · ')}
          · ${inv.mode === 'units' && waitingIds.has(inv.id) ? `<em class="tag warn">${t('aguardando cotação')}</em>` : st.last ? (st.daysSince > 45 ? `<em class="tag warn">${t('atualizado há {n} dias', { n: st.daysSince })}</em>` : t('atualizado em {d}', { d: shortDate(st.last.date) })) : t('sem saldo')}${inv.archived ? ` · ${t('encerrado')}` : ''}</small></span>
        <span class="tx-amt"><span class="amt-line">${flag(inv.currency)}${fmc0(st.value, inv.currency)}</span>
          ${inv.mode === 'units' ? `<small>${fmtQty(unitsTimeline(inv).qty)} × ${fmc(unitsTimeline(inv).price || 0, inv.currency)}</small>` : ''}
          <small>${inv.currency !== base() ? `${fm0(baseNow)} · ` : ''}${Number.isFinite(st.ytdPct) && st.ytdGain ? `<span class="${st.ytdGain < 0 ? 'neg' : 'pos'}">${st.ytdGain > 0 ? '+' : ''}${pct(st.ytdPct, 1)} ${t('no ano')}</span>` : ''}</small></span>
      </button></li>`).join('')}</ul>
    </section>`;
  }).join('')}
  <label class="check-inline muted small"><input type="checkbox" data-change="showArchived" ${S.showArchived ? 'checked' : ''}> ${t('Mostrar encerrados')}</label>`;
}

// ---------------------------------------------------------------------
// Contas fixas (recorrentes)
// ---------------------------------------------------------------------
/** Bandeirinha da moeda (SVG simples — emoji de bandeira não aparece no Windows). */
const FLAGS = {
  USD: '<rect width="18" height="12" fill="#fff"/>' + [0, 2, 4, 6, 8, 10, 12].map((i) => `<rect y="${(i * 12 / 13).toFixed(2)}" width="18" height="${(12 / 13).toFixed(2)}" fill="#b22234"/>`).join('') + '<rect width="7.6" height="6.46" fill="#3c3b6e"/>',
  BRL: '<rect width="18" height="12" fill="#009c3b"/><path d="M9 1.6 16.2 6 9 10.4 1.8 6z" fill="#ffdf00"/><circle cx="9" cy="6" r="2.7" fill="#002776"/>',
  EUR: '<rect width="18" height="12" fill="#003399"/>' + Array.from({ length: 12 }, (_, i) => `<circle cx="${(9 + 3.6 * Math.cos(i * Math.PI / 6)).toFixed(2)}" cy="${(6 + 3.6 * Math.sin(i * Math.PI / 6)).toFixed(2)}" r=".55" fill="#fc0"/>`).join(''),
};
const FLAG_NAME = { USD: 'US$ — dólar', BRL: 'R$ — real', EUR: '€ — euro' };
function flag(cur) {
  const c = cur || base();
  if (!FLAGS[c]) return '';
  return `<svg class="flag" viewBox="0 0 18 12" role="img" aria-label="${FLAG_NAME[c]}"><title>${FLAG_NAME[c]}</title>${FLAGS[c]}</svg>`;
}
/** "🇺🇸 $11,632 · 🇧🇷 R$ 1,320" — soma por moeda, sem converter. */
function byCurrency(list) {
  const m = {};
  for (const r of list) m[r.currency || base()] = (m[r.currency || base()] || 0) + (Number(r.amount) || 0);
  return Object.entries(m).sort(([a], [b]) => (a === base() ? -1 : b === base() ? 1 : a.localeCompare(b)))
    .map(([c, v]) => `<span class="cur-sum">${flag(c)}${fmc0(v, c)}</span>`).join('');
}

function viewRecurring() {
  const all = store.list('recurring').sort((a, b) => (a.day || 1) - (b.day || 1) || (a.desc || '').localeCompare(b.desc || ''));
  const cm = currentMonth();
  const isOn = (r) => r.active !== false && (!r.endMonth || r.endMonth >= cm);
  const on = all.filter(isOn), off = all.filter((r) => !isOn(r));
  const inc = on.filter((r) => r.type === 'income'), exp = on.filter((r) => r.type !== 'income');
  const sumBase = (l) => l.reduce((acc, r) => acc + baseAmount({ amount: r.amount, currency: r.currency }), 0);
  const item = (r) => `
    <li class="${isOn(r) ? '' : 'off'}"><button class="tx" data-act="editRecurring" data-id="${r.id}">
      <span class="tx-ic">${esc(cat(r.categoryId).icon)}</span>
      <span class="tx-main"><b>${esc(r.desc)}</b><small>${t('dia {n}', { n: r.day || 1 })} · ${esc(cname(cat(r.categoryId)))}${r.variable ? ` · ${t('valor variável')}` : ''}${r.endMonth ? ` · ${t('até {m}', { m: monthLabel(r.endMonth, true) })}` : ''}${r.active === false ? ` · ${t('pausada')}` : ''}</small></span>
      <span class="tx-amt ${r.type === 'income' ? 'pos' : ''}"><span class="amt-line">${flag(r.currency)}${fmc(r.amount, r.currency || base())}${r.variable ? '<em class="approx">~</em>' : ''}</span></span>
    </button></li>`;
  const section = (title, list, cls) => list.length ? `<section class="rec-sec ${cls}">
    <h2 class="rec-head"><span>${title}</span><span class="rec-tot">${byCurrency(list)}<b>≈ ${fm0(sumBase(list))}</b></span></h2>
    <ul class="rec-list">${list.map(item).join('')}</ul></section>` : '';
  const net = sumBase(inc) - sumBase(exp);
  return `${pageHeader(t('Contas fixas'), { month: false, actions: `<button class="btn primary sm" data-act="editRecurring">+ ${t('Nova')}</button>` })}
  <p class="muted">${t('Despesas e receitas que se repetem todo mês. No painel você lança cada uma com um toque. Marque como valor variável as contas que mudam (luz, gás) para confirmar o valor ao lançar.')}</p>
  ${all.length ? `
  <section class="kpis rec-kpis">
    <div class="kpi"><span>${t('Receitas fixas por mês')}</span><b class="pos">${fm0(sumBase(inc))}</b><small class="cur-line">${byCurrency(inc) || '—'}</small></div>
    <div class="kpi"><span>${t('Despesas fixas por mês')}</span><b>${fm0(sumBase(exp))}</b><small class="cur-line">${byCurrency(exp) || '—'}</small></div>
    <div class="kpi ${net < 0 ? 'neg' : 'pos'}"><span>${t('Sobra das fixas')}</span><b>${fm0(net)}</b><small>${t('receitas − despesas, em {c} pelo câmbio de hoje', { c: base() })}</small></div>
  </section>
  ${section(t('Despesas fixas'), exp, 'exp')}
  ${section(t('Receitas fixas'), inc, 'inc')}
  ${off.length ? `<section class="rec-sec off"><h2 class="rec-head"><span>${t('Pausadas ou encerradas')}</span></h2><ul class="rec-list">${off.map(item).join('')}</ul></section>` : ''}
  <p class="muted small rec-legend"><span>${flag('USD')}${t('em dólar')}</span><span>${flag('BRL')}${t('em real')}</span><span>~ ${t('valor variável (média dos últimos meses)')}</span><span>≈ ${t('total convertido para {c} pelo câmbio de hoje', { c: base() })}</span></p>`
    : `<div class="empty big">${t('Nenhuma conta fixa cadastrada.')}<div><button class="btn primary" data-act="editRecurring">+ ${t('Cadastrar')}</button></div></div>`}`;
}

// ---------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------
function viewGoals() {
  const goals = store.list('goals').sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  return `${pageHeader(t('Metas'), { month: false, actions: `<button class="btn primary sm" data-act="editGoal">+ ${t('Nova meta')}</button>` })}
  ${goals.length ? `<div class="goals">${goals.map((g) => {
    const curV = goalCurrent(g);
    const r = g.target ? curV / g.target : 0;
    const left = Math.max(0, g.target - curV);
    let monthsLeft = null;
    if (g.deadline) {
      const [y, m] = g.deadline.split('-').map(Number);
      const [cy, cmn] = currentMonth().split('-').map(Number);
      monthsLeft = (y - cy) * 12 + (m - cmn);
    }
    return `<section class="card goal">
      <div class="card-head"><h2>${esc(g.icon || '◎')} ${esc(g.name)}</h2><button class="btn ghost sm" data-act="editGoal" data-id="${g.id}">${t('Editar')}</button></div>
      <div class="goal-nums"><b>${fm0(curV)}</b><span>${t('de')} ${fm0(g.target)}</span><em>${pct(r)}</em></div>
      ${progressBar(curV, g.target)}
      <p class="muted small">${left ? t('Faltam {v}', { v: fm0(left) }) : t('Meta atingida 🎉')}${g.deadline ? ` · ${t('prazo {m}', { m: monthLabel(g.deadline) })}` : ''}${
        left && monthsLeft > 0 ? ` · ${t('{v}/mês para chegar lá', { v: fm0(left / monthsLeft) })}` : left && monthsLeft !== null && monthsLeft <= 0 ? ` · ${t('prazo vencido')}` : ''}</p>
      ${g.catId ? `<p class="muted small">${t('Soma sozinha os lançamentos de {c}', { c: `${esc(cat(g.catId).icon)} ${esc(cname(cat(g.catId)))}` })}${cat(g.catId).destId ? ` → ${esc(destName(cat(g.catId).destId))}` : ''}</p>` : ''}
      ${g.notes ? `<p class="small">${esc(g.notes)}</p>` : ''}
      <button class="btn sm" data-act="goalAdd" data-id="${g.id}">${t('Atualizar saldo')}</button>
    </section>`;
  }).join('')}</div>`
  : `<div class="empty big">${t('Crie metas como a entrada da casa, reserva de emergência ou as férias no Brasil.')}<div><button class="btn primary" data-act="editGoal">+ ${t('Nova meta')}</button></div></div>`}`;
}

// ---------------------------------------------------------------------
// Mais (mobile)
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// Impostos (EUA): holerites, documentos para o preparador, contas no exterior e estimativa federal + CT
// ---------------------------------------------------------------------
const TAX_TAGS = {
  estFed: 'Pagamento estimado — IRS (1040-ES)',
  estCt: 'Pagamento estimado — Connecticut',
  mortgage: 'Juros da hipoteca',
  propertyTax: 'Property tax',
  charity: 'Doação dedutível',
  medical: 'Despesa médica',
  childcare: 'Childcare / dependent care',
  college529: 'Aporte 529 (CHET)',
};
const DED_LINES = ['mortgage', 'propertyTax', 'charity', 'medical', 'childcare', 'college529'];
// [chave, documento, de quem, quando costuma chegar]
const TAX_DOCS = [
  ['w2', 'W-2 do empregador nos EUA', '', 'jan'],
  ['equity', 'Extratos de RSU / plano de ações (vesting, vendas, retenção)', '', 'jan'],
  ['relocation', 'Demonstrativo do empregador: auxílios de mudança e moradia, gross-up', '', 'jan'],
  ['holerites-br', 'Holerites do trabalho no Brasil (12 meses + 13º)', '', 'mensal'],
  ['informe-br', 'Informe de rendimentos do empregador no Brasil', '', 'fev'],
  ['1099-corretora', '1099 consolidado das corretoras (INT, DIV, B)', '', 'fev'],
  ['1099-banco', '1099-INT dos bancos nos EUA', '', 'jan'],
  ['informes-bancos', 'Informes de rendimentos dos bancos e corretoras no Brasil', '', 'fev'],
  ['previdencia', 'Extrato da previdência privada no Brasil', '', 'fev'],
  ['prev-exterior', 'Extratos de previdência em outros países: saldo máximo e em 31/12', '', 'jan'],
  ['fgts', 'Extrato do FGTS', '', 'jan'],
  ['fbar', 'Saldos máximos das contas no exterior (FBAR / Form 8938)', '', 'app'],
  ['closing', 'Closing Disclosure da compra da casa', '', 'compra'],
  ['1098', '1098 — juros da hipoteca', '', 'jan'],
  ['property-tax', 'Contas de property tax pagas', '', 'jan/jul'],
  ['1095c', '1095-C — cobertura de saúde', '', 'mar'],
  ['childcare', 'Recibos de childcare / dependent care FSA (com o EIN de quem cuida)', '', 'ano todo'],
  ['charity', 'Recibos das doações', '', 'ano todo'],
  ['estimados', 'Comprovantes dos pagamentos estimados (IRS e Connecticut)', '', 'trimestral'],
  ['prior-return', 'Declaração do ano anterior (federal e CT)', '', 'abr'],
];

const taxYearOf = () => S.taxYear || Math.max(2027, Number(todayISO().slice(0, 4)));
const taxProf = (y) => store.get('taxYears', String(y)) || { id: String(y) };
const stubsOf = (y) => store.list('paystubs').filter((p) => p.date?.startsWith(String(y))).sort((a, b) => (a.date < b.date ? -1 : 1));
const STUB_FIELDS = {
  US: [['gross', 'Bruto (gross pay)'], ['k401', '401(k)'], ['pretax', 'Benefícios antes do imposto (saúde, FSA, commuter)'], ['fedWh', 'IR federal retido'],
    ['ssWh', 'Social Security'], ['medWh', 'Medicare'], ['ctWh', 'IR de Connecticut retido'], ['otherDed', 'Outros descontos'], ['net', 'Líquido (net pay)']],
  BR: [['gross', 'Total de vencimentos (bruto)'], ['inss', 'INSS'], ['irrf', 'IRRF'], ['otherDed', 'Outros descontos'], ['net', 'Líquido']],
};
const stubCur = (p) => (p.country === 'US' ? 'USD' : 'BRL');
const stubFx = (p) => (stubCur(p) === base() ? 1 : Number(p.fx) || rateFor(stubCur(p)));

/** Renda dos holerites por pessoa e país: realizado e projeção do ano (regulares anualizados + extras + previstos). */
function stubIncome(y) {
  const prof = taxProf(y);
  const groups = {};
  for (const p of stubsOf(y)) {
    const key = `${p.personId || ''}|${p.country}`;
    const g = groups[key] ||= { key, personId: p.personId, country: p.country, currency: stubCur(p), real: {}, regular: {}, months: new Set(), extras: 0, n: 0, fxSum: 0, realUsd: { gross: 0, irrf: 0 } };
    for (const [k] of STUB_FIELDS[p.country]) {
      const v = Number(p[k]) || 0;
      g.real[k] = (g.real[k] || 0) + v;
      if (p.kind !== 'extra') g.regular[k] = (g.regular[k] || 0) + v;
    }
    if (p.kind === 'extra') g.extras++; else g.months.add(p.date.slice(0, 7));
    const fx = stubFx(p);
    g.realUsd.gross += (Number(p.gross) || 0) / fx;
    g.realUsd.irrf += (Number(p.irrf) || 0) / fx;
    g.fxSum += fx; g.n++;
  }
  // Quem ainda não tem holerite mas tem extras previstos (ex.: bônus) também entra
  for (const key of Object.keys(prof.extras || {})) {
    if (groups[key]) continue;
    const [personId, country] = key.split('|');
    groups[key] = { key, personId, country, currency: country === 'US' ? 'USD' : 'BRL', real: {}, regular: {}, months: new Set(), extras: 0, n: 0, fxSum: 0, realUsd: { gross: 0, irrf: 0 } };
  }
  return Object.values(groups).map((g) => {
    const m = g.months.size;
    const fx = g.n ? g.fxSum / g.n : (g.currency === base() ? 1 : rateFor(g.currency));
    const proj = {};
    for (const [k] of STUB_FIELDS[g.country]) {
      const reg = g.regular[k] || 0;
      proj[k] = (g.real[k] || 0) - reg + (m ? (reg / m) * 12 : 0);
    }
    const ex = (prof.extras || {})[g.key] || {};
    const has = (k) => ex[k] != null && ex[k] !== '';
    let extraGross = 0, extraAuto = false;
    if (g.country === 'BR') {
      // 13º e 1/3 de férias: se ainda não há holerite extra no ano, estima 4/3 de um mês
      extraAuto = !has('gross') && m > 0 && m < 12 && !g.extras;
      extraGross = has('gross') ? Number(ex.gross) : extraAuto ? ((g.regular.gross || 0) / m) * (4 / 3) : 0;
      const irrfRate = g.regular.gross ? (g.regular.irrf || 0) / g.regular.gross : 0;
      proj.gross += extraGross;
      proj.irrf += has('irrf') ? Number(ex.irrf) : extraGross * irrfRate;
    } else {
      extraGross = has('gross') ? Number(ex.gross) : 0;
      proj.gross += extraGross;
      proj.fedWh += Number(ex.fedWh) || 0;
      proj.ctWh += Number(ex.ctWh) || 0;
      proj.k401 += Number(ex.k401) || 0;
      proj.medWh += extraGross * 0.0145;
    }
    const conv = g.currency === base() ? 1 : fx;
    return { ...g, monthsCount: m, avgFx: fx, proj, extraGross, extraAuto,
      projUsd: { gross: proj.gross / conv, irrf: (proj.irrf || 0) / conv } };
  });
}

/** Totais dos lançamentos marcados com uma linha fiscal no ano (em US$). */
function taxTagTotals(y) {
  const out = {};
  for (const tx of store.list('transactions')) {
    if (!tx.taxTag || !tx.date?.startsWith(String(y))) continue;
    const o = out[tx.taxTag] ||= { total: 0, count: 0, list: [] };
    o.total += baseAmount(tx); o.count++; o.list.push(tx);
  }
  return out;
}
const dedValue = (prof, tags, k) => (prof.ded?.[k] != null && prof.ded[k] !== '' ? Number(prof.ded[k]) : tags[k]?.total || 0);

function taxInput(y) {
  const prof = taxProf(y);
  const inc = stubIncome(y);
  const us = inc.filter((g) => g.country === 'US');
  const br = inc.filter((g) => g.country === 'BR');
  const sum = (arr, f) => arr.reduce((a, g) => a + (Number(f(g)) || 0), 0);
  const tags = taxTagTotals(y);
  const inv = prof.inv || {};
  const n = (k) => Number(inv[k]) || 0;
  return {
    wagesUS: sum(us, (g) => g.proj.gross - (g.proj.k401 || 0) - (g.proj.pretax || 0)),
    medicareWages: sum(us, (g) => g.proj.gross - (g.proj.pretax || 0)),
    fedWithheld: sum(us, (g) => g.proj.fedWh), ctWithheld: sum(us, (g) => g.proj.ctWh), medicareWithheld: sum(us, (g) => g.proj.medWh),
    wagesForeign: sum(br, (g) => g.projUsd.gross), foreignWageTax: sum(br, (g) => g.projUsd.irrf), foreignWagesSource: prof.brWagesSource || 'us',
    interestUS: n('interestUS'), interestForeign: n('interestForeign'), foreignPassiveTax: n('foreignPassiveTax'),
    ordDividends: n('ordDividends'), qualDividends: n('qualDividends'), ltcg: n('ltcg'), stcg: n('stcg'), otherIncome: n('otherIncome'),
    propertyTax: dedValue(prof, tags, 'propertyTax'), mortgageInterest: dedValue(prof, tags, 'mortgage'),
    charity: dedValue(prof, tags, 'charity'), medical: dedValue(prof, tags, 'medical'),
    children: prof.children ?? 2,
    fedEstimatedPaid: tags.estFed?.total || 0, ctEstimatedPaid: tags.estCt?.total || 0,
    priorYearFedTax: Number(prof.priorFed) || 0, priorYearCtTax: Number(prof.priorCt) || 0, priorYearAgi: Number(prof.priorAgi) || 0,
  };
}

/** Pagamentos estimados por trimestre: os feitos até o vencimento (e depois do vencimento anterior). */
function paidByQuarter(y, tag) {
  const T = taxParams(y);
  const out = {};
  if (!T) return out;
  for (const tx of store.list('transactions')) {
    if (tx.taxTag !== tag || !tx.date) continue;
    const d = T.due.find((q, i) => tx.date <= q.date && (i === 0 ? tx.date >= `${y}-01-01` : tx.date > T.due[i - 1].date));
    if (d) out[d.q] = (out[d.q] || 0) + baseAmount(tx);
  }
  return out;
}

// ---- Contas e investimentos no exterior (FBAR / Form 8938) ----
// FBAR e Form 8938 tratam de contas e ativos financeiros: carro, móveis e imóveis ficam de fora por padrão.
function isForeign(prof, id, cur, cls) {
  const o = prof.foreign?.[id];
  if (o != null) return !!o;
  return cur !== 'USD' && !['other', 'realestate'].includes(cls);
}
function accountMaxInYear(acc, y) {
  const from = `${y}-01-01`, to = `${y}-12-31`;
  if (!acc.openingDate || acc.openingDate > to) return null;
  const dates = new Set([acc.openingDate > from ? acc.openingDate : from]);
  for (const tx of store.list('transactions')) {
    if (tx.date >= from && tx.date <= to && (tx.accountId === acc.id || tx.toAccountId === acc.id)) dates.add(tx.date);
  }
  let max = -Infinity;
  for (const d of dates) { const b = accountBalance(acc, d); if (b && b.balance > max) max = b.balance; }
  const end = accountBalance(acc, to < todayISO() ? to : todayISO());
  return { max: Number.isFinite(max) ? max : 0, end: end ? end.balance : 0 };
}
function foreignAssets(y) {
  const prof = taxProf(y);
  const to = `${y}-12-31`;
  const rows = [];
  for (const a of store.list('accounts')) {
    const cur = a.currency || base();
    const m = acctKind(a) === 'card' ? null : accountMaxInYear(a, y);
    rows.push({ id: a.id, kind: 'account', name: a.name, cur, foreign: isForeign(prof, a.id, cur), max: m ? Math.max(0, m.max) : null, end: m ? Math.max(0, m.end) : null, card: acctKind(a) === 'card' });
  }
  for (const inv of store.list('investments')) {
    const cur = inv.currency || base();
    const es = invTimeline(inv);
    const before = es.filter((e) => e.date < `${y}-01-01`).pop();
    const inYear = es.filter((e) => e.date >= `${y}-01-01` && e.date <= to);
    const vals = [...(before ? [Number(before.value) || 0] : []), ...inYear.map((e) => Number(e.value) || 0)];
    if (!vals.length || !vals.some((v) => v > 0)) continue;
    const end = invLatest(inv, to);
    rows.push({ id: inv.id, kind: 'investment', name: inv.name, cur, foreign: isForeign(prof, inv.id, cur, inv.class), max: Math.max(...vals), end: end ? Number(end.value) || 0 : 0 });
  }
  return rows.filter((r) => !r.card).map((r) => ({ ...r, maxUsd: r.max == null ? null : toBase(r.max, r.cur), endUsd: r.end == null ? null : toBase(r.end, r.cur) }))
    .sort((a, b) => (b.foreign - a.foreign) || ((b.maxUsd || 0) - (a.maxUsd || 0)));
}

function viewTaxes() {
  const y = taxYearOf();
  const T = taxParams(y);
  const tab = S.taxTab || 'resumo';
  const tabs = [['resumo', 'Resumo'], ['holerites', 'Holerites'], ['documentos', 'Documentos'], ['exterior', 'Contas no exterior'], ['deducoes', 'Deduções e pagamentos']];
  const yearNav = `<div class="month-nav">
    <button class="icon-btn" data-act="taxYear" data-d="-1" aria-label="${t('Ano anterior')}">‹</button>
    <span class="month-label">${y}</span>
    <button class="icon-btn" data-act="taxYear" data-d="1" aria-label="${t('Próximo ano')}">›</button></div>`;
  return `${pageHeader(t('Impostos'), { month: false, actions: yearNav })}
  <p class="muted small tax-note">${t('Estimativa para acompanhar o ano e organizar o que o preparador vai pedir — não substitui a declaração.')}</p>
  <div class="seg tax-tabs">${tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="taxTab" data-v="${k}">${t(l)}</button>`).join('')}</div>
  ${!T && tab === 'resumo' ? `<section class="card"><p>${t('Ainda não há tabelas de imposto para {y} no app. Os holerites e documentos funcionam normalmente.', { y })}</p></section>` : ''}
  ${tab === 'holerites' ? taxStubsTab(y) : tab === 'documentos' ? taxDocsTab(y) : tab === 'exterior' ? taxForeignTab(y) : tab === 'deducoes' ? taxDeductionsTab(y) : T ? taxSummaryTab(y) : ''}`;
}

function taxSummaryTab(y) {
  const prof = taxProf(y);
  const input = taxInput(y);
  const e = estimate(y, input);
  const inc = stubIncome(y);
  const today = todayISO();
  const qFed = quarterlyPlan(y, { required: e.fed.required ?? e.fed.total * 0.9, withheldProjected: e.fed.withheld, paidByQuarter: paidByQuarter(y, 'estFed'), today });
  const qCt = quarterlyPlan(y, { required: e.ct.required ?? e.ct.tax * 0.9, withheldProjected: e.ct.withheld, paidByQuarter: paidByQuarter(y, 'estCt'), today });
  const row = (label, v, cls = '', note = '') => `<tr class="${cls}"><td>${label}${note ? `<br><small class="muted">${note}</small>` : ''}</td><td class="num">${v}</td></tr>`;
  const money0 = (v) => fm0(v);
  const bal = (v) => `<b class="${v > 0 ? 'neg' : 'pos'}">${v > 0 ? t('a pagar {v}', { v: money0(v) }) : t('a receber {v}', { v: money0(-v) })}</b>`;
  const person = (g) => `${esc(personName(g.personId) || '—')} ${flag(g.currency)}`;
  const noData = !inc.length;
  return `
  ${noData ? `<section class="card tax-empty"><p>${t('Para estimar, lance os holerites do ano (aba Holerites): paystubs dos EUA e holerites do Brasil. Dá para tirar uma foto ou print e o app lê os valores.')}</p>
    <button class="btn primary" data-act="newPaystub">+ ${t('Lançar holerite')}</button></section>` : ''}
  <div class="grid2">
    <section class="card">
      <div class="card-head"><h2>${t('Federal (IRS)')}</h2><span class="muted small">${t('alíquota marginal {p}', { p: pct(e.fed.marginal) })}</span></div>
      <table class="tax-table">
        ${row(t('Salários nos EUA (W-2)'), money0(input.wagesUS), '', t('bruto − 401(k) − benefícios antes do imposto'))}
        ${row(t('Salário pago no Brasil'), money0(input.wagesForeign), '', input.wagesForeign ? t('convertido pela PTAX de cada holerite') : '')}
        ${row(t('Juros, dividendos e ganhos'), money0(e.income.interest + e.income.dividends + e.income.capital + e.income.other))}
        ${row(`<b>${t('Renda bruta ajustada (AGI)')}</b>`, `<b>${money0(e.income.agi)}</b>`, 'sub')}
        ${row(e.deduction.useItemized ? t('Deduções itemizadas') : t('Dedução padrão'), `− ${money0(e.deduction.amount)}`, '',
          e.deduction.useItemized ? t('SALT {s} (teto {c}) · hipoteca {m} · doações {d}', { s: money0(e.deduction.itemized.salt), c: money0(e.deduction.itemized.saltCap), m: money0(e.deduction.itemized.mortgage), d: money0(e.deduction.itemized.charity) })
            : t('itemizadas somariam {v}', { v: money0(e.deduction.itemized.total) }))}
        ${row(`<b>${t('Renda tributável')}</b>`, `<b>${money0(e.taxable)}</b>`, 'sub')}
        ${row(t('Imposto de renda'), money0(e.fed.incomeTax))}
        ${e.fed.ctc ? row(t('Crédito por filhos'), `− ${money0(e.fed.ctc)}`) : ''}
        ${e.fed.ftc || input.foreignWageTax ? row(t('Crédito do imposto pago no Brasil'), `− ${money0(e.fed.ftc)}`, '',
          e.fed.ftcUnused > 0 ? t('{v} pagos no Brasil não abatem aqui', { v: money0(e.fed.ftcUnused) }) : '') : ''}
        ${e.fed.niit ? row(t('NIIT (3,8% sobre rendimentos)'), money0(e.fed.niit)) : ''}
        ${e.fed.addlMedicare ? row(t('Medicare adicional (0,9%)'), money0(e.fed.addlMedicare)) : ''}
        ${row(`<b>${t('Imposto federal estimado')}</b>`, `<b>${money0(e.fed.total)}</b>`, 'total', t('{p} da AGI', { p: pct(e.fed.effective, 1) }))}
        ${row(t('Retido nos contracheques'), `− ${money0(e.fed.withheld)}`)}
        ${row(t('Pagamentos estimados feitos'), `− ${money0(e.fed.estimated)}`)}
        ${row(t('Saldo no fim do ano'), bal(e.fed.balance), 'total')}
      </table>
    </section>
    <section class="card">
      <div class="card-head"><h2>${t('Connecticut')}</h2></div>
      <table class="tax-table">
        ${row(t('CT AGI'), money0(e.income.agi), '', t('mesma base da federal'))}
        ${row(t('Imposto pela tabela'), money0(e.ct.initial))}
        ${e.ct.addBack ? row(t('Devolução da faixa de 2%'), money0(e.ct.addBack)) : ''}
        ${e.ct.recapture ? row(t('Recaptura'), money0(e.ct.recapture)) : ''}
        ${row(`<b>${t('Imposto de CT estimado')}</b>`, `<b>${money0(e.ct.tax)}</b>`, 'total', e.income.agi ? t('{p} da AGI', { p: pct(e.ct.tax / e.income.agi, 1) }) : '')}
        ${row(t('Retido nos contracheques'), `− ${money0(e.ct.withheld)}`)}
        ${row(t('Pagamentos estimados feitos'), `− ${money0(e.ct.estimated)}`)}
        ${row(t('Saldo no fim do ano'), bal(e.ct.balance), 'total')}
      </table>
      <p class="muted small">${t('Connecticut não dá crédito por imposto pago no Brasil.')}</p>
    </section>
  </div>
  ${inc.length ? `<section class="card">
    <div class="card-head"><h2>${t('Renda dos holerites')}</h2><button class="link" data-act="taxTab" data-v="holerites">${t('Holerites')}</button></div>
    <div class="table-scroll"><table class="tax-table wide">
      <thead><tr><th>${t('Pessoa')}</th><th class="num">${t('Meses')}</th><th class="num">${t('Bruto até agora')}</th><th class="num">${t('Bruto no ano (projeção)')}</th><th class="num">${t('Imposto retido no ano')}</th></tr></thead>
      ${inc.map((g) => `<tr><td>${person(g)}${g.extraAuto ? `<br><small class="muted">${t('inclui 13º e 1/3 de férias estimados')}</small>` : g.extraGross ? `<br><small class="muted">${t('inclui extras previstos de {v}', { v: fmc0(g.extraGross, g.currency) })}</small>` : ''}</td>
        <td class="num">${g.monthsCount}</td><td class="num">${fmc0(g.real.gross || 0, g.currency)}</td><td class="num">${fmc0(g.proj.gross || 0, g.currency)}</td>
        <td class="num">${g.country === 'BR' ? `IRRF ${fmc0(g.proj.irrf || 0, 'BRL')}` : `${fm0((g.proj.fedWh || 0))} + CT ${fm0(g.proj.ctWh || 0)}`}</td></tr>`).join('')}
    </table></div>
    <p class="muted small">${t('Projeção: média dos meses lançados × 12, mais os extras (bônus, RSU, 13º) já pagos e os previstos nas premissas.')}</p>
  </section>` : ''}
  <section class="card">
    <div class="card-head"><h2>${t('Pagamentos trimestrais estimados')}</h2></div>
    <p class="muted small">${t('Para não ter multa, o retido + estimado precisa chegar a {f} no federal e {c} em CT ({how}). Marque os pagamentos nos lançamentos com "Imposto (EUA)".', {
      f: fm0(e.fed.required ?? e.fed.total * 0.9), c: fm0(e.ct.required ?? e.ct.tax * 0.9),
      how: prof.priorFed ? t('o menor entre 90% deste ano e 110% do ano passado') : t('90% deste ano — informe o imposto do ano passado nas premissas para usar o porto seguro'),
    })}</p>
    <div class="table-scroll"><table class="tax-table wide">
      <thead><tr><th>${t('Vencimento')}</th><th class="num">${t('Federal sugerido')}</th><th class="num">${t('Pago')}</th><th class="num">${t('CT sugerido')}</th><th class="num">${t('Pago')}</th></tr></thead>
      ${qFed.map((q, i) => `<tr class="${q.late || qCt[i].late ? 'late' : ''}"><td>${shortDate(q.date)}${q.date < today ? '' : ''}</td>
        <td class="num">${fm0(q.suggested)}</td><td class="num">${q.paid ? fm0(q.paid) : '—'}</td>
        <td class="num">${fm0(qCt[i].suggested)}</td><td class="num">${qCt[i].paid ? fm0(qCt[i].paid) : '—'}</td></tr>`).join('')}
    </table></div>
  </section>
  ${taxAssumptions(y, prof, inc)}
  <section class="card tax-actions">
    <button class="btn" data-act="taxExport">⬇︎ ${t('Exportar para o preparador (CSV)')}</button>
    <button class="btn ghost" data-act="taxPrint">🖨 ${t('Imprimir / salvar em PDF')}</button>
  </section>`;
}

function taxAssumptions(y, prof, inc) {
  const inv = prof.inv || {};
  const num = (name, v, ph = '0') => `<input name="${name}" inputmode="decimal" placeholder="${ph}" value="${v ?? ''}" autocomplete="off">`;
  const people = store.data.meta.people || [];
  // Uma linha por pessoa/país com holerite; quem ainda não tem nenhum aparece como EUA (ex.: bônus antes do 1º paystub)
  const withStubs = new Set(inc.map((g) => g.personId));
  const extraKeys = [...new Set([...inc.map((g) => g.key), ...people.filter((p) => !withStubs.has(p.id)).map((p) => `${p.id}|US`)])];
  const ex = prof.extras || {};
  return `<section class="card">
    <div class="card-head"><h2>${t('Premissas')}</h2></div>
    <form class="form tax-prof" data-form="taxProfile">
      <div class="row2">
        <label>${t('Filhos com menos de 17 anos')}${num('children', prof.children ?? 2)}</label>
        <label>${t('Salário pago no Brasil: onde o trabalho é feito')}
          <select name="brWagesSource">
            <option value="us" ${(prof.brWagesSource || 'us') === 'us' ? 'selected' : ''}>${t('Nos EUA (remoto daqui) — renda de fonte americana')}</option>
            <option value="foreign" ${prof.brWagesSource === 'foreign' ? 'selected' : ''}>${t('No Brasil — renda de fonte estrangeira')}</option>
          </select></label>
      </div>
      <p class="muted small">${t('Para os EUA, salário é renda de onde o trabalho é feito. Trabalhando daqui, o IRRF retido no Brasil normalmente não vira crédito (não há tratado Brasil–EUA) — é o principal ponto para confirmar com o preparador.')}</p>
      <h3>${t('Rendimentos de investimento previstos no ano (US$)')}</h3>
      <div class="row3">
        <label>${t('Juros nos EUA')}${num('interestUS', inv.interestUS)}</label>
        <label>${t('Juros e rendimentos no exterior')}${num('interestForeign', inv.interestForeign)}</label>
        <label>${t('Imposto pago lá fora sobre eles')}${num('foreignPassiveTax', inv.foreignPassiveTax)}</label>
        <label>${t('Dividendos (total)')}${num('ordDividends', inv.ordDividends)}</label>
        <label>${t('…dos quais qualificados')}${num('qualDividends', inv.qualDividends)}</label>
        <label>${t('Ganho de capital > 1 ano')}${num('ltcg', inv.ltcg)}</label>
        <label>${t('Ganho de capital ≤ 1 ano')}${num('stcg', inv.stcg)}</label>
        <label>${t('Outras rendas')}${num('otherIncome', inv.otherIncome)}</label>
      </div>
      <h3>${t('Extras ainda por receber no ano')}</h3>
      <p class="muted small">${t('Bônus, RSU que vão vestir, 13º. O que já veio em holerite marcado como "extra" não entra aqui.')}</p>
      ${extraKeys.map((k) => {
        const [pid, country] = k.split('|');
        const e = ex[k] || {};
        return `<div class="row3 extra-row" data-key="${esc(k)}"><b class="extra-who">${esc(personName(pid) || '—')} · ${country === 'BR' ? t('Brasil (R$)') : t('EUA (US$)')}</b>
          <label>${t('Bruto')}${num(`ex_${k}_gross`, e.gross, country === 'BR' ? t('auto: 13º + 1/3') : '0')}</label>
          ${country === 'BR' ? `<label>${t('IRRF')}${num(`ex_${k}_irrf`, e.irrf, t('auto'))}</label>`
            : `<label>${t('IR federal retido')}${num(`ex_${k}_fedWh`, e.fedWh)}</label><label>${t('CT retido')}${num(`ex_${k}_ctWh`, e.ctWh)}</label>`}
        </div>`;
      }).join('')}
      <h3>${t('Ano anterior (para o porto seguro)')}</h3>
      <div class="row3">
        <label>${t('Imposto federal total')}${num('priorFed', prof.priorFed)}</label>
        <label>${t('Imposto de CT total')}${num('priorCt', prof.priorCt)}</label>
        <label>${t('AGI')}${num('priorAgi', prof.priorAgi)}</label>
      </div>
      <div class="form-actions"><button class="btn primary">${t('Salvar premissas')}</button></div>
    </form>
  </section>`;
}

function taxStubsTab(y) {
  const stubs = stubsOf(y);
  const byPerson = {};
  for (const p of stubs) (byPerson[`${p.personId}|${p.country}`] ||= []).push(p);
  return `<section class="card">
    <div class="card-head"><h2>${t('Holerites de {y}', { y })}</h2><button class="btn primary sm" data-act="newPaystub">+ ${t('Lançar holerite')}</button></div>
    <p class="muted small">${t('Tire uma foto ou print do holerite (ou do paystub) e o app lê bruto, impostos e líquido; confira antes de salvar. O arquivo fica guardado junto, para o preparador.')}</p>
    ${!stubs.length ? `<p class="muted">${t('Nenhum holerite lançado em {y}.', { y })}</p>` : Object.entries(byPerson).map(([k, list]) => {
      const c = list[0].country;
      const cur = stubCur(list[0]);
      const cols = STUB_FIELDS[c].filter(([f]) => f !== 'otherDed');
      const tot = (f) => list.reduce((a, p) => a + (Number(p[f]) || 0), 0);
      return `<h3 class="stub-h">${esc(personName(list[0].personId) || '—')} ${flag(cur)} <small class="muted">${c === 'BR' ? t('Brasil') : t('EUA')}</small></h3>
      <div class="table-scroll"><table class="tax-table wide stubs">
        <thead><tr><th>${t('Data')}</th>${cols.map(([, l]) => `<th class="num">${t(l)}</th>`).join('')}<th></th></tr></thead>
        ${list.map((p) => `<tr data-act="editPaystub" data-id="${p.id}" class="click"><td>${shortDate(p.date)}${p.kind === 'extra' ? ` <span class="tag">${t('extra')}</span>` : ''}</td>
          ${cols.map(([f]) => `<td class="num">${p[f] ? fmc(p[f], cur) : '—'}</td>`).join('')}<td>${p.file?.path ? '📎' : ''}</td></tr>`).join('')}
        <tfoot><tr><th>${t('Total')}</th>${cols.map(([f]) => `<th class="num">${fmc(tot(f), cur)}</th>`).join('')}<th></th></tr></tfoot>
      </table></div>`;
    }).join('')}
  </section>`;
}

function paystubForm(ps) {
  const isNew = !ps.id;
  const people = store.data.meta.people || [];
  const field = (c, [k, label]) => `<label>${t(label)}<input name="${c}_${k}" inputmode="decimal" placeholder="0.00" value="${ps.country === c && ps[k] != null ? ps[k] : ''}" autocomplete="off"></label>`;
  return `<form class="form" data-form="paystub" data-id="${ps.id || ''}">
    <h2>${isNew ? t('Novo holerite') : t('Holerite')}</h2>
    <div class="row2">
      <label>${t('Pessoa')}<select name="personId">${people.map((p) => `<option value="${p.id}" ${ps.personId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label>${t('Data do pagamento')}<input type="date" name="date" value="${esc(ps.date || todayISO())}" required></label>
    </div>
    <div class="row2">
      <label>${t('País')}<select name="country">
        <option value="BR" ${ps.country === 'BR' ? 'selected' : ''}>${t('Brasil (R$)')}</option>
        <option value="US" ${ps.country === 'US' ? 'selected' : ''}>${t('EUA (US$)')}</option></select></label>
      <label>${t('Tipo')}<select name="kind">
        <option value="regular" ${ps.kind !== 'extra' ? 'selected' : ''}>${t('Salário do mês')}</option>
        <option value="extra" ${ps.kind === 'extra' ? 'selected' : ''}>${t('Extra (bônus, RSU, 13º, férias, auxílio)')}</option></select></label>
    </div>
    <div class="ps-read">
      ${ps.file?.path ? `<button type="button" class="btn ghost sm" data-act="viewTaxFile" data-path="${esc(ps.file.path)}">📎 ${t('Ver arquivo')}</button>` : ''}
      <label class="btn ghost sm">📷 ${ps.file?.path ? t('Trocar arquivo') : t('Foto, print ou PDF')}<input type="file" accept="image/*,application/pdf" data-change="paystubFile" hidden></label>
      <span class="ps-status muted small"></span>
    </div>
    <div class="ps-fields row2" data-c="BR" ${ps.country === 'BR' ? '' : 'hidden'}>${STUB_FIELDS.BR.map((f) => field('BR', f)).join('')}</div>
    <div class="ps-fields row2" data-c="US" ${ps.country === 'US' ? '' : 'hidden'}>${STUB_FIELDS.US.map((f) => field('US', f)).join('')}</div>
    <p class="ps-check muted small"></p>
    <label>${t('Observações')}<input name="notes" value="${esc(ps.notes || '')}" placeholder="${t('opcional')}"></label>
    <div class="modal-actions">
      ${!isNew ? `<button type="button" class="btn ghost danger" data-act="deletePaystub">${t('Excluir')}</button>` : ''}
      <button type="button" class="btn ghost" data-act="closeModal">${t('Cancelar')}</button>
      <button class="btn primary">${t('Salvar')}</button>
    </div>
  </form>`;
}

function openPaystub(ps) {
  const people = store.data.meta.people || [];
  const last = stubsOf(taxYearOf()).pop();
  const base0 = ps || { date: todayISO(), country: last?.country || 'BR', personId: last?.personId || store.device.me || people[0]?.id, kind: 'regular' };
  openModal(paystubForm(base0), { onMount: (m) => { const f = m.querySelector('form'); f._ps = base0; checkPaystub(f); } });
}

/** Confere bruto − descontos = líquido e mostra a diferença. */
function checkPaystub(f) {
  const c = f.country.value;
  const v = (k) => parseAmount(f[`${c}_${k}`]?.value) || 0;
  const ded = c === 'BR' ? v('inss') + v('irrf') + v('otherDed') : v('k401') + v('pretax') + v('fedWh') + v('ssWh') + v('medWh') + v('ctWh') + v('otherDed');
  const box = f.querySelector('.ps-check');
  if (!v('gross') || !v('net')) { box.textContent = ''; return; }
  const diff = round2(v('gross') - ded - v('net'));
  const cur = c === 'BR' ? 'BRL' : 'USD';
  box.innerHTML = Math.abs(diff) < 0.02 ? `✓ ${t('Bruto − descontos = líquido')}`
    : t('Bruto − descontos dá {a}; o líquido informado é {b} (diferença {d} — outros descontos ou benefícios?)', { a: fmc(v('gross') - ded, cur), b: fmc(v('net'), cur), d: fmc(diff, cur) });
}

function taxDocsTab(y) {
  const docs = taxDocsOf(y);
  const done = docs.filter((d) => d.status !== 'pending').length;
  return `<section class="card">
    <div class="card-head"><h2>${t('Documentos para a declaração de {y}', { y })}</h2><span class="muted small">${t('{a} de {b} prontos', { a: done, b: docs.length })}</span></div>
    <p class="muted small">${t('Anexe cada documento quando chegar (foto, print ou PDF). Fica guardado no repositório privado de vocês, com a data e quem anexou.')}</p>
    <ul class="doc-list">${docs.map((d) => `<li class="doc ${d.status}">
      <div class="doc-main"><b>${esc(d.custom ? d.title : t(d.title))}</b>
        <small class="muted">${[d.when ? t('chega: {w}', { w: t(d.when) }) : '', d.auto].filter(Boolean).join(' · ')}</small>
        ${d.files?.length ? `<div class="doc-files">${d.files.map((fl, i) => `<span class="doc-file"><button class="link small" data-act="viewTaxFile" data-path="${esc(fl.path)}">📎 ${esc(fl.name || t('arquivo'))}</button><button class="link small muted" data-act="removeTaxDocFile" data-id="${d.id}" data-i="${i}" aria-label="${t('Remover')}">✕</button></span>`).join('')}</div>` : ''}
      </div>
      <div class="doc-tools">
        <select data-change="taxDocStatus" data-id="${d.id}" data-key="${esc(d.key)}" aria-label="${t('Situação')}">
          <option value="pending" ${d.status === 'pending' ? 'selected' : ''}>${t('Pendente')}</option>
          <option value="received" ${d.status === 'received' ? 'selected' : ''}>${t('Recebido')}</option>
          <option value="sent" ${d.status === 'sent' ? 'selected' : ''}>${t('Enviado ao preparador')}</option>
          <option value="na" ${d.status === 'na' ? 'selected' : ''}>${t('Não se aplica')}</option>
        </select>
        <label class="btn ghost sm">📎<input type="file" accept="image/*,application/pdf" multiple data-change="taxDocFile" data-id="${d.id}" data-key="${esc(d.key)}" hidden></label>
      </div></li>`).join('')}
    </ul>
    <form class="form inline-add" data-form="taxDocAdd"><input name="title" placeholder="${t('Outro documento (ex.: recibo da escola)')}" required><button class="btn sm">${t('Adicionar')}</button></form>
  </section>`;
}

function taxDocsOf(y) {
  const stored = store.list('taxDocs').filter((d) => String(d.year) === String(y));
  const nStubs = stubsOf(y).filter((p) => p.country === 'BR').length;
  const nEst = store.list('transactions').filter((tx) => (tx.taxTag === 'estFed' || tx.taxTag === 'estCt') && tx.date?.startsWith(String(y))).length;
  const auto = { 'holerites-br': nStubs ? t('{n} lançados no app', { n: nStubs }) : '', estimados: nEst ? t('{n} pagamentos marcados', { n: nEst }) : '', fbar: t('a aba "Contas no exterior" calcula') };
  const fromTpl = TAX_DOCS.map(([key, title, who, when]) => {
    const s = stored.find((d) => d.key === key) || {};
    return { id: s.id || `${y}-${key}`, year: y, key, title, who, when, status: s.status || 'pending', files: s.files || [], auto: auto[key] || '' };
  });
  const custom = stored.filter((d) => !TAX_DOCS.some(([k]) => k === d.key)).map((d) => ({ ...d, custom: true, status: d.status || 'pending', files: d.files || [] }));
  return [...fromTpl, ...custom];
}

function taxForeignTab(y) {
  const T = taxParams(y);
  const rows = foreignAssets(y);
  const fr = rows.filter((r) => r.foreign);
  const sumMax = fr.reduce((a, r) => a + (r.maxUsd || 0), 0);
  const sumEnd = fr.reduce((a, r) => a + (r.endUsd || 0), 0);
  const fbar = T ? sumMax > T.fbar.aggregate : sumMax > 10000;
  const f8938 = T ? sumEnd > T.f8938.endOfYear || sumMax > T.f8938.anyTime : false;
  return `<section class="card">
    <div class="card-head"><h2>${t('Contas e investimentos no exterior em {y}', { y })}</h2></div>
    <div class="tax-flags">
      <span class="tflag ${fbar ? 'on' : ''}">${fbar ? '⚠️' : '✓'} FBAR (FinCEN 114): ${fbar ? t('obrigatório — soma dos saldos máximos acima de US$ 10 mil') : t('não exigido')}</span>
      <span class="tflag ${f8938 ? 'on' : ''}">${f8938 ? '⚠️' : '✓'} Form 8938: ${f8938 ? t('obrigatório — acima de US$ 100 mil em 31/12 ou US$ 150 mil no ano') : t('não exigido')}</span>
    </div>
    <div class="table-scroll"><table class="tax-table wide">
      <thead><tr><th>${t('Conta / investimento')}</th><th class="num">${t('Saldo máximo no ano')}</th><th class="num">${t('Em US$')}</th><th class="num">${t('Em 31/12 (ou hoje)')}</th><th>${t('No exterior?')}</th></tr></thead>
      ${rows.map((r) => `<tr class="${r.foreign ? '' : 'off'}"><td>${esc(r.name)}<br><small class="muted">${r.kind === 'account' ? t('conta') : t('investimento')}</small></td>
        <td class="num">${r.max == null ? '—' : `${flag(r.cur)}${fmc0(r.max, r.cur)}`}</td><td class="num">${r.maxUsd == null ? '—' : fm0(r.maxUsd)}</td>
        <td class="num">${r.endUsd == null ? '—' : fm0(r.endUsd)}</td>
        <td><input type="checkbox" data-change="taxForeign" data-id="${r.id}" ${r.foreign ? 'checked' : ''} aria-label="${t('No exterior?')}"></td></tr>`).join('')}
      <tfoot><tr><th>${t('Total no exterior')}</th><th></th><th class="num">${fm0(sumMax)}</th><th class="num">${fm0(sumEnd)}</th><th></th></tr></tfoot>
    </table></div>
    <p class="muted small">${t('Saldo máximo: maior saldo mensal informado (investimentos) ou diário pelos lançamentos (contas). Em US$ pela cotação de hoje — no FBAR vale a cotação do Tesouro americano de 31/12. Previdência, FGTS e contas em nome de empresa têm regras próprias: confirme com o preparador o que entra.')}</p>
  </section>`;
}

function taxDeductionsTab(y) {
  const prof = taxProf(y);
  const tags = taxTagTotals(y);
  const lines = ['estFed', 'estCt', ...DED_LINES];
  return `<section class="card">
    <div class="card-head"><h2>${t('Deduções e pagamentos de {y}', { y })}</h2></div>
    <p class="muted small">${t('Marque o lançamento em "Mais opções › Imposto (EUA)". Quando chegar o documento oficial (1098, recibo), informe o valor dele — ele passa a valer no lugar da soma dos lançamentos.')}</p>
    <form class="form" data-form="taxDed">
    <div class="table-scroll"><table class="tax-table wide">
      <thead><tr><th>${t('Linha')}</th><th class="num">${t('Lançamentos')}</th><th class="num">${t('Soma')}</th><th class="num">${t('Valor do documento')}</th></tr></thead>
      ${lines.map((k) => `<tr><td>${t(TAX_TAGS[k])}${['childcare', 'college529'].includes(k) ? `<br><small class="muted">${k === 'childcare' ? t('para o crédito/FSA de dependent care — não entra na estimativa') : t('dedução em CT até US$ 10 mil — não entra na estimativa')}</small>` : ''}
        ${tags[k]?.list?.length ? `<details class="tag-list"><summary class="small">${t('ver')}</summary>${tags[k].list.map((tx) => `<div class="small">${shortDate(tx.date)} · ${esc(tx.desc || '')} · ${fm(baseAmount(tx))}</div>`).join('')}</details>` : ''}</td>
        <td class="num">${tags[k]?.count || 0}</td><td class="num">${fm0(tags[k]?.total || 0)}</td>
        <td class="num">${['estFed', 'estCt'].includes(k) ? '—' : `<input name="${k}" inputmode="decimal" placeholder="—" value="${prof.ded?.[k] ?? ''}" class="ded-in" aria-label="${t('Valor do documento')}">`}</td></tr>`).join('')}
    </table></div>
    <div class="form-actions"><button class="btn primary sm">${t('Salvar valores')}</button></div>
    </form>
  </section>`;
}

/** Exportação para o preparador: um CSV com todas as seções. */
function exportTaxPack(y) {
  const e = estimate(y, taxInput(y));
  const rows = [[`${t('Impostos')} ${y}`, '', '', '', ''], []];
  if (e) {
    rows.push([t('Estimativa'), 'US$']);
    for (const [l, v] of [[t('AGI'), e.income.agi], [t('Renda tributável'), e.taxable], [t('Imposto federal estimado'), e.fed.total], [t('Retido nos contracheques'), e.fed.withheld],
      [t('Pagamentos estimados feitos'), e.fed.estimated], [t('Imposto de CT estimado'), e.ct.tax], ['CT ' + t('Retido nos contracheques'), e.ct.withheld], ['CT ' + t('Pagamentos estimados feitos'), e.ct.estimated]]) rows.push([l, round2(v)]);
    rows.push([]);
  }
  rows.push([t('Holerites'), t('Pessoa'), t('País'), t('Tipo'), ...STUB_FIELDS.US.map(([k]) => k), 'inss', 'irrf', t('Câmbio'), t('Arquivo')]);
  for (const p of stubsOf(y)) rows.push([p.date, personName(p.personId), p.country, p.kind || 'regular', ...STUB_FIELDS.US.map(([k]) => p[k] ?? ''), p.inss ?? '', p.irrf ?? '', p.fx ?? '', p.file?.path || '']);
  rows.push([]);
  rows.push([t('Documentos'), t('Situação'), t('Arquivos')]);
  for (const d of taxDocsOf(y)) rows.push([d.custom ? d.title : t(d.title), d.status, (d.files || []).map((f) => f.path).join(' | ')]);
  rows.push([]);
  rows.push([t('Contas no exterior'), t('Moeda'), t('Saldo máximo no ano'), t('Em US$'), t('Em 31/12 (ou hoje)')]);
  for (const r of foreignAssets(y).filter((x) => x.foreign)) rows.push([r.name, r.cur, round2(r.max ?? 0), round2(r.maxUsd ?? 0), round2(r.endUsd ?? 0)]);
  rows.push([]);
  rows.push([t('Lançamentos marcados'), t('Linha'), t('Descrição'), 'US$']);
  for (const tx of store.list('transactions').filter((x) => x.taxTag && x.date?.startsWith(String(y))).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    rows.push([tx.date, t(TAX_TAGS[tx.taxTag] || tx.taxTag), tx.desc || '', round2(baseAmount(tx))]);
  }
  download(`impostos-${y}.csv`, '﻿' + toCSV(rows), 'text/csv');
}

/** Guarda um arquivo (foto comprimida ou PDF) na fila de envio e devolve o caminho no repositório. */
async function stashTaxFile(file, dir, id) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  const blob = isPdf ? file : await compressImage(file, 2000, 0.8);
  const path = `${dir}/${id}.${isPdf ? 'pdf' : 'jpg'}`;
  await pendingPut(path, blob);
  receiptUrls.delete(path);
  return { path, name: file.name || path.split('/').pop(), type: isPdf ? 'pdf' : 'jpg' };
}

function viewMore() {
  const item = (k, desc) => `<a class="more-item" href="#/${k}"><span class="ic">${ICON[k]}</span><span><b>${t(VIEWS[k].label)}</b><small>${desc}</small></span><span>›</span></a>`;
  return `${pageHeader(t('Mais'), { month: false })}
  <section class="card more">
    ${item('relatorios', t('Patrimônio, 12 meses, gastos por grupo, maiores despesas'))}
    ${item('investimentos', t('Patrimônio, alocação e rendimento'))}
    ${item('recorrentes', t('Aluguel, escola, contas mensais'))}
    ${item('metas', t('Entrada da casa, reserva, viagens'))}
    ${item('impostos', t('Holerites, documentos para o preparador, estimativa federal e CT'))}
    ${item('ajustes', t('Idioma, família, categorias, câmbio, sincronização'))}
  </section>
  <section class="card">
    <p>${t('Neste aparelho:')} <b>${esc(personName(store.device.me))}</b></p>
    <div class="sync-slot">${syncChip()}</div>
  </section>`;
}

// ---------------------------------------------------------------------
// Ajustes
// ---------------------------------------------------------------------
function viewSettings() {
  const m = meta();
  const sc = store.device.sync;
  const cats = categoriesSorted();
  const others = Object.keys(CURRENCIES).filter((c) => c !== m.baseCurrency);
  return `${pageHeader(t('Ajustes'), { month: false })}
  <div class="settings">
  <section class="card">
    <h2>${t('Idioma e exibição')}</h2>
    <p class="muted small">${t('Valem só para este aparelho.')}</p>
    <form data-form="display" class="form">
      <div class="row3">
        <label>${t('Idioma')}<select name="lang">
          <option value="pt" ${lang() === 'pt' ? 'selected' : ''}>Português</option>
          <option value="en" ${lang() === 'en' ? 'selected' : ''}>English</option></select></label>
        <label>${t('Formato dos números')}<select name="locale">
          <option value="en-US" ${store.device.numberLocale === 'en-US' ? 'selected' : ''}>$1,234.56</option>
          <option value="pt-BR" ${store.device.numberLocale === 'pt-BR' ? 'selected' : ''}>US$ 1.234,56</option></select></label>
        <label>${t('Tema')}<select name="theme">
          ${[['auto', t('Automático')], ['light', t('Claro')], ['dark', t('Escuro')]].map(([v, l]) => `<option value="${v}" ${(store.device.theme || 'auto') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <button class="btn" type="submit">${t('Salvar')}</button>
    </form>
  </section>

  <section class="card">
    <h2>${t('Família')}</h2>
    <form data-form="family" class="form">
      <label>${t('Nome do controle')}<input name="household" value="${esc(m.household)}" required></label>
      ${m.people.map((p, i) => `<label>${t('Pessoa {n}', { n: i + 1 })}<input name="p_${p.id}" value="${esc(p.name)}" required></label>`).join('')}
      <div class="row"><button class="btn" type="submit">${t('Salvar')}</button><button class="btn ghost" type="button" data-act="addPerson">+ ${t('Pessoa')}</button></div>
    </form>
    <label class="mt">${t('Quem usa este aparelho?')}
      <select data-change="me">${personOptions(store.device.me, { withFamily: false })}</select></label>
    <small class="muted">${t('Novos lançamentos feitos aqui ficam no nome dessa pessoa (dá para mudar em cada lançamento).')}</small>
  </section>

  <section class="card">
    <h2>${t('Moedas e câmbio')}</h2>
    <div class="fx-now">
      ${others.map((c) => `<div><span>1 ${esc(m.baseCurrency)} =</span><b>${c === 'BRL' ? 'R$' : c} ${fmRate(m.fx?.[c] || 0)}</b></div>`).join('')}
      <small class="muted">${m.fxSource ? t('Fonte: {s} · cotação de {d}', { s: esc(m.fxSource), d: shortDate(m.fxDate) }) : t('Valores informados manualmente')}</small>
    </div>
    <div class="row">
      <button class="btn" data-act="fxRefresh">${t('Atualizar cotação agora')}</button>
    </div>
    <form data-form="fx" class="form mt">
      <label class="check"><input type="checkbox" name="fxAuto" ${m.fxAuto !== false ? 'checked' : ''}> ${t('Atualizar automaticamente a cada dia útil (PTAX do Banco Central do Brasil; reserva: Banco Central Europeu)')}</label>
      <details><summary class="muted small">${t('Informar câmbio manualmente')}</summary>
        <div class="row2 mt">${others.map((c) =>
          `<label>${t('{c} por 1 {b}', { c, b: esc(m.baseCurrency) })}<input name="fx_${c}" inputmode="decimal" value="${m.fx?.[c] ?? ''}"></label>`).join('')}</div>
      </details>
      <small class="muted">${t('Cada lançamento em outra moeda usa a cotação oficial do dia dele (PTAX de venda). Mudar aqui não altera lançamentos já feitos.')}</small>
      <button class="btn" type="submit">${t('Salvar')}</button>
    </form>
  </section>

  <section class="card" id="sync">
    <h2>${t('Sincronização (GitHub)')}</h2>
    ${sc?.token ? `
      <p>${t('Conectado a')} <b>${esc(sc.owner)}/${esc(sc.repo)}</b> · ${t('arquivo')} <code>${esc(sc.path)}</code> · branch <code>${esc(sc.branch)}</code></p>
      <div class="sync-slot">${syncChip()}</div>
      ${S.sync.msg && S.sync.status === 'error' ? `<p class="err-note">${esc(S.sync.msg)}</p>` : ''}
      <div class="row">
        <button class="btn" data-act="syncNow">${t('Sincronizar agora')}</button>
        <button class="btn" data-act="showInvite">${t('Conectar outro aparelho')}</button>
        <a class="btn ghost" target="_blank" rel="noopener" href="https://github.com/${encodeURIComponent(sc.owner)}/${encodeURIComponent(sc.repo)}/commits">${t('Histórico de alterações')} ↗</a>
        <button class="btn ghost danger" data-act="disconnect">${t('Desconectar')}</button>
      </div>
      <label class="token-exp">${t('Validade do token deste aparelho')}
        <input type="date" value="${esc(store.device.tokenExpiry || '')}" data-change="tokenExpiry">
        <small class="muted">${(() => { const n = tokenDaysLeft(); return n == null ? t('Informe a data de expiração que aparece no GitHub para receber um aviso 30 dias antes.') : n < 0 ? t('Vencido — gere um novo token.') : t('Faltam {n} dias.', { n }); })()}</small></label>
      <details class="more-opts"><summary>${t('Trocar o token')}</summary>
        <form class="form" data-form="replaceToken">
          <label>${t('Novo token')}<input name="token" type="password" placeholder="github_pat_…" required autocomplete="off"></label>
          <label>${t('Validade (opcional)')}<input name="exp" type="date"></label>
          <button class="btn primary">${t('Salvar e testar')}</button>
        </form></details>`
    : `<p class="muted">${t('Hoje os dados estão só neste aparelho. Conecte um repositório privado do GitHub para compartilhar com a família e usar em vários aparelhos.')}</p>
      ${syncForm()}`}
  </section>

  <section class="card">
    <div class="card-head"><h2>${t('Regras de categoria')}</h2></div>
    <p class="muted small">${t('Quando a descrição de um lançamento tiver o texto, a categoria é escolhida sozinha (na importação, na leitura de recibos e ao digitar). Para criar uma regra, troque a categoria de um lançamento em "Para revisar".')}</p>
    ${store.list('rules').length ? `<ul class="rule-list">${store.list('rules').sort((a, b) => a.match.localeCompare(b.match)).map((r) => `<li>
      <span><b>${esc(r.match)}</b> → ${esc(cat(r.categoryId).icon)} ${esc(cname(cat(r.categoryId)))}</span>
      <button class="btn ghost sm" data-act="deleteRule" data-id="${r.id}" aria-label="${t('Excluir regra')}">✕</button></li>`).join('')}</ul>`
      : `<p class="empty small">${t('Nenhuma regra ainda.')}</p>`}
  </section>

  <section class="card">
    <div class="card-head"><h2>${t('Categorias')}</h2><button class="btn sm" data-act="editCategory">+ ${t('Categoria')}</button></div>
    ${['expense', 'income'].map((type) => groupsOf(type).map((g) => `
      <div class="cat-group"><h3>${esc(groupName(g))}</h3><div class="cat-list">
        ${cats.filter((c) => c.group === g && c.type === type).map((c) =>
          `<button class="cat-item" data-act="editCategory" data-id="${c.id}"><span>${esc(c.icon)} ${esc(cname(c))}</span>${catHint(c) ? `<small>${esc(catHint(c))}</small>` : ''}</button>`).join('')}
      </div></div>`).join('')).join('')}
  </section>

  <section class="card" id="accounts">
    ${accountsSection()}
  </section>

  <section class="card">
    <h2>${t('Dados')} <small class="muted ver">${t('versão {v}', { v: APP_VERSION })}</small></h2>
    <div class="row">
      <button class="btn" data-act="openImport">${t('Importar extrato (CSV)')}</button>
      <button class="btn" data-act="exportCsvAll">${t('Exportar tudo (CSV)')}</button>
      <button class="btn" data-act="backup">${t('Baixar backup (JSON)')}</button>
      <label class="btn">${t('Restaurar backup')}<input type="file" accept=".json,application/json" data-change="restore" hidden></label>
    </div>
    <p class="muted small">${plural(store.list('transactions').length, '{n} lançamento', '{n} lançamentos')} · ${t('criado em {d}', { d: new Date(m.createdAt || Date.now()).toLocaleDateString(dateLocale()) })}</p>
    <button class="btn ghost danger sm" data-act="wipeDevice">${t('Apagar dados deste aparelho')}</button>
  </section>
  </div>`;
}

function acctBalTag(a, block = false) {
  const b = accountBalance(a);
  const card = acctKind(a) === 'card';
  if (!b) return `<span class="acct-bal muted ${block ? 'block' : ''}">${t('sem saldo inicial')}</span>`;
  const v = card ? -b.balance : b.balance;
  return `<span class="acct-bal ${block ? 'block' : ''}"><small>${card ? t('devido') : t('saldo')}</small><b class="${!card && v < 0 ? 'neg' : ''}">${fmc(v, b.currency)}</b></span>`;
}

function accountsSection() {
  const all = store.list('accounts').sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const banks = all.filter((a) => acctKind(a) !== 'card');
  const cards = all.filter((a) => acctKind(a) === 'card');
  return `<div class="card-head"><h2>${t('Contas e cartões')}</h2>
      <div class="row"><button class="btn sm" data-act="editAccount" data-kind="bank">+ ${t('Conta')}</button>
      <button class="btn sm" data-act="editAccount" data-kind="card">+ ${t('Cartão')}</button></div></div>
    <h3 class="mini">${t('Contas')}</h3>
    <div class="acct-list">${banks.map((a) => `<button class="acct" data-act="editAccount" data-id="${a.id}">${acctLogo(a)}
      <span><b>${esc(a.name)}</b><small class="amt-line">${flag(a.currency)}${[a.currency || base(), INST[a.inst]?.name, a.personId ? personName(a.personId) : ''].filter(Boolean).map(esc).join(' · ')}</small></span>
      ${acctBalTag(a)}</button>`).join('')
      || `<p class="empty">${t('Nenhuma conta.')}</p>`}</div>
    <h3 class="mini">${t('Cartões')}</h3>
    <div class="cc-grid">${cards.map((a) => `<div class="cc-wrap">${cardTile(a)}${acctBalTag(a, true)}</div>`).join('') || `<p class="empty">${t('Nenhum cartão.')}</p>`}</div>`;
}

function syncForm(prefill = {}) {
  const mode = S.connectMode || (store.ready ? 'manual' : 'invite');
  return `<form data-form="connect" class="form">
    <div class="seg small" role="tablist">
      <button type="button" class="${mode !== 'manual' ? 'on' : ''}" data-act="connectMode" data-v="invite">${t('Tenho um código de convite')}</button>
      <button type="button" class="${mode === 'manual' ? 'on' : ''}" data-act="connectMode" data-v="manual">${t('Configurar repositório')}</button>
    </div>
    ${mode === 'manual' ? `
      <div class="row2">
        <label>${t('Usuário ou organização')}<input name="owner" value="${esc(prefill.owner || '')}" placeholder="${t('seu usuário do GitHub')}" required autocapitalize="off"></label>
        <label>${t('Repositório (privado)')}<input name="repo" value="${esc(prefill.repo || 'financas-familia-dados')}" required autocapitalize="off"></label>
      </div>
      <div class="row2">
        <label>Branch<input name="branch" value="${esc(prefill.branch || 'main')}" required autocapitalize="off"></label>
        <label>${t('Arquivo')}<input name="path" value="${esc(prefill.path || 'financas.json')}" required autocapitalize="off"></label>
      </div>
      <label>${t('Token de acesso (fine-grained, só este repositório, Contents: read & write)')}
        <input name="token" type="password" placeholder="github_pat_…" required autocomplete="off"></label>`
    : `<label>${t('Código de convite')}<textarea name="invite" rows="3" placeholder="FF1.…" required autocomplete="off" spellcheck="false"></textarea></label>
      <small class="muted">${t('Gere o código no outro aparelho em Ajustes › Sincronização › Conectar outro aparelho.')}</small>`}
    <button class="btn primary" type="submit">${t('Conectar')}</button>
  </form>`;
}

// ---------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------
function langSwitch() {
  return `<div class="seg small lang-switch">
    <button class="${lang() === 'pt' ? 'on' : ''}" data-act="setLang" data-v="pt">PT</button>
    <button class="${lang() === 'en' ? 'on' : ''}" data-act="setLang" data-v="en">EN</button></div>`;
}

function renderOnboarding() {
  const step = S.onboarding || 'start';
  const wrap = (inner) => `<div class="ob"><div class="ob-card"><div class="ob-top"><div class="brand big"><span class="logo">$</span><div><b>${t('Finanças da Família')}</b><small>${t('Orçamento compartilhado, em qualquer aparelho')}</small></div></div>${langSwitch()}</div>${inner}</div></div>`;
  if (step === 'new') {
    return wrap(`<h2>${t('Novo controle')}</h2>
      <form data-form="newHousehold" class="form">
        <label>${t('Nome')}<input name="household" value="${t('Família')}" required></label>
        <div class="row2">
          <label>${t('Pessoa 1')}<input name="p1" placeholder="${t('Nome')}" required></label>
          <label>${t('Pessoa 2')}<input name="p2" placeholder="${t('Nome')}"></label>
        </div>
        <fieldset class="radio-row"><legend>${t('Quem está usando este aparelho?')}</legend>
          <label><input type="radio" name="me" value="p1" checked> ${t('Pessoa 1')}</label>
          <label><input type="radio" name="me" value="p2"> ${t('Pessoa 2')}</label></fieldset>
        <div class="row2">
          <label>${t('Moeda principal')}<select name="base">${Object.keys(CURRENCIES).map((c) => `<option ${c === 'USD' ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label>${t('Câmbio R$ por US$')}<input name="fx" inputmode="decimal" value="5.40"></label>
        </div>
        <p class="muted small">${t('Já vem com um plano de categorias para uma família nos EUA (moradia, escola, carro, remessas Brasil, poupança para a casa…) e a cotação é atualizada sozinha pela PTAX. Dá para editar tudo depois.')}</p>
        <div class="row"><button class="btn ghost" type="button" data-act="ob" data-v="start">${t('Voltar')}</button><button class="btn primary" type="submit">${t('Criar')}</button></div>
      </form>`);
  }
  if (step === 'join') {
    return wrap(`<h2>${t('Entrar no controle da família')}</h2>
      <p class="muted">${t('Use o código de convite gerado no aparelho de quem já usa o app, ou os dados do repositório.')}</p>
      ${syncForm()}
      <button class="btn ghost" data-act="ob" data-v="start">${t('Voltar')}</button>`);
  }
  return wrap(`
    <div class="ob-choices">
      <button class="ob-choice" data-act="ob" data-v="new"><b>${t('Começar um novo controle')}</b><small>${t('Primeira vez — cria as categorias e você conecta o GitHub depois.')}</small></button>
      <button class="ob-choice" data-act="ob" data-v="join"><b>${t('Entrar no controle da família')}</b><small>${t('Já existe — por exemplo, no celular do cônjuge.')}</small></button>
    </div>`);
}

function renderWhoAmI() {
  return `<div class="ob"><div class="ob-card"><h2>${t('Quem está usando este aparelho?')}</h2>
    <div class="ob-choices">${meta().people.map((p) => `<button class="ob-choice" data-act="setMe" data-id="${p.id}"><b>${esc(p.name)}</b></button>`).join('')}</div>
  </div></div>`;
}

// =====================================================================
// Modais
// =====================================================================
function openModal(html, { wide = false, onMount } = {}) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-backdrop" data-act="closeModal"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('modal-open');
  onMount?.(root.querySelector('.modal'));
}
function closeModal() {
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
  S.imp = null;
  S.invImp = null;
}
const modalHead = (title) => `<div class="modal-head"><h2>${title}</h2><button type="button" class="icon-btn" data-act="closeModal" aria-label="${t('Fechar')}">✕</button></div>`;
const typeSeg = (type, { transfer = false } = {}) => `<div class="seg type-seg ${transfer ? 'three' : ''}">
  <label class="${type === 'expense' ? 'on' : ''}"><input type="radio" name="type" value="expense" ${type === 'expense' ? 'checked' : ''}>${t('Despesa')}</label>
  <label class="${type === 'income' ? 'on' : ''}"><input type="radio" name="type" value="income" ${type === 'income' ? 'checked' : ''}>${t('Receita')}</label>
  ${transfer ? `<label class="${type === 'transfer' ? 'on' : ''}"><input type="radio" name="type" value="transfer" ${type === 'transfer' ? 'checked' : ''}>${t('Transferência')}</label>` : ''}
</div>`;
const curSelect = (name, value) => `<select name="${name}" aria-label="${t('Moeda')}">${Object.keys(CURRENCIES).map((c) => `<option ${c === value ? 'selected' : ''}>${c}</option>`).join('')}</select>`;

// ---------- Lançamento ----------
// ---- Comprovantes (foto do recibo guardada no repositório privado) --------------------------
// A foto vai para comprovantes/AAAA/MM/<id>.jpg — fora do financas.json, para a sincronização continuar leve.
// Enquanto não sobe (sem internet, ou GitHub não conectado), fica numa fila no IndexedDB do aparelho.
const RDB = 'ff-receipts';
function rdb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(RDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('pending');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function rop(mode, fn) {
  const db = await rdb();
  return new Promise((res, rej) => {
    const tx = db.transaction('pending', mode);
    const req = fn(tx.objectStore('pending'));
    tx.oncomplete = () => res(req?.result);
    tx.onerror = () => rej(tx.error);
  });
}
const pendingPut = (path, blob) => rop('readwrite', (st) => st.put(blob, path));
const pendingGet = (path) => rop('readonly', (st) => st.get(path)).catch(() => null);
const pendingDel = (path) => rop('readwrite', (st) => st.delete(path));
const pendingKeys = () => rop('readonly', (st) => st.getAllKeys()).catch(() => []);
const receiptPath = (id, date) => `comprovantes/${date.slice(0, 4)}/${date.slice(5, 7)}/${id}.jpg`;

async function compressImage(file, max = 1600, q = 0.72) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', q));
}
function blobToB64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
let flushing = false;
async function flushReceipts() {
  if (!gh || flushing || !('indexedDB' in window)) return;
  flushing = true;
  try {
    for (const path of await pendingKeys()) {
      const blob = await pendingGet(path);
      if (!blob) { await pendingDel(path); continue; }
      const m = await gh.meta(path);
      await gh.putFile(path, await blobToB64(blob), `${personName(store.device.me) || ''}: ${t('Comprovante')} ${path.split('/').pop()}`.trim(), m?.sha);
      await pendingDel(path);
    }
  } catch (e) { console.warn('comprovantes', e); } finally { flushing = false; }
}
async function deleteReceiptFile(path) {
  try {
    await pendingDel(path);
    if (!gh) return;
    const m = await gh.meta(path);
    if (m) await gh.deleteFile(path, m.sha, `${personName(store.device.me) || ''}: ${t('Removeu comprovante')} ${path.split('/').pop()}`.trim());
  } catch (e) { console.warn('comprovante', e); }
}
const receiptUrls = new Map();
async function receiptUrl(path) {
  if (receiptUrls.has(path)) return receiptUrls.get(path);
  let blob = await pendingGet(path);
  if (!blob && gh) blob = await gh.raw(path);
  if (!blob) throw new Error('missing');
  const url = URL.createObjectURL(blob);
  receiptUrls.set(path, url);
  return url;
}
function setAttached(f, html) {
  const el = f.querySelector('.receipt-attached');
  if (el) el.innerHTML = html;
}
async function attachReceipt(f, file) {
  try {
    f._receipt = await compressImage(file);
    f._removeReceipt = false;
    setAttached(f, `<img class="receipt-thumb" alt="" src="${URL.createObjectURL(f._receipt)}">
      <span>${t('📎 A foto será guardada como comprovante ({k} KB).', { k: Math.round(f._receipt.size / 1024) })}</span>
      <button type="button" class="btn ghost sm" data-act="dropReceipt">${t('Não guardar')}</button>`);
  } catch (e) { console.warn(e); }
}

// ---- Recibo / print → lançamento ------------------------------------------------------------
let receiptMod = null;
const receiptLib = () => (receiptMod ||= import('./receipt.js'));

function receiptCategory(merchant, text) {
  const g = merchant && guessCategory(merchant);
  if (g) return g;
  // lançamento antigo com a mesma loja (primeira palavra significativa)
  const w = normDesc(merchant || '').split(' ').find((x) => x.length >= 4);
  if (w) {
    const hit = store.list('transactions').filter((tx) => tx.type === 'expense' && normDesc(tx.desc).includes(w))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    if (hit) return hit.categoryId;
  }
  return null;
}

async function applyReceipt(f, text, file) {
  const R = await receiptLib();
  const people = (store.data.meta?.people || []).map((x) => x.name);
  const r = R.parseReceipt(text, { today: todayISO(), exclude: people });
  const box = f.querySelector('.receipt-box');
  const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (r.currency && r.currency !== f.currency.value && [...f.currency.options].some((o) => o.value === r.currency)) set(f.currency, r.currency);
  if (r.total) f.amount.value = r.total.toFixed(2);
  if (r.date) set(f.date, r.date);
  if (r.merchant && !f.desc.value) f.desc.value = r.merchant;
  if (r.service && !f.notes.value) f.notes.value = r.service;
  if (f.type.value === 'expense') {
    const cat = receiptCategory(r.merchant, text) || R.ruleCategory(`${r.merchant}\n${text}`);
    if (cat && store.get('categories', cat)) { f.categoryId.value = cat; fillCategories(f, cat); }
  }
  // conta/cartão na mesma moeda, se a escolhida não for
  const acc = store.get('accounts', f.accountId.value);
  if (r.currency && acc && acc.currency !== r.currency) {
    const alt = $$('.acct-chip', f).find((b) => b.dataset.cur === r.currency);
    if (alt) alt.click();
  }
  updateFx(f);
  let placeFound = null;
  if (f.type.value !== 'transfer' && !f._place && !f.city.value.trim() && !f.online.checked) {
    const [us, br] = await Promise.all([citiesOf('US').catch(() => []), citiesOf('BR').catch(() => [])]);
    placeFound = parseReceiptPlace(text, { us, br });
    if (placeFound && !f.city.value.trim()) setPlace(f, placeFound);
  }
  const found = [r.total && t('valor'), r.date && t('data'), r.merchant && t('loja'), r.service && t('serviço'), r.currency && t('moeda'), placeFound && t('cidade')].filter(Boolean);
  box.hidden = false;
  box.innerHTML = `
    ${file ? `<img class="receipt-thumb" alt="" src="${URL.createObjectURL(file)}">` : ''}
    <div class="receipt-info">
      <p class="${found.length ? '' : 'neg'}"><b>${found.length ? t('Encontrei: {x}. Confira antes de salvar.', { x: found.join(', ') }) : t('Não consegui ler valores. Tente uma foto mais nítida, de frente e com boa luz.')}</b></p>
      ${r.amounts.length > 1 ? `<div class="chips receipt-amts"><span class="muted small">${t('Outros valores no recibo:')}</span>${r.amounts.map((a) => `<button type="button" class="chip ${a.value === r.total ? 'on' : ''}" data-act="receiptAmt" data-v="${a.value}" title="${esc(a.label)}">${fmc(a.value, r.currency || f.currency.value)}</button>`).join('')}</div>` : ''}
      <details><summary class="muted small">${t('Texto lido')}</summary><pre class="receipt-text">${esc(text.trim().slice(0, 3000))}</pre></details>
    </div>`;
}

// ---------- Transferência entre moedas (remessa internacional) ----------
const linkedOf = (id, kind) => (id ? store.list('transactions').find((x) => x.linkedTo === id && x.linkKind === kind) : null);

function xferFxBox(tr) {
  const iof = linkedOf(tr.id, 'iof');
  const fxc = linkedOf(tr.id, 'fx');
  return `<div class="xfer-fx" hidden>
    <input type="hidden" name="toCurrency" value="${esc(tr.toCurrency || '')}">
    <div class="row2">
      <label>${t('Valor recebido')} <span class="to-cur"></span><input name="toAmount" inputmode="decimal" placeholder="0.00" value="${tr.toAmount ?? ''}" autocomplete="off"></label>
      <label>${t('IOF e tarifas')} <span class="from-cur"></span><input name="fees" inputmode="decimal" placeholder="0.00" value="${iof?.amount ?? ''}" autocomplete="off"></label>
    </div>
    <div class="xfer-calc muted small"></div>
    <label class="check"><input type="checkbox" name="fxCost" ${!tr.id || fxc ? 'checked' : ''}> ${t('Lançar o custo do câmbio (diferença para a cotação oficial) como despesa em Câmbio & IOF')}</label>
  </div>`;
}

/** Moeda e cotação (por 1 da base, na data) da conta de destino de uma transferência. */
async function destFx(f, cur) {
  if (cur === base()) return 1;
  if (cur === f.currency.value) return parseAmount(f.fx.value) || rateFor(cur);
  const key = `${f.date.value}|${cur}`;
  if (f._toFx?.key === key) return f._toFx.v;
  let v = rateFor(cur);
  try { const r = await ratesOn(f.date.value || todayISO()); v = rateFromBRL(r.brlPer, cur, base()) || v; } catch { /* usa a dos Ajustes */ }
  f._toFx = { key, v };
  return v;
}

async function updateXfer(f) {
  const box = f.querySelector('.xfer-fx');
  if (!box) return;
  const isT = f.type.value === 'transfer';
  const to = store.get('accounts', f.toAccountId.value);
  const from = store.get('accounts', f.accountId.value);
  const fromCur = f.currency.value;
  const toCur = to?.currency || (from && from.currency !== fromCur ? from.currency : '');
  const cross = isT && !!toCur && toCur !== fromCur;
  box.hidden = !cross;
  f.toCurrency.value = cross ? toCur : '';
  if (!cross) return;
  box.querySelector('.to-cur').textContent = `(${toCur})`;
  box.querySelector('.from-cur').textContent = `(${fromCur})`;
  const toFx = await destFx(f, toCur);
  f._toFxValue = toFx;
  const amount = parseAmount(f.amount.value), toAmount = parseAmount(f.toAmount.value);
  const fx = fromCur === base() ? 1 : (parseAmount(f.fx.value) || rateFor(fromCur));
  const c = fxTransferCost({ amount, fx, toAmount, toFx });
  const fees = parseAmount(f.fees.value) || 0;
  const calc = box.querySelector('.xfer-calc');
  if (!c) { calc.textContent = t('Informe quanto chegou na conta de destino para ver o custo do câmbio.'); return; }
  const r4 = (v) => v.toLocaleString(dateLocale(), { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const totalBase = c.costBase + fees / fx;
  calc.innerHTML = `${t('Câmbio do banco: {r} · oficial do dia: {o}', { r: `<b>${r4(c.rate)}</b>`, o: r4(c.official) })} (${esc(fromCur)}/${esc(toCur)})<br>
    ${c.cost > 0 ? t('Custo do câmbio: {v} ({p} acima da cotação oficial)', { v: `<b>${fmc(c.cost, fromCur)}</b>`, p: pct(c.spread, 2) }) : t('Câmbio igual ou melhor que o oficial: sem custo de spread.')}
    ${fees ? `<br>${t('Custo total com IOF e tarifas: {v} ({p} do valor enviado)', { v: `<b>${fm(totalBase)}</b>`, p: pct(totalBase / (amount / fx), 2) })}` : ''}`;
}

/** Grava ou apaga as despesas ligadas à transferência (IOF/tarifas e spread do câmbio). */
function syncXferCosts(rec, { fees, fxCost }) {
  const cross = rec.type === 'transfer' && rec.toAmount > 0 && rec.toCurrency && rec.toCurrency !== rec.currency;
  const c = cross ? fxTransferCost({ amount: rec.amount, fx: rec.fx, toAmount: rec.toAmount, toFx: rec.toFx }) : null;
  const want = {
    iof: cross && fees > 0 ? round2(fees) : 0,
    fx: cross && fxCost && c && c.cost > 0 ? c.cost : 0,
  };
  const descOf = {
    iof: t('IOF e tarifas — {d}', { d: rec.desc || t('Transferência') }),
    fx: t('Custo do câmbio (spread {p}) — {d}', { d: rec.desc || t('Transferência'), p: c ? pct(c.spread, 2) : '' }),
  };
  for (const kind of ['iof', 'fx']) {
    const old = linkedOf(rec.id, kind);
    if (!want[kind]) { if (old) store.remove('transactions', old.id); continue; }
    const cat = ensureTemplateCategory('c-cambio-iof');
    store.upsert('transactions', {
      ...(old || { id: `${rec.id}-${kind}`, createdBy: store.device.me }),
      type: 'expense', categoryId: cat?.id || 'c-tarifas-juros', amount: want[kind], currency: rec.currency, fx: rec.fx,
      date: rec.date, accountId: rec.accountId || store.get('accounts', rec.toAccountId)?.id || '',
      desc: old && kind === 'iof' && old.desc ? old.desc : descOf[kind],
      notes: kind === 'fx' ? t('Enviado {a}, recebido {b}; câmbio {r} vs. oficial {o}', { a: fmc(rec.amount, rec.currency), b: fmc(rec.toAmount, rec.toCurrency), r: c.rate.toFixed(4), o: c.official.toFixed(4) }) : (old?.notes || ''),
      linkedTo: rec.id, linkKind: kind, review: false,
      ...(old ? { updatedBy: store.device.me } : {}),
    });
  }
}

function openTx(tx) {
  const isNew = !tx?.id;
  const tr = { ...newTxDefaults(tx?.type || 'expense'), ...(tx || {}) };
  const accounts = store.list('accounts').sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  // Novo lançamento: começa na última conta usada neste aparelho, e a moeda segue a conta.
  if (isNew && !tr.accountId && store.device.lastAccount && store.get('accounts', store.device.lastAccount)) tr.accountId = store.device.lastAccount;
  if (isNew && !tx?.currency && account(tr.accountId)?.currency) tr.currency = account(tr.accountId).currency;
  const cur = tr.currency || base();
  openModal(`
  <form data-form="tx" class="form tx-form" data-id="${tr.id || ''}" data-rec="${tr.recurringId || ''}">
    ${modalHead(isNew ? t('Novo lançamento') : t('Editar lançamento'))}
    ${isNew ? `<div class="receipt-bar">
      <label class="btn receipt-btn">📷 ${t('Ler recibo ou print')}<input type="file" accept="image/*" data-change="receiptFile" hidden></label>
      <button type="button" class="btn ghost sm" data-act="receiptPaste">${t('Colar texto')}</button>
    </div>
    <div class="receipt-box" hidden></div>` : ''}
    ${typeSeg(tr.type, { transfer: true })}
    <div class="field acct-field"><span class="flabel"><span class="lbl-acc">${tr.type === 'transfer' ? t('De (conta)') : t('Conta / cartão')}</span></span>
      <input type="hidden" name="accountId" value="${esc(tr.accountId || '')}">
      <input type="hidden" name="fromOut" value="${tr.type === 'transfer' && !isNew && !tr.accountId ? '1' : ''}">
      <div class="chips acct-chips">${accounts.map((a) => `<button type="button" class="chip acct-chip ${tr.accountId === a.id ? 'on' : ''}" data-act="pickAccount" data-id="${a.id}" data-cur="${a.currency}">${acctLogo(a, 'xs')}${esc(a.name)}${flag(a.currency)}</button>`).join('')}
        <button type="button" class="chip acct-chip from-out ${tr.type === 'transfer' && !isNew && !tr.accountId ? 'on' : ''}" data-act="pickAccount" data-id="" data-out="1" ${tr.type === 'transfer' ? '' : 'hidden'}>${t('Fora do app / investimento')}</button></div></div>
    <div class="field to-field" ${tr.type === 'transfer' ? '' : 'hidden'}><span class="flabel">${t('Para (conta)')}</span>
      <input type="hidden" name="toAccountId" value="${esc(tr.toAccountId || '')}">
      <div class="chips acct-chips">${accounts.map((a) => `<button type="button" class="chip to-chip ${tr.toAccountId === a.id ? 'on' : ''}" data-act="pickToAccount" data-id="${a.id}" ${tr.accountId === a.id ? 'hidden' : ''}>${acctLogo(a, 'xs')}${esc(a.name)}${flag(a.currency)}</button>`).join('')}
        <button type="button" class="chip to-chip ${tr.type === 'transfer' && !tr.toAccountId ? 'on' : ''}" data-act="pickToAccount" data-id="">${t('Fora do app / investimento')}</button></div>
      <small class="muted">${t('Transferências (pagar fatura do cartão, mandar dinheiro entre contas, aplicar ou resgatar) não contam como receita nem despesa.')}</small>
      ${xferFxBox(tr)}</div>
    <div class="amount-row">
      ${curSelect('currency', cur)}
      <input name="amount" class="amount" inputmode="decimal" placeholder="0.00" value="${tr.amount}" required autocomplete="off" ${isNew ? 'autofocus' : ''}>
    </div>
    <div class="fx-row" ${cur === base() ? 'hidden' : ''}>
      <label><span>${t('Câmbio ({c} por {b})', { c: '<span class="fx-cur">' + esc(cur) + '</span>', b: base() })}</span><input name="fx" inputmode="decimal" value="${tr.fx && cur !== base() ? tr.fx : rateFor(cur)}" ${!isNew && tr.fx && cur !== base() ? 'data-manual="1"' : ''}></label>
      <span class="fx-preview"></span>
      <small class="fx-src muted"></small>
    </div>
    <label>${t('Descrição')}<input name="desc" value="${esc(tr.desc)}" list="desc-list" placeholder="${t('ex.: Stop & Shop')}" autocomplete="off"></label>
    <datalist id="desc-list">${[...new Set(store.list('transactions').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((x) => x.desc).filter(Boolean))].slice(0, 60).map((d) => `<option value="${esc(d)}">`).join('')}</datalist>
    <div class="cat-pick" ${tr.type === 'transfer' ? 'hidden' : ''}>
      <div class="chips quick"></div>
      <select name="categoryId" aria-label="${t('Categoria')}"></select>
      <small class="cat-hint muted"></small>
      <button type="button" class="link small split-start" data-act="splitStart">✂️ ${t('Dividir entre categorias')}</button>
      <div class="split-box" hidden>
        <div class="split-head"><b>✂️ ${t('Dividido entre categorias')}</b><button type="button" class="link small" data-act="splitCancel">${t('Não dividir')}</button></div>
        <div class="split-rows"></div>
        <div class="split-foot"><button type="button" class="btn ghost sm" data-act="splitAdd">+ ${t('Parte')}</button><small class="split-status muted"></small></div>
        <small class="muted">${t('Deixe um valor em branco para ele ficar com o restante.')}</small>
      </div>
    </div>
    <label class="dest-field" hidden>${t('Para onde foi o dinheiro')}<select name="destId" ${tr.destId != null ? 'data-touched="1"' : ''}>${destOptions(savingsDest(tr) || tr.destId || '')}</select>
      <small class="muted">${t('O valor sai da conta e entra aqui: o patrimônio não muda e o saldo do destino sobe até o próximo extrato.')}</small></label>
    <label>${t('Data')}<input type="date" name="date" value="${tr.date}" required></label>
    ${placeField(tr, cur)}
    <details class="more-opts" ${tr.notes || tr.receipt?.path || tr.taxTag ? 'open' : ''}><summary>${t('Mais opções')}${tr.notes ? ' · ✎' : ''}${tr.receipt?.path ? ' · 📎' : ''}${tr.taxTag ? ' · 🧾' : ''}</summary>
    <label>${t('Observações')}<input name="notes" value="${esc(tr.notes || '')}" placeholder="${t('opcional')}"></label>
    <label>${t('Imposto (EUA)')}<select name="taxTag"><option value="">${t('— não entra na declaração —')}</option>
      ${Object.entries(TAX_TAGS).map(([k, l]) => `<option value="${k}" ${tr.taxTag === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>
    <div class="field receipt-field"><span class="flabel">${t('Comprovante')}</span>
      <div class="receipt-attached">${tr.receipt?.path
        ? `<button type="button" class="btn ghost sm" data-act="viewReceipt" data-path="${esc(tr.receipt.path)}">📎 ${t('Ver comprovante')}</button>
           <button type="button" class="btn ghost sm" data-act="removeReceipt">${t('Remover')}</button>`
        : `<label class="btn ghost sm">📎 ${t('Anexar foto')}<input type="file" accept="image/*" data-change="receiptAttach" hidden></label>`}</div>
    </div>
    </details>
    ${isNew ? `<p class="muted small by-line">${t('Será lançado por {n}', { n: esc(personName(store.device.me) || '—') })}</p>` : byLine(tr)}
    <div class="modal-actions">
      ${!isNew ? `<button type="button" class="btn ghost danger" data-act="deleteTx">${t('Excluir')}</button><button type="button" class="btn ghost" data-act="duplicateTx">${t('Duplicar')}</button>` : ''}
      <span class="spacer"></span>
      ${isNew ? `<button type="button" class="btn" data-act="saveAgain">${t('Salvar e novo')}</button>` : ''}
      <button type="submit" class="btn primary">${t('Salvar')}</button>
    </div>
  </form>`, {
    onMount: (m) => {
      const f = m.querySelector('form');
      fillCategories(f, tr.categoryId);
      if (tr.type !== 'transfer' && isSplit(tr)) splitOpen(f, txParts(tr));
      updateFx(f);
      if (cur !== base()) fillFxForDate(f);
      updateXfer(f);
      f._place = tr.place || null;
      updatePlace(f);
      if (isNew) setTimeout(() => f.amount.focus(), 50);
    },
  });
}

// ---- Cidade do lançamento ----
// f._place guarda o lugar escolhido ({ city, region, country, lat, lon, src } ou { online: true }).
const ccOfCurrency = { BRL: 'BR', USD: 'US' };
function placeField(tr, cur) {
  const cc = tr.place?.country || ccOfCurrency[cur] || usedPlaces(store.list('transactions'))[0]?.country || 'US';
  const used = [...new Set(['US', 'BR', cc, ...usedPlaces(store.list('transactions')).map((p) => p.country)].filter(Boolean))];
  return `<div class="field place-field"><span class="flabel">${t('Cidade')}</span>
      <div class="place-row"><input name="city" value="${esc(placeLabel(tr.place))}" placeholder="${t('onde foi a compra')}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">
        <select name="placeCc" aria-label="${t('País')}" data-changed="">${used.map((c) => `<option value="${c}" ${c === cc ? 'selected' : ''}>${countryFlag(c)} ${esc(ccName(c))}</option>`).join('')}<option value="+">${t('Outro país…')}</option></select></div>
      <div class="chips place-sug"></div>
      <label class="check small"><input type="checkbox" name="online" ${tr.place?.online ? 'checked' : ''}> <span>🌐 ${t('Comprado pela internet')}</span></label>
      <label class="check small place-same" hidden><input type="checkbox" name="placeSame"> <span></span></label>
      <small class="place-hint muted"></small></div>`;
}
/** Lançamentos com a mesma descrição e sem cidade confirmada, diferente da escolhida (para preencher de uma vez). */
function sameUnconfirmed(desc, type, id, place) {
  const k = normDesc(desc);
  return k && place?.city ? store.list('transactions').filter((x) => x.id !== id && x.type === type && (!x.place || x.place.src === 'guess') && placeKey(x.place) !== placeKey(place) && normDesc(x.desc) === k) : [];
}
/** Lugar do último lançamento com a mesma descrição. */
function placeOfDesc(desc) {
  const k = normDesc(desc);
  if (!k) return null;
  return store.list('transactions').filter((x) => x.place?.city && normDesc(x.desc) === k).sort((a, b) => b.date.localeCompare(a.date))[0]?.place || null;
}
const placeChip = (p) => `<button type="button" class="chip" data-act="pickPlace" data-p="${esc(JSON.stringify(p))}">${p.online ? `🌐 ${p.city ? 'Online · ' : ''}` : ''}${esc(placeLabel(p))}${p.city ? ` ${countryFlag(p.country)}` : ''}</button>`;
const bare = (p) => (p.city ? { ...pickPlace(p), ...(p.online ? { online: true } : {}) } : { online: true });
/** Redesenha sugestões, aviso e "aplicar também" conforme o que está escolhido. */
function updatePlace(f) {
  const box = f.querySelector('.place-field');
  if (!box) return;
  const p = f._place;
  const sug = box.querySelector('.place-sug'), hint = box.querySelector('.place-hint'), same = box.querySelector('.place-same');
  const typed = f.city.value.trim();
  f.placeCc.hidden = !!p?.online && !p.city;
  if (p?.country && f.placeCc.value !== p.country) setCc(f, p.country);
  let chips = [];
  if (!p && !typed) {
    const last = placeOfDesc(f.desc.value);
    const all = store.list('transactions');
    chips = [last, ...(f.online.checked || last?.online ? [] : [onlineCity(all, f.currency?.value)]), ...usedPlaces(all).slice(0, 4)].filter(Boolean)
      .filter((x, i, a) => a.findIndex((y) => placeKey(y) === placeKey(x) && !y.online === !x.online) === i).slice(0, 6);
  }
  sug.innerHTML = chips.map((x) => placeChip(bare(x))).join('');
  hint.innerHTML = !p ? '' : p.src === 'guess' ? `${p.weak ? t('Palpite fraco') : t('Sugestão')}${p.why ? `: ${esc(p.why)}` : ''}. ${p.city ? `<button type="button" class="link small" data-act="placeKeep">${t('Confirmar cidade')}</button>` : ''}`
    : p.online && !p.city ? t('Falta a cidade de referência: a de entrega, ou onde vocês estavam.')
    : p.city && p.lat == null ? t('Não achei esta cidade na lista: ela conta no país, sem ponto no mapa.') : '';
  const n = p && f._placeTouched ? sameUnconfirmed(f.desc.value, f.type.value, f.dataset.id, p).length : 0;
  same.hidden = !n;
  if (f.dataset.form === 'placeGroup') same.hidden = true;
  if (n) same.querySelector('span').textContent = plural(n, 'usar também em {n} lançamento igual ainda não confirmado', 'usar também em {n} lançamentos iguais ainda não confirmados');
  else f.placeSame.checked = false;
}
function setCc(f, cc) {
  const s = f.placeCc;
  if (![...s.options].some((o) => o.value === cc)) s.insertAdjacentHTML('afterbegin', `<option value="${esc(cc)}">${countryFlag(cc)} ${esc(ccName(cc))}</option>`);
  s.value = cc;
}
function setPlace(f, p, { touched = true } = {}) {
  f._place = p;
  f._placeTouched = touched;
  f.city.value = p?.city ? placeLabel(p) : '';
  if (p) f.online.checked = !!p.online;
  updatePlace(f);
}
/** Busca enquanto digita: as cidades já usadas, as do país escolhido e as grandes do mundo. */
async function searchPlace(f) {
  const q = f.city.value.trim();
  const sug = f.querySelector('.place-sug');
  f._place = null;
  f._placeTouched = true;
  if (!q) { updatePlace(f); return; }
  const used = usedPlaces(store.list('transactions'));
  const cc = f.placeCc.value;
  const show = (lists) => {
    if (f.city.value.trim() !== q || f._place) return;
    const hits = searchCities(q, { used, ...lists });
    sug.innerHTML = [...hits.map((c) => pickPlace(c)), ...(/^on/i.test(q) ? [bare(onlineCity(store.list('transactions'), f.currency?.value))] : [])].map(placeChip).join('');
  };
  updatePlace(f);
  show({});
  const [cities, top] = await Promise.all([citiesOf(cc).catch(() => []), topCities().catch(() => [])]);
  if (f.placeCc.value === cc) f._cities = { cc, cities };
  show({ cities, top });
}
/** "Outro país…": troca a lista curta pela completa, em ordem alfabética. */
function allCountries(sel) {
  const codes = [];
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const a of A) for (const b of A) { const c = a + b; const n = ccName(c); if (n !== c && !/^(EU|EZ|UN|QO|XA|XB|AC|CP|DG|EA|IC|TA|ZZ|AN|BU|CS|DD|DY|FX|HV|NH|NT|RH|SU|TP|UK|VD|YD|YU|ZR|CQ|CT|FQ|JT|MI|NQ|PC|PU|PZ|WK)$/.test(c)) codes.push([c, n]); }
  codes.sort((a, b) => a[1].localeCompare(b[1], lang()));
  sel.innerHTML = `<option value="">${t('Escolha o país')}</option>${codes.map(([c, n]) => `<option value="${c}">${countryFlag(c)} ${esc(n)}</option>`).join('')}`;
  sel.value = '';
  sel.focus();
}
function readPlace(f) {
  const txt = f.city.value.trim();
  const online = f.online.checked;
  let p = f._place;
  if (!p && /^online$/i.test(txt)) return { ...onlineCity(store.list('transactions'), f.currency?.value), src: 'user' };
  if (!p && txt) {
    const cc = f.placeCc.value === '+' ? '' : f.placeCc.value;
    p = resolveTyped(txt, cc, { used: usedPlaces(store.list('transactions')), cities: f._cities?.cc === cc ? f._cities.cities : [] });
  }
  if (!p) return online ? { online: true, src: 'user' } : null;
  if (!!p.online === online) return p;
  const { online: _, ...rest } = confirmPlace(p); // marcou ou desmarcou "pela internet"
  return online ? { ...rest, online: true } : rest.city || rest.country ? rest : null;
}

/** Opções de destino de uma poupança: investimentos por saldo e contas bancárias (não cartões). */
function destOptions(selected, excludeAcc = '') {
  const invs = store.list('investments').filter((i) => i.mode !== 'units' && (!i.archived || i.id === selected)).sort((a, b) => a.name.localeCompare(b.name));
  const accs = store.list('accounts').filter((a) => a.kind !== 'card' && a.id !== excludeAcc).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const opt = (id, label) => `<option value="${id}" ${id === selected ? 'selected' : ''}>${esc(label)}</option>`;
  return `<option value="" ${!selected ? 'selected' : ''}>${t('Fora do app (não acompanho o saldo)')}</option>`
    + (invs.length ? `<optgroup label="${t('Investimentos')}">${invs.map((i) => opt(i.id, i.name)).join('')}</optgroup>` : '')
    + (accs.length ? `<optgroup label="${t('Contas')}">${accs.map((a) => opt(a.id, a.name)).join('')}</optgroup>` : '');
}
const destName = (id) => store.get('investments', id)?.name || store.get('accounts', id)?.name || '';

/** Lançamento de poupança: mostra "Para onde foi" (padrão da categoria, até a pessoa escolher outro). */
function updateDest(f) {
  const box = f.querySelector('.dest-field');
  if (!box) return;
  const c = store.get('categories', f.categoryId.value);
  const show = f.type.value === 'expense' && !!c?.savings;
  box.hidden = !show;
  if (show && !f.destId.dataset.touched) f.destId.value = c.destId || '';
}

function fillCategories(f, selected) {
  const type = f.type.value;
  const sel = f.categoryId;
  sel.innerHTML = `<option value="">${t('Categoria…')}</option>` + groupsOf(type).map((g) => `<optgroup label="${esc(groupName(g))}">${
    categoriesSorted(type).filter((c) => c.group === g).map((c) => `<option value="${c.id}">${esc(c.icon)} ${esc(cname(c))}</option>`).join('')}</optgroup>`).join('');
  if (selected && store.get('categories', selected)?.type === type) sel.value = selected;
  let quick = recentCategories(type, 8);
  if (quick.length < 8) for (const c of categoriesSorted(type)) { if (quick.length >= 8) break; if (!quick.includes(c.id)) quick.push(c.id); }
  if (sel.value && !quick.includes(sel.value)) quick = [sel.value, ...quick.slice(0, 7)];
  f.querySelector('.chips.quick').innerHTML = quick.map((id) => {
    const c = cat(id);
    return `<button type="button" class="chip ${sel.value === id ? 'on' : ''}" data-act="pickCat" data-id="${id}">${esc(c.icon)} ${esc(cname(c))}</button>`;
  }).join('');
  showCatHint(f);
}
function showCatHint(f) {
  const el = f.querySelector('.cat-hint');
  if (!el) return;
  const c = store.get('categories', f.categoryId.value);
  el.textContent = c ? catHint(c) : '';
  updateDest(f);
}

// ---- Dividir um lançamento entre categorias ----
// Só categorias de receita ou despesa comuns (poupança fica fora: o valor iria para um destino).
const splitCats = (type) => categoriesSorted(type).filter((c) => !c.savings);
function splitRowHtml(type, part = {}) {
  const opts = groupsOf(type).map((g) => {
    const cs = splitCats(type).filter((c) => c.group === g);
    return cs.length ? `<optgroup label="${esc(groupName(g))}">${cs.map((c) => `<option value="${c.id}" ${c.id === part.categoryId ? 'selected' : ''}>${esc(c.icon)} ${esc(cname(c))}</option>`).join('')}</optgroup>` : '';
  }).join('');
  return `<div class="split-row">
    <select class="sp-cat" aria-label="${t('Categoria')}"><option value="">${t('Categoria…')}</option>${opts}</select>
    <input class="sp-amt" inputmode="decimal" placeholder="0.00" value="${part.amount != null && part.amount !== '' ? Number(part.amount).toFixed(2) : ''}" autocomplete="off" aria-label="${t('Valor')}">
    <button type="button" class="btn ghost sm sp-del" data-act="splitDel" aria-label="${t('Remover')}">×</button></div>`;
}
const SPLIT_HIDE = ['.chips.quick', 'select[name=categoryId]', '.cat-hint', '.split-start'];
const splitOn = (f) => !!f.querySelector('.split-box') && !f.querySelector('.split-box').hidden;
function splitOpen(f, parts) {
  const box = f.querySelector('.split-box');
  if (!box) return;
  box.querySelector('.split-rows').innerHTML = parts.map((x) => splitRowHtml(f.type.value, x)).join('');
  box.hidden = false;
  for (const sel of SPLIT_HIDE) { const el = f.querySelector(sel); if (el) el.hidden = true; }
  f.querySelector('.dest-field').hidden = true;
  updateSplit(f);
}
function splitClose(f) {
  const box = f.querySelector('.split-box');
  if (!box) return;
  box.hidden = true;
  box.querySelector('.split-rows').innerHTML = '';
  for (const sel of SPLIT_HIDE) { const el = f.querySelector(sel); if (el) el.hidden = false; }
  showCatHint(f);
}
function splitRows(f) {
  return $$('.split-row', f).map((r) => ({ categoryId: r.querySelector('.sp-cat').value, raw: r.querySelector('.sp-amt').value.trim(), el: r }));
}
/** Mostra quanto falta distribuir; o valor em branco (se houver um só) fica com o restante. */
function updateSplit(f) {
  if (!splitOn(f)) return;
  const total = round2(Math.abs(parseAmount(f.amount.value)) || 0);
  const cur = f.currency.value;
  const rows = splitRows(f);
  const typed = rows.filter((r) => r.raw);
  const sum = round2(typed.reduce((a, r) => a + (Math.abs(parseAmount(r.raw)) || 0), 0));
  const rest = round2(total - sum);
  const blanks = rows.filter((r) => !r.raw);
  for (const r of rows) r.el.querySelector('.sp-amt').placeholder = !r.raw && blanks.length === 1 && rest > 0 ? rest.toFixed(2) : '0.00';
  const st = f.querySelector('.split-status');
  st.classList.remove('neg', 'pos');
  if (!total) { st.textContent = t('Informe o valor total'); return; }
  if (blanks.length === 1 && rest > 0) { st.textContent = t('{v} fica na parte em branco', { v: fmc(rest, cur) }); st.classList.add('pos'); return; }
  if (Math.abs(rest) < 0.005) { st.textContent = t('A soma confere com o total'); st.classList.add('pos'); return; }
  st.textContent = rest > 0 ? t('Falta distribuir {v}', { v: fmc(rest, cur) }) : t('As partes passam do total em {v}', { v: fmc(-rest, cur) });
  st.classList.add('neg');
}
/** Lê as partes do formulário. Devolve { splits, categoryId } ou { error }. */
function readSplit(f, total) {
  const rows = splitRows(f).filter((r) => r.categoryId || r.raw);
  const blanks = rows.filter((r) => !r.raw);
  if (blanks.length > 1) return { error: t('Informe o valor de cada parte (só uma pode ficar em branco)') };
  const typedSum = round2(rows.filter((r) => r.raw).reduce((a, r) => a + (Math.abs(parseAmount(r.raw)) || 0), 0));
  const parts = rows.map((r) => ({ categoryId: r.categoryId, amount: r.raw ? round2(Math.abs(parseAmount(r.raw)) || 0) : round2(total - typedSum) }));
  const out = normalizeSplits(parts, total);
  if (out.error === 'sum') return { error: t('As partes somam {s}; o total é {v}', { s: fmc(out.sum, f.currency.value), v: fmc(total, f.currency.value) }) };
  if (out.error) return { error: t('Cada parte precisa de categoria e valor') };
  return out;
}

function updateFx(f) {
  const cur = f.currency.value;
  const row = f.querySelector('.fx-row');
  row.hidden = cur === base();
  if (row.hidden) return;
  const r = parseAmount(f.fx.value) || rateFor(cur);
  const a = parseAmount(f.amount.value);
  row.querySelector('.fx-preview').textContent = Number.isFinite(a) && a ? `≈ ${fm(a / r)}` : '';
  const lbl = row.querySelector('.fx-cur');
  if (lbl) lbl.textContent = cur;
}

function saveTx(f, again) {
  const amount = round2(Math.abs(parseAmount(f.amount.value)));
  if (!amount) { toast(t('Informe o valor'), 'err'); f.amount.focus(); return; }
  const isTransfer = f.type.value === 'transfer';
  const split = !isTransfer && splitOn(f) ? readSplit(f, amount) : null;
  if (split?.error) { toast(split.error, 'err'); return; }
  if (!isTransfer && !split && !f.categoryId.value) { toast(t('Escolha a categoria'), 'err'); return; }
  if (isTransfer && !f.accountId.value && f.fromOut.value !== '1') { toast(t('Escolha a conta de origem'), 'err'); return; }
  if (isTransfer && !f.accountId.value && !f.toAccountId.value) { toast(t('Uma das duas contas precisa ser do app'), 'err'); return; }
  const currency = f.currency.value;
  const rec = {
    id: f.dataset.id || undefined,
    type: f.type.value,
    amount, currency,
    fx: currency === base() ? 1 : (parseAmount(f.fx.value) || rateFor(currency)),
    desc: f.desc.value.trim(),
    categoryId: isTransfer ? '' : split ? split.categoryId : f.categoryId.value,
    splits: split?.splits || null,
    toAccountId: isTransfer ? f.toAccountId.value : '',
    date: f.date.value || todayISO(),
    accountId: f.accountId.value,
    notes: f.notes.value.trim(),
    taxTag: f.taxTag?.value || null,
  };
  const destBox = f.querySelector('.dest-field');
  rec.destId = destBox && !destBox.hidden && !rec.splits ? f.destId.value : null;
  const toAmount = round2(Math.abs(parseAmount(f.toAmount?.value) || 0));
  if (isTransfer && f.toCurrency?.value && toAmount) {
    Object.assign(rec, { toAmount, toCurrency: f.toCurrency.value, toFx: f._toFxValue || (f.toCurrency.value === base() ? 1 : rateFor(f.toCurrency.value)) });
  } else Object.assign(rec, { toAmount: null, toCurrency: null, toFx: null });
  if (f.dataset.rec) rec.recurringId = f.dataset.rec;
  if (!f.dataset.id) rec.createdBy = store.device.me;
  else rec.updatedBy = store.device.me;
  rec.id = rec.id || uid();
  const prevTx = f.dataset.id ? store.get('transactions', f.dataset.id) : null;
  if (f._receipt) {
    const path = prevTx?.receipt?.path || receiptPath(rec.id, rec.date);
    rec.receipt = { path, size: f._receipt.size, at: Date.now() };
    receiptUrls.delete(path);
    pendingPut(path, f._receipt).then(flushReceipts).catch((e) => { console.warn(e); toast(t('Não foi possível guardar a foto neste aparelho'), 'err'); });
  } else if (f._removeReceipt && prevTx?.receipt?.path) {
    rec.receipt = null;
    deleteReceiptFile(prevTx.receipt.path);
  }
  if (rec.accountId && store.device.lastAccount !== rec.accountId) { store.device.lastAccount = rec.accountId; store.saveDevice(); }
  const place = readPlace(f);
  if (place || prevTx?.place) rec.place = place;
  const spread = place && f.placeSame?.checked ? sameUnconfirmed(rec.desc, rec.type, rec.id, place).map((x) => ({ id: x.id, place: confirmPlace(place), updatedBy: store.device.me })) : [];
  const label = `${f.dataset.id ? t('Editou') : t('Lançou')} ${rec.desc || (isTransfer ? t('Transferência') : cname(cat(rec.categoryId)))} ${fmc(amount, currency)}`;
  store.upsert('transactions', rec, label);
  if (spread.length) store.upsertMany('transactions', spread, t('Cidade {c} em {n} lançamentos iguais', { c: placeLabel(place), n: spread.length }));
  syncXferCosts(rec, { fees: Math.abs(parseAmount(f.fees?.value) || 0), fxCost: !!f.fxCost?.checked });
  if (monthOf(rec.date) !== S.month && !f.dataset.id) S.month = monthOf(rec.date);
  toast(f.dataset.id ? t('Lançamento atualizado') : t('Lançamento salvo'));
  if (again) openTx({ type: rec.type, date: rec.date, accountId: rec.accountId, currency: rec.currency });
  else closeModal();
}

// ---------- Conta fixa ----------
function openRecurring(id) {
  const r = id ? store.get('recurring', id) : { type: 'expense', day: 1, currency: base(), personId: 'fam', active: true, startMonth: currentMonth() };
  const accounts = store.list('accounts');
  openModal(`
  <form data-form="recurring" class="form" data-id="${r.id || ''}">
    ${modalHead(id ? t('Editar conta fixa') : t('Nova conta fixa'))}
    ${typeSeg(r.type)}
    <label>${t('Descrição')}<input name="desc" value="${esc(r.desc || '')}" placeholder="${t('ex.: Aluguel, Escola, Eversource')}" required></label>
    <div class="amount-row">
      ${curSelect('currency', r.currency || base())}
      <input name="amount" class="amount" inputmode="decimal" value="${r.amount ?? ''}" placeholder="0.00" required>
    </div>
    <label class="check"><input type="checkbox" name="variable" ${r.variable ? 'checked' : ''}> ${t('Valor variável (confirmar o valor a cada mês)')}</label>
    <div class="cat-pick"><div class="chips quick"></div><select name="categoryId" required></select><small class="cat-hint muted"></small></div>
    <label>${t('Dia do mês')}<input type="number" inputmode="numeric" name="day" min="1" max="31" value="${r.day || 1}" required></label>
    <label>${t('Conta / cartão')}<select name="accountId"><option value="">—</option>${accounts.map((a) => `<option value="${a.id}" ${r.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
    <div class="row2">
      <label>${t('A partir de')}<input type="month" name="startMonth" value="${r.startMonth || currentMonth()}"></label>
      <label>${t('Até (opcional)')}<input type="month" name="endMonth" value="${r.endMonth || ''}"></label>
    </div>
    <label class="check"><input type="checkbox" name="active" ${r.active !== false ? 'checked' : ''}> ${t('Ativa')}</label>
    <div class="modal-actions">
      ${id ? `<button type="button" class="btn ghost danger" data-act="deleteRecurring">${t('Excluir')}</button>` : ''}
      <span class="spacer"></span><button type="submit" class="btn primary">${t('Salvar')}</button>
    </div>
  </form>`, { onMount: (m) => fillCategories(m.querySelector('form'), r.categoryId) });
}

function postRecurring(rec, mk = S.month) {
  const day = Math.min(rec.day || 1, daysInMonth(mk));
  const tx = {
    type: rec.type || 'expense', amount: rec.amount, currency: rec.currency || base(),
    fx: (rec.currency || base()) === base() ? 1 : rateFor(rec.currency), desc: rec.desc,
    categoryId: rec.categoryId, accountId: rec.accountId || '',
    date: `${mk}-${pad(day)}`, recurringId: rec.id, notes: '', createdBy: store.device.me,
  };
  if (rec.variable) { openTx(tx); return false; }
  store.upsert('transactions', tx, `${t('Lançou')} ${rec.desc} ${fmc(rec.amount, tx.currency)}`);
  return true;
}

// ---------- Metas ----------
function openGoal(id) {
  const g = id ? store.get('goals', id) : { icon: '🔑', current: 0 };
  openModal(`<form data-form="goal" class="form" data-id="${g.id || ''}">
    ${modalHead(id ? t('Editar meta') : t('Nova meta'))}
    <div class="row2 icon-name"><label>${t('Ícone')}<input name="icon" value="${esc(g.icon || '')}" maxlength="4"></label>
      <label>${t('Nome')}<input name="name" value="${esc(g.name || '')}" placeholder="${t('ex.: Entrada da casa')}" required></label></div>
    <div class="row2">
      <label>${t('Valor alvo ({c})', { c: base() })}<input name="target" inputmode="decimal" value="${g.target ?? ''}" required></label>
      <label>${t('Já guardado ({c})', { c: base() })}<input name="current" inputmode="decimal" value="${id ? goalCurrent(g) : 0}"></label>
    </div>
    <label>${t('Somar sozinha os lançamentos de')}<select name="catId"><option value="">${t('— atualizo à mão —')}</option>
      ${store.list('categories').filter((c) => c.savings).map((c) => `<option value="${c.id}" ${g.catId === c.id ? 'selected' : ''}>${esc(c.icon)} ${esc(cname(c))}</option>`).join('')}</select></label>
    <label>${t('Prazo')}<input type="month" name="deadline" value="${g.deadline || ''}"></label>
    <label>${t('Observações')}<input name="notes" value="${esc(g.notes || '')}"></label>
    <div class="modal-actions">${id ? `<button type="button" class="btn ghost danger" data-act="deleteGoal">${t('Excluir')}</button>` : ''}
      <span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`);
}

function openGoalAdd(id) {
  const g = store.get('goals', id);
  openModal(`<form data-form="goalAdd" class="form" data-id="${id}">
    ${modalHead(`${esc(g.icon || '')} ${esc(g.name)}`)}
    <p>${t('Saldo atual:')} <b>${fm(goalCurrent(g))}</b></p>
    <div class="seg small">
      <label class="on"><input type="radio" name="mode" value="add" checked>${t('Somar aporte')}</label>
      <label><input type="radio" name="mode" value="set">${t('Informar novo saldo')}</label></div>
    <label>${t('Valor ({c})', { c: base() })}<input name="value" inputmode="decimal" required autofocus></label>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`);
}

// ---------- Investimentos ----------
const fmtQty = (q) => new Intl.NumberFormat(store.device.numberLocale, { maximumFractionDigits: 8 }).format(Number(q) || 0);
const MARKET_LABEL = {
  US: 'Ações, ETFs e fundos dos EUA (Nasdaq)', B3: 'Ações, FIIs, ETFs e BDRs na B3', TD: 'Tesouro Direto',
  FUND: 'Fundos no Brasil (CVM, pelo CNPJ)', CRYPTO: 'Cripto (CoinGecko)', MANUAL: 'Outro (preço informado por você)',
};
const MARKET_HINT = {
  US: 'ex.: AAPL, VOO, VTSAX, BRK.B', B3: 'ex.: PETR4, BOVA11, HGLG11, IVVB11', TD: 'ex.: Tesouro IPCA+ 2035',
  FUND: 'CNPJ do fundo, ex.: 00.017.024/0001-53', CRYPTO: 'id da CoinGecko, ex.: bitcoin, ethereum', MANUAL: 'opcional',
};

function openInvestment(id) {
  const inv = id ? store.get('investments', id) : { class: 'stocks', currency: base(), icon: '', mode: 'units', market: 'US' };
  const mode = inv.mode || 'balance';
  const tdList = store.device.quotesInfo?.available?.TD || [];
  openModal(`<form data-form="investment" class="form" data-id="${inv.id || ''}">
    ${modalHead(id ? t('Editar investimento') : t('Novo investimento'))}
    <div class="seg small kind-seg mode-seg">
      <label class="${mode === 'units' ? 'on' : ''}"><input type="radio" name="mode" value="units" ${mode === 'units' ? 'checked' : ''} ${id ? 'disabled' : ''}>${t('Quantidade × preço')}</label>
      <label class="${mode === 'balance' ? 'on' : ''}"><input type="radio" name="mode" value="balance" ${mode === 'balance' ? 'checked' : ''} ${id ? 'disabled' : ''}>${t('Só o saldo')}</label>
    </div>
    <small class="muted">${t('Quantidade × preço: ações, ETFs, FIIs, Tesouro, fundos, cripto — o valor é atualizado pelas cotações. Só o saldo: previdência, 401(k), conta remunerada — você informa o saldo.')}</small>
    <div class="units-fields" ${mode === 'units' ? '' : 'hidden'}>
      <div class="row2">
        <label>${t('Mercado / fonte da cotação')}<select name="market">${MARKETS.map((k) => `<option value="${k}" ${inv.market === k ? 'selected' : ''}>${t(MARKET_LABEL[k])}</option>`).join('')}</select></label>
        <label>${t('Código')}<input name="symbol" value="${esc(inv.symbol || '')}" placeholder="${t(MARKET_HINT[inv.market || 'US'])}" list="td-list" autocapitalize="characters" autocomplete="off"></label>
      </div>
      <datalist id="td-list">${tdList.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
    </div>
    <div class="row2 icon-name"><label>${t('Ícone')}<input name="icon" value="${esc(inv.icon || '')}" placeholder="${t('auto')}" maxlength="4"></label>
      <label>${t('Nome')}<input name="name" value="${esc(inv.name || '')}" placeholder="${t('ex.: 401(k), Tesouro IPCA, Corretora')}" required></label></div>
    <label>${t('Instituição')}<input name="institution" value="${esc(inv.institution || '')}" placeholder="${t('ex.: Fidelity, XP, Itaú')}"></label>
    <div class="row2">
      <label>${t('Classe')}<select name="class">${INV_CLASSES.map((k) => `<option value="${k}" ${inv.class === k ? 'selected' : ''}>${esc(className(k))}</option>`).join('')}</select></label>
      <label>${t('Moeda')}${curSelect('currency', inv.currency || base())}</label>
    </div>
    ${!id ? `<div class="units-fields" ${mode === 'units' ? '' : 'hidden'}>
      <div class="row3">
        <label>${t('Quantidade')}<input name="qty" inputmode="decimal" placeholder="0"></label>
        <label>${t('Preço médio de compra')}<input name="avg" inputmode="decimal" placeholder="0.00"></label>
        <label>${t('Data da compra')}<input type="date" name="pdate" value="${todayISO()}"></label>
      </div>
      <small class="muted">${t('Quantidade e preço médio que você já tem, com a data da compra (pode ser no passado). Depois registre novas compras e vendas no próprio investimento — todas as datas podem ser editadas no histórico.')}</small>
    </div>
    <div class="balance-fields" ${mode === 'balance' ? '' : 'hidden'}><div class="row2">
      <label>${t('Saldo atual')}<input name="value" inputmode="decimal" placeholder="0.00"></label>
      <label>${t('Data do saldo')}<input type="date" name="date" value="${todayISO()}"></label></div></div>` : ''}
    <label>${t('Observações')}<input name="notes" value="${esc(inv.notes || '')}" placeholder="${t('opcional')}"></label>
    <div class="modal-actions">${id ? `<button type="button" class="btn ghost danger" data-act="deleteInvestment">${t('Excluir')}</button>` : ''}
      <span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`);
}

function openInvDetail(id) {
  const inv = store.get('investments', id);
  if (!inv) return;
  const st = invStats(inv);
  const units = inv.mode === 'units';
  const pos = units ? unitsTimeline(inv) : null;
  const es = units ? pos.points : invTimeline(inv);
  const head = units ? `
    <div class="inv-head four">
      <div><span>${t('Quantidade')}</span><b>${fmtQty(pos.qty)}</b><small>${t('preço médio {v}', { v: fmc(pos.qty ? pos.cost / pos.qty : 0, inv.currency) })}</small></div>
      <div><span>${t('Cotação')}</span><b>${fmc(pos.price || 0, inv.currency)}</b><small>${pos.priceDate ? `${shortDate(pos.priceDate)}${pos.priceSource ? ` · ${esc(pos.priceSource)}` : ''}` : '—'}</small></div>
      <div><span>${t('Valor de mercado')}</span><b class="amt-line">${flag(inv.currency)}${fmc(st.value, inv.currency)}</b>${inv.currency !== base() ? `<small>${fm(toBase(st.value, inv.currency))}</small>` : `<small>${t('custo {v}', { v: fmc(pos.cost, inv.currency) })}</small>`}</div>
      <div><span>${t('Ganho não realizado')}</span><b class="${st.value - pos.cost < 0 ? 'neg' : 'pos'}">${st.value - pos.cost >= 0 ? '+' : ''}${fmc(st.value - pos.cost, inv.currency)}</b><small>${pos.cost ? pct((st.value - pos.cost) / pos.cost, 1) : '—'}${pos.realized ? ` · ${t('lucro realizado {v}', { v: fmc(pos.realized, inv.currency) })}` : ''}</small></div>
    </div>
    <p class="muted small">${t('Rendimento no ano')}: <b class="${st.ytdGain < 0 ? 'neg' : 'pos'}">${st.ytdGain >= 0 ? '+' : ''}${fmc(st.ytdGain, inv.currency)}</b> (${Number.isFinite(st.ytdPct) ? pct(st.ytdPct, 1) : '—'}) · ${t('Aportes líquidos no ano')}: ${fmc(st.ytdFlows, inv.currency)}</p>`
    : `<div class="inv-head">
      <div><span>${t('Saldo')}</span><b class="amt-line">${flag(inv.currency)}${fmc(st.value, inv.currency)}</b>${inv.currency !== base() ? `<small>≈ ${fm(toBase(st.value, inv.currency))}</small>` : ''}</div>
      <div><span>${t('Rendimento no ano')}</span><b class="${st.ytdGain < 0 ? 'neg' : 'pos'}">${st.ytdGain >= 0 ? '+' : ''}${fmc(st.ytdGain, inv.currency)}</b><small>${Number.isFinite(st.ytdPct) ? pct(st.ytdPct, 1) : '—'}</small></div>
      <div><span>${t('Aportes líquidos no ano')}</span><b>${fmc(st.ytdFlows, inv.currency)}</b></div>
    </div>`;
  const rows = es.slice().reverse().map((e) => {
    const i = es.indexOf(e);
    const res = i > 0 ? round2(e.value - es[i - 1].value - (Number(e.flow) || 0)) : null;
    const what = !units ? '' : e.kind === 'trade'
      ? `${e.side === 'sell' ? t('Venda') : t('Compra')} ${fmtQty(e.qty)} × ${fmc(e.price, inv.currency)}${e.fees ? ` (+${fmc(e.fees, inv.currency)})` : ''}`
      : `${t('Cotação')} ${fmc(e.price, inv.currency)}${e.source ? ` <small class="muted">${esc(e.source)}</small>` : ''}`;
    return `<tr><td class="nowrap">${shortDate(e.date)}</td>${units ? `<td>${what}</td>` : ''}<td class="r nowrap">${fmc(e.value, inv.currency)}</td>
      <td class="r nowrap">${e.flow ? (e.flow > 0 ? '+' : '') + fmc(e.flow, inv.currency) : ''}</td>
      <td class="r nowrap ${res < 0 ? 'neg' : res > 0 ? 'pos' : ''}">${res != null ? (res > 0 ? '+' : '') + fmc(res, inv.currency) : '—'}</td>
      <td class="nowrap">${e.virtual
        ? `<button class="icon-btn xs edit" data-act="editTx" data-id="${e.txId}" aria-label="${t('Abrir lançamento')}" title="${esc(`${t('Aporte lançado')}: ${e.note}`)}">↗</button>`
        : `<button class="icon-btn xs edit" data-act="invEditEntry" data-id="${e.id}" data-inv="${id}" aria-label="${t('Editar')}" title="${t('Editar')}">✎</button><button class="icon-btn xs" data-act="invDelEntry" data-id="${e.id}" data-inv="${id}" aria-label="${t('Excluir')}" title="${t('Excluir')}">✕</button>`}</td></tr>`;
  }).join('');
  openModal(`<div class="form">
    ${modalHead(`${esc(invIcon(inv))} ${esc(inv.name)}`)}
    <p class="muted small amt-line">${flag(inv.currency)}${[inv.currency, units && inv.symbol ? `${inv.symbol} · ${t(MARKET_LABEL[inv.market] || '')}` : '', inv.institution, className(inv.class || 'other')].filter(Boolean).map(esc).join(' · ')}</p>
    ${head}
    <div class="row">
      ${units ? `<button class="btn primary" data-act="invTrade" data-id="${id}" data-side="buy">${t('Comprar')}</button>
        <button class="btn" data-act="invTrade" data-id="${id}" data-side="sell" ${pos.qty > 0 ? '' : 'disabled'}>${t('Vender')}</button>
        <button class="btn ghost" data-act="invPrice" data-id="${id}">${t('Informar cotação')}</button>`
      : `<button class="btn primary" data-act="invUpdate" data-id="${id}">${t('Atualizar saldo')}</button>`}
      <button class="btn ghost" data-act="editInvestment" data-id="${id}">${t('Editar')}</button>
      ${inv.archived ? `<button class="btn ghost" data-act="invReopen" data-id="${id}">${t('Reativar')}</button>`
        : `<button class="btn ghost" data-act="invArchive" data-id="${id}">${t('Encerrar (resgatei tudo)')}</button>`}
    </div>
    <h3 class="mini">${t('Histórico')}</h3>
    ${es.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>${t('Data')}</th>${units ? `<th>${t('Movimento')}</th>` : ''}<th class="r">${units ? t('Posição') : t('Saldo')}</th><th class="r">${t('Aporte/resgate')}</th><th class="r">${t('Resultado')}</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : `<p class="empty">${t('Nenhum saldo informado ainda.')}</p>`}
    ${inv.notes ? `<p class="small muted">${esc(inv.notes)}</p>` : ''}
  </div>`, { wide: units });
}

function openTrade(id, side = 'buy', entryId = '') {
  const inv = store.get('investments', id);
  const pos = unitsTimeline(inv);
  const e = entryId ? store.get('invEntries', entryId) : null;
  if (e) side = e.side || 'buy';
  openModal(`<form data-form="trade" class="form" data-id="${id}" data-entry="${esc(entryId)}">
    ${modalHead(`${esc(invIcon(inv))} ${esc(inv.name)}${e ? ` · ${t('editar operação')}` : ''}`)}
    <div class="seg small kind-seg side-seg">
      <label class="${side === 'buy' ? 'on' : ''}"><input type="radio" name="side" value="buy" ${side === 'buy' ? 'checked' : ''}>${t('Compra')}</label>
      <label class="${side === 'sell' ? 'on' : ''}"><input type="radio" name="side" value="sell" ${side === 'sell' ? 'checked' : ''}>${t('Venda')}</label>
    </div>
    <p class="muted small">${t('Posição atual: {q} · preço médio {p}', { q: fmtQty(pos.qty), p: fmc(pos.qty ? pos.cost / pos.qty : 0, inv.currency) })}</p>
    <div class="row3">
      <label>${t('Data')}<input type="date" name="date" value="${e?.date || todayISO()}" required></label>
      <label>${t('Quantidade')}<input name="qty" inputmode="decimal" value="${e ? e.qty : ''}" required autofocus></label>
      <label>${t('Preço por unidade ({c})', { c: inv.currency })}<input name="price" inputmode="decimal" value="${e ? e.price : (pos.price || '')}" required></label>
      <label>${t('Taxas ({c})', { c: inv.currency })}<input name="fees" inputmode="decimal" value="${e?.fees || ''}" placeholder="0"></label>
    </div>
    ${isOpening(e) ? `<small class="muted">${t('Posição inicial: o preço é o seu preço médio (custo), não entra como cotação de mercado.')}</small>` : ''}
    <p class="trade-total"></p>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`, { onMount: (m) => updateTradeTotal(m.querySelector('form')) });
}
function updateTradeTotal(f) {
  const inv = store.get('investments', f.dataset.id);
  const q = parseAmount(f.qty.value) || 0, p = parseAmount(f.price.value) || 0, fees = parseAmount(f.fees.value) || 0;
  const sell = f.side.value === 'sell';
  f.querySelector('.trade-total').innerHTML = q && p ? `${sell ? t('Valor líquido da venda') : t('Total da compra')}: <b>${fmc(sell ? q * p - fees : q * p + fees, inv.currency)}</b>` : '';
}

function openPrice(id, entryId = '') {
  const inv = store.get('investments', id);
  const pos = unitsTimeline(inv);
  const e = entryId ? store.get('invEntries', entryId) : null;
  openModal(`<form data-form="price" class="form" data-id="${id}" data-entry="${esc(entryId)}">
    ${modalHead(`${esc(invIcon(inv))} ${esc(inv.name)}`)}
    <p class="muted small">${inv.market && inv.market !== 'MANUAL' ? t('A cotação é atualizada sozinha pelo robô; use isto só para corrigir ou antecipar.') : t('Informe o preço por unidade na data.')}</p>
    <div class="row2">
      <label>${t('Data')}<input type="date" name="date" value="${e?.date || todayISO()}" required></label>
      <label>${t('Preço por unidade ({c})', { c: inv.currency })}<input name="price" inputmode="decimal" value="${e ? e.price : (pos.price || '')}" required autofocus></label>
    </div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`);
}

function openInvUpdate(id, entryId = '') {
  const inv = store.get('investments', id);
  const st = invStats(inv);
  const e = entryId ? store.get('invEntries', entryId) : null;
  openModal(`<form data-form="invUpdate" class="form" data-id="${id}" data-entry="${esc(entryId)}">
    ${modalHead(`${esc(invIcon(inv))} ${esc(inv.name)}`)}
    <p class="muted small">${st.last ? t('Último saldo: {v} em {d}', { v: fmc(st.value, inv.currency), d: shortDate(st.last.date) }) : t('Primeiro saldo deste investimento.')}</p>
    <div class="row2">
      <label>${t('Data')}<input type="date" name="date" value="${e?.date || todayISO()}" required></label>
      <label>${t('Saldo na data ({c})', { c: inv.currency })}<input name="value" inputmode="decimal" value="${e ? e.value : ''}" required autofocus></label>
    </div>
    <div class="row2">
      <label>${t('Aportes no período')}<input name="inflow" inputmode="decimal" value="${e && e.flow > 0 ? e.flow : ''}" placeholder="0"></label>
      <label>${t('Resgates no período')}<input name="outflow" inputmode="decimal" value="${e && e.flow < 0 ? -e.flow : ''}" placeholder="0"></label>
    </div>
    <small class="muted">${t('Aportes e resgates desde a última atualização — assim o rendimento não confunde dinheiro novo com ganho.')}</small>
    <label>${t('Observações')}<input name="note" value="${esc(e?.note || '')}" placeholder="${t('opcional')}"></label>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`);
}

function openInvClose() {
  const list = store.list('investments').filter((i) => !i.archived && i.mode !== 'units')
    .sort((a, b) => INV_CLASSES.indexOf(a.class) - INV_CLASSES.indexOf(b.class) || a.name.localeCompare(b.name));
  openModal(`<form data-form="invClose" class="form">
    ${modalHead(t('Atualizar todos os saldos'))}
    <p class="muted small">${t('Ideal no fechamento do mês. Preencha só o que mudou; linhas em branco ficam como estão.')}</p>
    <label class="w-date">${t('Data dos saldos')}<input type="date" name="date" value="${todayISO()}" required></label>
    <div class="table-wrap"><table class="tbl close">
      <thead><tr><th>${t('Investimento')}</th><th class="r">${t('Último saldo')}</th><th>${t('Novo saldo')}</th><th>${t('Aporte (+) / resgate (−)')}</th></tr></thead>
      <tbody>${list.map((inv) => {
        const st = invStats(inv);
        return `<tr><td>${esc(inv.icon || '')} ${esc(inv.name)}</td>
          <td class="r nowrap"><span class="amt-line">${flag(inv.currency)}${st.last ? fmc0(st.value, inv.currency) : '—'}</span><br><small class="muted">${st.last ? shortDate(st.last.date) : ''}</small></td>
          <td><input name="v_${inv.id}" inputmode="decimal" aria-label="${t('Novo saldo')} ${esc(inv.name)}"></td>
          <td><input name="f_${inv.id}" inputmode="decimal" placeholder="0"></td></tr>`;
      }).join('')}</tbody></table></div>
    <div class="modal-actions"><span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar saldos')}</button></div>
  </form>`, { wide: true });
}

/** Grava uma atualização de saldo, com o câmbio oficial da data. */
async function fxOn(cur, date) {
  let fx = cur === base() ? 1 : rateFor(cur);
  if (cur !== base()) {
    try { const r = await ratesOn(date); fx = rateFromBRL(r.brlPer, cur, base()) || fx; } catch { /* usa a dos Ajustes */ }
  }
  return fx;
}
async function addInvEntry(inv, { date, value, flow = 0, note = '' }) {
  return { investmentId: inv.id, date, value: round2(value), flow: round2(flow), fx: await fxOn(inv.currency, date), note, createdBy: store.device.me };
}
async function tradeEntry(inv, { date, side, qty, price, fees = 0, note = '', opening = false }) {
  const e = { investmentId: inv.id, kind: 'trade', date, side, qty: Math.abs(qty), price, fees: round2(fees), fx: await fxOn(inv.currency, date), note, createdBy: store.device.me };
  if (opening) e.opening = true;
  return e;
}
const isOpening = (e) => !!e && (e.opening || /^(Posição inicial|Opening position)$/.test(e.note || ''));
const priceEntryId = (invId, date) => `px|${invId}|${date.slice(0, 7)}`;

// ---------- Cotações do robô (prices.json no repositório de dados) ----------
/** Investimentos por quantidade que ainda não têm nenhuma cotação de mercado (só o preço de compra). */
function awaitingQuote() {
  return store.list('investments').filter((i) => i.mode === 'units' && !i.archived && i.market && i.market !== 'MANUAL'
    && !unitsTimeline(i).points.some((x) => x.kind === 'price'));
}
const actionsUrl = () => {
  const sc = store.device.sync;
  return sc?.owner && sc?.repo ? `https://github.com/${encodeURIComponent(sc.owner)}/${encodeURIComponent(sc.repo)}/actions/workflows/cotacoes.yml` : '';
};
// Depois de cadastrar/importar ativos novos, o robô roda sozinho (gatilho de push em financas.json):
// o app volta a ler prices.json algumas vezes até os preços chegarem.
let quoteRetry = null;
function scheduleQuoteRetry() {
  if (quoteRetry || !gh || !awaitingQuote().length) return;
  let n = 0;
  quoteRetry = setInterval(async () => {
    n += 1;
    await loadQuotes({ force: true });
    if (!awaitingQuote().length || n >= 5) { clearInterval(quoteRetry); quoteRetry = null; }
  }, 60_000);
}

async function loadQuotes({ force = false } = {}) {
  if (!gh || !store.ready) return;
  if (!store.list('investments').some((i) => i.mode === 'units' && i.market && i.market !== 'MANUAL')) return;
  if (!force && Date.now() - (store.device.quotesCheckedAt || 0) < 10 * 60e3) return;
  store.device.quotesCheckedAt = Date.now();
  store.saveDevice();
  let file;
  try { file = await gh.read('prices.json'); } catch { return; }
  if (!file) return;
  const p = file.data || {};
  store.device.quotesInfo = { updatedAt: p.updatedAt, errors: p.errors || {}, available: p.available || {} };
  store.saveDevice();
  await applyQuotes(p);
  if (S.view === 'investimentos') scheduleRender('remote');
}

async function applyQuotes(p) {
  const recs = [];
  for (const inv of store.list('investments')) {
    if (inv.mode !== 'units' || inv.archived || !inv.market || inv.market === 'MANUAL') continue;
    const q = p.quotes?.[quoteKey(inv.market, inv.symbol)];
    if (!q?.price || !q.date) continue;
    let price = Number(q.price);
    if (q.prices) price = Number(q.prices[inv.currency]) || price;
    else if (q.currency && q.currency !== inv.currency) continue;
    const pos = unitsTimeline(inv);
    const lastPx = pos.points.filter((x) => x.kind === 'price').pop();
    if (lastPx && (lastPx.date > q.date || (lastPx.date === q.date && Math.abs(lastPx.price - price) < 1e-9))) continue;
    recs.push({ id: priceEntryId(inv.id, q.date), investmentId: inv.id, kind: 'price', date: q.date, price, source: q.source || '', fx: await fxOn(inv.currency, q.date) });
  }
  if (recs.length) store.upsertMany('invEntries', recs, t('Cotações de {n} investimentos', { n: recs.length }));
}

// ---------- Importação de investimentos (CSV padrão ou export da Merrill) ----------
function openInvImport() {
  S.invImp = { step: 1, date: '', institution: '' };
  renderInvImport();
}

function invImpPlan() {
  const st = S.invImp;
  const all = store.list('investments');
  st.plan = st.parsed.rows.map((r) => {
    const institution = r.institution || st.institution;
    if (r.kind === 'units') {
      const market = MARKETS.includes(r.market) ? r.market : 'US';
      const key = quoteKey(market, r.symbol);
      const ex = all.find((i) => i.mode === 'units' && i.market && quoteKey(i.market, i.symbol) === key);
      if (!ex) return { r: { ...r, market, institution }, action: 'create', include: r.qty > 0 };
      const q = unitsTimeline(ex).qty;
      if (Math.abs(q - r.qty) < 1e-6) return { r, ex, action: 'same', include: false };
      return { r: { ...r, market }, ex, action: 'adjust', include: false, note: t('no app: {a} · no arquivo: {b}', { a: fmtQty(q), b: fmtQty(r.qty) }) };
    }
    const ex = all.find((i) => i.mode !== 'units' && ((r.extId && i.extId === r.extId) || similarity(i.name, r.name) >= 0.85));
    const hist = r.history;
    const span = hist ? t('{n} saldos de {a} a {b}', { n: hist.length, a: shortDate(hist[0].date), b: shortDate(hist[hist.length - 1].date) }) : '';
    if (!ex) return { r: { ...r, institution }, action: 'create', include: Number.isFinite(r.balance), note: span };
    if (hist) {
      // Histórico: entra só o que ainda não existe no app (mesma data).
      const have = new Set(invEntriesOf(ex.id).map((e) => e.date));
      const missing = hist.filter((h) => h.date && !have.has(h.date));
      if (!missing.length) return { r, ex, action: 'same', include: false };
      return { r: { ...r, history: missing }, ex, action: 'update', include: true, note: plural(missing.length, '+{n} saldo no histórico', '+{n} saldos no histórico') };
    }
    const last = invTimeline(ex).slice(-1)[0];
    const date = r.date || st.date || todayISO();
    const days = last ? Math.abs(Date.parse(last.date) - Date.parse(date)) / 864e5 : 99;
    if (last && days <= 7 && Math.abs(last.value - r.balance) < 0.005) return { r, ex, action: 'same', include: false };
    return { r, ex, action: 'update', include: Number.isFinite(r.balance), note: last ? t('último saldo {v} em {d}', { v: fmc0(last.value, ex.currency), d: shortDate(last.date) }) : '' };
  });
}

function renderInvImport() {
  const st = S.invImp;
  if (!st) return;
  const ACT = { create: t('Criar'), update: t('Atualizar saldo'), same: t('Já existe — igual'), adjust: t('Ajustar quantidade') };
  let body;
  if (st.step === 1) {
    body = `<p class="muted">${t('Aceita o export de posições da Merrill (Positions, Quantity, Price…) ou a planilha padrão do app (Nome, Código, Mercado, Quantidade, Custo total, Data, Instituição, Classe, Moeda, Saldo). Posições que já existem são ignoradas; contas de saldo ganham o saldo novo.')}</p>
      <div class="row2">
        <label>${t('Data da compra (posições novas)')}<input type="date" data-change="invImpField" data-k="date" value="${st.date}"></label>
        <label>${t('Instituição (se o arquivo não tiver)')}<input data-change="invImpField" data-k="institution" value="${esc(st.institution)}"></label>
      </div>
      <small class="muted">${t('Sem data da compra, as posições novas entram na data do arquivo. Dá para editar depois no histórico de cada investimento.')}</small>
      <label class="btn primary file-btn">${t('Escolher arquivo CSV')}<input type="file" accept=".csv,text/csv,.txt" data-change="invImpFile" hidden></label>`;
  } else {
    const n = st.plan.filter((p) => p.include).length;
    body = `<p class="muted small">${esc(st.fileName)} · ${st.parsed.format === 'merrill' ? `Merrill ${esc(st.parsed.account || '')}` : t('planilha padrão')} · ${plural(st.plan.length, '{n} linha', '{n} linhas')}</p>
      <div class="imp-table"><table class="tbl">
        <thead><tr><th></th><th>${t('Investimento')}</th><th class="r">${t('Quantidade')}</th><th class="r">${t('Custo / saldo')}</th><th>${t('Ação')}</th></tr></thead>
        <tbody>${st.plan.map((p, i) => `<tr class="${p.include ? '' : 'skip'}">
          <td><input type="checkbox" data-change="invImpRow" data-i="${i}" ${p.include ? 'checked' : ''} ${p.action === 'same' ? 'disabled' : ''}></td>
          <td><b>${esc(p.r.name)}</b>${p.r.symbol ? ` <em class="tag">${esc(p.r.symbol)}</em>` : ''}<br><small class="muted amt-line">${flag(p.r.currency || (p.r.kind === 'units' ? MARKET_CURRENCY[p.r.market] || 'USD' : base()))}${esc([p.r.institution, className(p.r.cls || (p.r.kind === 'units' ? 'stocks' : 'cash'))].filter(Boolean).join(' · '))}</small></td>
          <td class="r nowrap">${p.r.kind === 'units' ? fmtQty(p.r.qty) : '—'}</td>
          <td class="r nowrap">${p.r.kind === 'units' ? (Number.isFinite(p.r.cost) ? fmc(p.r.cost, p.r.currency || 'USD') : '—') : fmc(p.r.balance, p.r.currency || 'USD')}</td>
          <td>${ACT[p.action]}${p.note ? `<br><small class="muted">${esc(p.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <small class="muted">${t('"Ajustar quantidade" registra uma compra ou venda da diferença, ao preço do arquivo.')}</small>
      <div class="modal-actions"><button class="btn ghost" data-act="invImpBack">${t('Outro arquivo')}</button><span class="spacer"></span>
        <button class="btn primary" data-act="invImpDo" ${n ? '' : 'disabled'}>${t('Importar {n}', { n })}</button></div>`;
  }
  const html = `<div class="form">${modalHead(t('Importar investimentos'))}${body}</div>`;
  const existing = $('#modal-root .modal');
  if (existing) existing.innerHTML = html; else openModal(html, { wide: true });
}

async function invImpDo(btn) {
  const st = S.invImp;
  btn.disabled = true;
  const invs = [], entries = [];
  // Câmbio de todas as datas do histórico, em paralelo (fica em cache para o loop abaixo).
  const fxDates = [...new Set(st.plan.filter((x) => x.include && (x.r.currency || base()) !== base())
    .flatMap((x) => (x.r.history || [x.r]).map((h) => h.date)).filter(Boolean))];
  for (let i = 0; i < fxDates.length; i += 8) await Promise.all(fxDates.slice(i, i + 8).map((d) => ratesOn(d).catch(() => null)));
  for (const p of st.plan.filter((x) => x.include)) {
    const r = p.r;
    const cur = r.currency || (r.kind === 'units' ? MARKET_CURRENCY[r.market] || 'USD' : base());
    const personId = findPerson(r.person) || 'fam'; // o titular fica só nos dados, não aparece no app
    if (p.action === 'create') {
      const id = uid() + Math.random().toString(36).slice(2, 4);
      const inv = { id, name: r.name, institution: r.institution || '', currency: cur, personId, notes: r.notes || '', extId: r.extId || '' };
      if (r.kind === 'units') {
        Object.assign(inv, { mode: 'units', market: r.market, symbol: r.symbol, class: r.cls || MARKET_CLASS[r.market] || 'stocks' });
        const date = st.date || r.date || todayISO();
        const avg = Number.isFinite(r.cost) && r.qty > 0 ? r.cost / r.qty : (r.price || 0);
        entries.push(await tradeEntry(inv, { date, side: 'buy', qty: r.qty, price: Math.round(avg * 1e6) / 1e6, note: t('Posição inicial'), opening: true }));
        if (r.price > 0 && r.date) entries.push({ id: priceEntryId(id, r.date), investmentId: id, kind: 'price', date: r.date, price: r.price, source: st.fileName, fx: await fxOn(cur, r.date) });
      } else {
        Object.assign(inv, { mode: 'balance', class: r.cls || 'cash' });
        if (r.history) {
          // Zerou depois de ter saldo = resgate/transferência (não é prejuízo): o saldo anterior sai como fluxo.
          let prevBal = 0;
          for (const h of r.history) {
            const closing = Math.abs(h.balance) < 0.005 && Math.abs(prevBal) >= 0.005;
            entries.push(await addInvEntry(inv, { date: h.date || st.date || todayISO(), value: h.balance, flow: closing ? -prevBal : 0, note: closing ? t('Resgate / encerramento') : '' }));
            prevBal = h.balance;
          }
          if (Math.abs(r.balance) < 0.005) inv.archived = true; // zerado no fim do histórico = encerrado
        } else entries.push(await addInvEntry(inv, { date: r.date || st.date || todayISO(), value: r.balance }));
      }
      invs.push(inv);
    } else if (p.action === 'update') {
      if (r.history) for (const h of r.history) entries.push(await addInvEntry(p.ex, { date: h.date, value: h.balance }));
      else entries.push(await addInvEntry(p.ex, { date: r.date || st.date || todayISO(), value: r.balance }));
      if (r.extId && !p.ex.extId) invs.push({ id: p.ex.id, extId: r.extId });
    } else if (p.action === 'adjust') {
      const q = unitsTimeline(p.ex).qty;
      const diff = r.qty - q;
      const price = r.price > 0 ? r.price : (Number.isFinite(r.cost) && r.qty ? r.cost / r.qty : 0);
      entries.push(await tradeEntry(p.ex, { date: r.date || todayISO(), side: diff > 0 ? 'buy' : 'sell', qty: Math.abs(diff), price, note: t('Ajuste pela importação') }));
    }
  }
  if (invs.length) store.upsertMany('investments', invs, t('Importou {n} investimentos de {f}', { n: invs.length, f: st.fileName }));
  if (entries.length) store.upsertMany('invEntries', entries, t('Importou {n} movimentos de {f}', { n: entries.length, f: st.fileName }));
  closeModal();
  S.invImp = null;
  toast(t('{a} investimentos e {b} movimentos importados', { a: invs.length, b: entries.length }));
  loadQuotes({ force: true });
}

// ---------- Categorias e contas ----------
function openCategory(id) {
  const c = id ? store.get('categories', id) : { type: 'expense', icon: '📦', group: '' };
  const groups = [...new Set(store.list('categories').map((x) => x.group))];
  const used = id ? store.list('transactions').filter((tx) => txHasCategory(tx, id)).length : 0;
  openModal(`<form data-form="category" class="form" data-id="${c.id || ''}">
    ${modalHead(id ? t('Editar categoria') : t('Nova categoria'))}
    <div class="row2 icon-name"><label>${t('Ícone')}<input name="icon" value="${esc(c.icon || '')}" maxlength="4"></label>
      <label>${t('Nome em português')}<input name="name" value="${esc(id ? c.name : '')}" required></label></div>
    <label>${t('Nome em inglês')} <small class="muted">${t('(aparece quando o app está em inglês)')}</small><input name="nameEn" value="${esc(id ? (c.nameEn || catDefaults(c).en) : '')}" placeholder="${esc(id ? c.name : 'ex.: Life insurance')}"></label>
    <div class="row2">
      <label>${t('O que entra aqui (opcional)')}<input name="hint" value="${esc(id ? (c.hint || catDefaults(c).hpt) : '')}"></label>
      <label>${t('Em inglês')}<input name="hintEn" value="${esc(id ? (c.hintEn || catDefaults(c).hen) : '')}"></label>
    </div>
    <div class="row2">
      <label>${t('Grupo')}<select name="group">${groups.map((g) => `<option value="${esc(g)}" ${c.group === g ? 'selected' : ''}>${esc(groupName(g))}</option>`).join('')}
        <option value="__new">${t('+ Novo grupo…')}</option></select></label>
      <label>${t('Tipo')}<select name="type"><option value="expense" ${c.type === 'expense' ? 'selected' : ''}>${t('Despesa')}</option><option value="income" ${c.type === 'income' ? 'selected' : ''}>${t('Receita')}</option></select></label>
    </div>
    <label class="new-group" hidden>${t('Nome do novo grupo')}<input name="newGroup"></label>
    <label class="check"><input type="checkbox" name="savings" ${c.savings ? 'checked' : ''}> ${t('É poupança/investimento (não conta como gasto)')}</label>
    <label class="cat-dest" ${c.savings ? '' : 'hidden'}>${t('Para onde vai o dinheiro (padrão)')}<select name="destId">${destOptions(c.destId || '')}</select></label>
    <label>${t('Orçamento mensal padrão ({c})', { c: base() })}<input name="budget" inputmode="decimal" value="${c.budget || ''}"></label>
    ${used ? `<p class="muted small">${plural(used, '{n} lançamento usa esta categoria.', '{n} lançamentos usam esta categoria.')}</p>` : ''}
    <div class="modal-actions">${id ? `<button type="button" class="btn ghost danger" data-act="deleteCategory">${t('Excluir')}</button>` : ''}
      <span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`);
}

function instGrid(selected) {
  const q = S.instQ;
  const list = searchInstitutions(q).filter((i) => q || i.country === S.instTab);
  if (!list.length) return `<p class="empty small">${t('Nada encontrado. Use "Sem instituição" e envie uma imagem própria.')}</p>`;
  return list.map((i) => `<button type="button" class="inst-tile ${selected === i.id ? 'on' : ''}" data-act="pickInst" data-id="${i.id}">
    ${logoHtml({ inst: i.id, name: i.name })}<span>${esc(i.name)}</span></button>`).join('');
}
function instCurrent(f) {
  const id = f.inst.value;
  const logo = f.logo.value;
  const it = INST[id];
  return `${logoHtml({ logo, inst: id, name: f.name.value || it?.name || '?', emoji: id || logo ? '' : '🏦' }, 'lg')}
    <span class="ic-txt"><b>${esc(it?.name || t('Sem instituição'))}</b><small>${logo ? t('imagem própria') : it ? t('ícone do site oficial') : ''}</small></span>
    <span class="row">
      <button type="button" class="btn sm" data-act="toggleInstPicker">${t('Escolher')}</button>
      <label class="btn sm ghost">${t('Enviar imagem')}<input type="file" accept="image/*" data-change="uploadLogo" hidden></label>
      ${logo ? `<button type="button" class="btn sm ghost danger" data-act="removeLogo">${t('Remover imagem')}</button>` : ''}
    </span>`;
}

function openAccount(id, kindHint) {
  const a = id ? store.get('accounts', id) : { currency: base(), kind: kindHint || 'bank', personId: 'fam', color: 'graphite' };
  const kind = acctKind(a);
  S.instQ = '';
  S.instTab = INST[a.inst]?.country || (a.currency === 'BRL' ? 'BR' : 'US');
  const head = id ? (kind === 'card' ? t('Editar cartão') : t('Editar conta')) : (kind === 'card' ? t('Novo cartão') : t('Nova conta'));
  openModal(`<form data-form="account" class="form" data-id="${a.id || ''}">
    ${modalHead(head)}
    <div class="seg small kind-seg">
      ${[['bank', t('Conta')], ['card', t('Cartão de crédito')], ['cash', t('Dinheiro / outro')]].map(([v, l]) =>
        `<label class="${kind === v ? 'on' : ''}"><input type="radio" name="kind" value="${v}" ${kind === v ? 'checked' : ''}>${l}</label>`).join('')}
    </div>
    <input type="hidden" name="inst" value="${esc(a.inst || '')}">
    <input type="hidden" name="logo" value="${esc(a.logo || '')}">
    <div class="field"><span class="flabel">${t('Instituição e ícone')}</span>
      <div class="inst-current">${''}</div>
      <div class="inst-picker" ${id || a.inst ? 'hidden' : ''}>
        <input type="search" placeholder="${t('Buscar banco ou cartão…')}" data-input="instQ" autocomplete="off">
        <div class="seg small inst-tabs">
          ${[['US', t('EUA')], ['BR', t('Brasil')], ['CB', t('Cartões de lojas')]].map(([v, l]) => `<button type="button" class="${S.instTab === v ? 'on' : ''}" data-act="instTab" data-v="${v}">${l}</button>`).join('')}
        </div>
        <div class="inst-grid">${instGrid(a.inst)}</div>
        <button type="button" class="btn sm ghost" data-act="pickInst" data-id="">${t('Sem instituição')}</button>
      </div>
    </div>
    <label>${t('Nome')}<input name="name" value="${esc(a.name || '')}" placeholder="${kind === 'card' ? t('ex.: BofA Visa, Amex Gold') : t('ex.: Santander conta corrente')}" required></label>
    <div class="row2">
      <label>${t('Moeda')}${curSelect('currency', a.currency || base())}</label>
      <label>${t('Titular')}<select name="personId">${personOptions(a.personId || 'fam')}</select></label>
    </div>
    <div class="card-fields" ${kind === 'card' ? '' : 'hidden'}>
      <div class="row3">
        <label>${t('Bandeira')}<select name="network"><option value="">—</option>${Object.entries(NETWORKS).map(([k, v]) => `<option value="${k}" ${a.network === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>${t('Final do cartão')}<input name="last4" value="${esc(a.last4 || '')}" inputmode="numeric" maxlength="4" pattern="[0-9]{0,4}" placeholder="1234"></label>
        <label>${t('Dia de fechamento')}<input name="closingDay" type="number" inputmode="numeric" min="1" max="31" value="${a.closingDay || ''}"></label>
        <label>${t('Dia de vencimento')}<input name="dueDay" type="number" inputmode="numeric" min="1" max="31" value="${a.dueDay || ''}"></label>
      </div>
      <label>${t('Fatura paga pela conta')}<select name="payFrom">
        <option value="">${(() => { const auto = a.id ? store.get('accounts', cardPayFrom({ ...a, payFrom: '' })) : null; return auto ? t('Automático ({n})', { n: esc(auto.name) }) : t('Automático (pela última fatura paga)'); })()}</option>
        ${store.list('accounts').filter((x) => acctKind(x) !== 'card').map((x) => `<option value="${x.id}" ${a.payFrom === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}
      </select></label>
      <input type="hidden" name="color" value="${esc(a.color || 'graphite')}">
      <div class="field"><span class="flabel">${t('Cor do cartão')}</span>
        <div class="swatches">${Object.entries(CARD_COLORS).map(([k, v]) => `<button type="button" class="swatch ${a.color === k ? 'on' : ''}" style="background:${v}" data-act="pickColor" data-v="${k}" aria-label="${k}"></button>`).join('')}</div></div>
      <small class="muted">${t('Só os 4 últimos dígitos, para diferenciar cartões — nunca o número completo.')}</small>
    </div>
    ${openingFields(a, kind)}
    <label>${t('Observações')}<input name="notes" value="${esc(a.notes || '')}" placeholder="${t('ex.: emitido pelo Chase; anuidade em março')}"></label>
    <div class="modal-actions">${id ? `<button type="button" class="btn ghost danger" data-act="deleteAccount">${t('Excluir')}</button>` : ''}
      <span class="spacer"></span><button class="btn primary" type="submit">${t('Salvar')}</button></div>
  </form>`, { onMount: (m) => { const f = m.querySelector('form'); f.querySelector('.inst-current').innerHTML = instCurrent(f); updateAcctBal(f); } });
}

// ---------- Saldo inicial e conferência com o banco ----------
function openingFields(a, kind) {
  const card = kind === 'card';
  const has = a.openingDate != null && a.openingDate !== '';
  const shown = has ? (card ? -(Number(a.openingBalance) || 0) : Number(a.openingBalance) || 0) : '';
  return `<fieldset class="bal-fields">
    <legend>${t('Saldo inicial')}</legend>
    <div class="row2">
      <label><span class="ob-lbl">${card ? t('Valor devido no cartão') : t('Saldo na conta')}</span><input name="openingBalance" inputmode="decimal" placeholder="0.00" value="${shown}" autocomplete="off"></label>
      <label>${t('No fim do dia')}<input type="date" name="openingDate" value="${esc(has ? a.openingDate : (a.id ? '' : todayISO()))}"></label>
    </div>
    <small class="muted">${t('Use o saldo do extrato no fim desse dia. Os lançamentos dos dias seguintes somam e subtraem a partir dele.')}</small>
    <div class="bal-now"></div>
    <small class="muted">${card ? t('O valor devido é descontado do patrimônio a partir desta data.') : t('O saldo da conta entra no patrimônio a partir desta data — não lance esse dinheiro também como investimento.')}</small>
    ${a.id ? `<details class="more-opts bal-check"><summary>${t('Conferir com o banco')}</summary>
      <div class="row2">
        <label><span>${card ? t('Valor devido no banco') : t('Saldo no banco')}</span><input name="bankBalance" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>
        <label>${t('Em')}<input type="date" name="bankDate" value="${todayISO()}"></label>
      </div>
      <div class="rec-diff"></div>
    </details>` : ''}
  </fieldset>`;
}

/** Conta com os valores do formulário (para calcular antes de salvar). */
function acctFromForm(f) {
  const base0 = f.dataset.id ? store.get('accounts', f.dataset.id) : {};
  const card = f.kind.value === 'card';
  const v = parseAmount(f.openingBalance.value);
  return { ...base0, id: f.dataset.id || '__new', kind: f.kind.value, currency: f.currency.value,
    openingDate: f.openingDate.value || '', openingBalance: Number.isFinite(v) ? round2(card ? -v : v) : 0 };
}

function updateAcctBal(f) {
  const box = f.querySelector('.bal-now');
  if (!box) return;
  const card = f.kind.value === 'card';
  f.querySelector('.ob-lbl').textContent = card ? t('Valor devido no cartão') : t('Saldo na conta');
  const acc = acctFromForm(f);
  const b = f.dataset.id && acc.openingDate ? accountBalance(acc) : null;
  box.innerHTML = b ? `${card ? t('Devido hoje, pelos lançamentos:') : t('Saldo hoje, pelos lançamentos:')} <b>${fmc(card ? -b.balance : b.balance, b.currency)}</b>
    <small class="muted">· ${plural(b.count, '{n} lançamento', '{n} lançamentos')} ${t('depois de {d}', { d: shortDate(b.since) })}${b.approx ? ` · ${t('{n} em outra moeda, convertidos pelo câmbio', { n: b.approx })}` : ''}</small>` : '';
  const rd = f.querySelector('.rec-diff');
  if (!rd) return;
  const bank = parseAmount(f.bankBalance.value);
  if (!acc.openingDate || !Number.isFinite(bank)) { rd.innerHTML = ''; return; }
  const at = accountBalance(acc, f.bankDate.value || todayISO());
  if (!at) { rd.innerHTML = ''; return; }
  const appV = card ? -at.balance : at.balance;
  const diff = round2(bank - appV);
  if (f.bankDate.value && f.bankDate.value < acc.openingDate) { rd.innerHTML = `<p class="muted">${t('A data precisa ser depois do saldo inicial.')}</p>`; return; }
  rd.innerHTML = Math.abs(diff) < 0.005
    ? `<p class="pos">✓ ${t('Bate com o app: {v}.', { v: fmc(appV, at.currency) })}</p>`
    : `<p>${t('No app: {a} · no banco: {b} · diferença: {d}', { a: fmc(appV, at.currency), b: fmc(bank, at.currency), d: `<b class="neg">${fmc(diff, at.currency)}</b>` })}</p>
       <p class="muted small">${t('Normalmente falta lançar algo (tarifa, rendimento, Pix) ou há um lançamento em duplicidade. Filtre os lançamentos por esta conta para procurar.')}</p>
       <button type="button" class="btn ghost sm" data-act="fixOpening" data-diff="${diff}">${t('Ajustar o saldo inicial em {d}', { d: fmc(diff, at.currency) })}</button>`;
}

// ---------- Convite ----------
function showInvite() {
  const code = makeInvite(store.device.sync);
  openModal(`<div class="form">
    ${modalHead(t('Conectar outro aparelho'))}
    <p>${t('No outro aparelho, abra o app, escolha Entrar no controle da família e cole este código:')}</p>
    <textarea readonly rows="4" class="mono" id="invite-code">${esc(code)}</textarea>
    <div class="row"><button class="btn primary" data-act="copyInvite">${t('Copiar código')}</button></div>
    <p class="warn-note">⚠️ ${t('O código contém o token de acesso aos dados financeiros. Envie só por um canal privado (AirDrop, mensagem para você mesmo) e apague a mensagem depois. Se vazar, revogue o token no GitHub e gere outro.')}</p>
  </div>`);
}

// ---------- Importação CSV ----------
function openImport() {
  S.imp = { step: 1, accountId: '', personId: store.device.me || 'fam' };
  renderImport();
}

function renderImport() {
  const st = S.imp;
  if (!st) return;
  const accounts = store.list('accounts');
  let body = '';
  if (st.step === 1) {
    body = `<p class="muted">${t('Baixe o extrato do banco ou cartão em CSV (Chase, Amex, BofA, Citi, Nubank, Itaú…) e selecione o arquivo. Nada sai do aparelho além do que você importar.')}</p>
      <div class="row2">
        <label>${t('Conta / cartão')}<select data-change="impField" data-k="accountId"><option value="">—</option>${accounts.map((a) => `<option value="${a.id}" ${st.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      </div>
      <label class="btn primary file-btn">${t('Escolher arquivo CSV')}<input type="file" accept=".csv,text/csv,.txt" data-change="impFile" hidden></label>`;
  } else {
    const h = st.header;
    const colSel = (k, label, allowNone = true) => `<label>${label}<select data-change="impMap" data-k="${k}">
      ${allowNone ? '<option value="-1">—</option>' : ''}${h.map((x, i) => `<option value="${i}" ${st.map[k] === i ? 'selected' : ''}>${esc(x || t('Coluna {n}', { n: i + 1 }))}</option>`).join('')}</select></label>`;
    const rows = st.rows;
    const nSel = rows.filter((r) => r.include).length;
    const total = rows.filter((r) => r.include).reduce((acc, r) => acc + ((r.type === 'transfer' ? r.origType : r.type) === 'income' ? 1 : -1) * r.amount, 0);
    body = `<p class="muted small">${esc(st.fileName)} · ${plural(st.raw.length, '{n} linha', '{n} linhas')}</p>
      <div class="row3">
        ${colSel('date', t('Data'), false)}${colSel('desc', t('Descrição'), false)}${colSel('amount', t('Valor (com sinal)'))}
        ${st.map.amount < 0 ? colSel('debit', t('Débito')) + colSel('credit', t('Crédito')) : ''}
        ${colSel('cat', t('Categoria (opcional)'))}
        ${colSel('city', t('Cidade (opcional)'))}
        <label>${t('Formato da data')}<select data-change="impMap" data-k="fmt">
          ${[['MDY', t('MM/DD/AAAA (EUA)')], ['DMY', t('DD/MM/AAAA (Brasil)')], ['YMD', t('AAAA-MM-DD')]].map(([v, l]) => `<option value="${v}" ${st.map.fmt === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${st.map.amount >= 0 ? `<label>${t('Sinal dos valores')}<select data-change="impMap" data-k="negIsExpense">
          <option value="1" ${st.map.negIsExpense ? 'selected' : ''}>${t('Negativo = despesa (Chase, bancos)')}</option>
          <option value="0" ${!st.map.negIsExpense ? 'selected' : ''}>${t('Positivo = despesa (Amex)')}</option></select></label>` : ''}
      </div>
      <div class="imp-table"><table class="tbl">
        <thead><tr><th><input type="checkbox" data-change="impAll" ${nSel === rows.length ? 'checked' : ''} aria-label="${t('Selecionar todos')}"></th><th>${t('Data')}</th><th>${t('Descrição')}</th><th class="r">${t('Valor')}</th><th>${t('Categoria')}</th></tr></thead>
        <tbody>${rows.map((r, i) => `<tr class="${r.include ? '' : 'skip'}">
          <td><input type="checkbox" data-change="impRow" data-i="${i}" ${r.include ? 'checked' : ''}></td>
          <td class="nowrap">${shortDate(r.date)}</td>
          <td>${esc(r.desc)}${r.place ? ` <em class="tag">${r.place.online ? '🌐' : '📍'} ${esc(placeLabel(r.place) || ccName(r.place.country))}</em>` : ''}${r.dup ? ` <em class="tag warn">${t('já lançado?')}</em>` : ''}${r.untracked && r.type === 'expense' ? ` <em class="tag" title="${esc(t('Pagamento de fatura do {c} sem as compras no app: conta como despesa', { c: r.untracked }))}">${t('fatura sem compras no app')}</em>` : ''}</td>
          <td class="r nowrap ${r.type === 'income' ? 'pos' : ''}">${r.type === 'income' ? '+' : r.type === 'transfer' ? '⇄' : '−'}${fmc(r.amount, st.currency)}</td>
          <td>${r.type === 'transfer' ? `<span class="tag">⇄ ${r.fromId === st.accountId ? `→ ${esc(account(r.toId)?.name || t('fora do app'))}` : `${esc(account(r.fromId)?.name || t('fora do app'))} →`}</span> <button type="button" class="link small" data-act="impUnTransfer" data-i="${i}">${t('é gasto/receita')}</button>`
            : `<select data-change="impCat" data-i="${i}">${groupsOf(r.type).map((g) => `<optgroup label="${esc(groupName(g))}">${
            categoriesSorted(r.type).filter((c) => c.group === g).map((c) => `<option value="${c.id}" ${r.categoryId === c.id ? 'selected' : ''}>${esc(cname(c))}</option>`).join('')}</optgroup>`).join('')}</select>`}</td>
        </tr>`).join('')}</tbody></table></div>
      ${rows.length ? '' : `<p class="err-note">${t('Nenhuma linha reconhecida — confira as colunas acima.')}</p>`}
      <div class="modal-actions"><button class="btn ghost" data-act="impBack">${t('Outro arquivo')}</button><span class="spacer"></span>
        <span class="muted small">${t('{n} selecionados', { n: nSel })} · ${fm(total)}</span>
        <button class="btn primary" data-act="impDo" ${nSel ? '' : 'disabled'}>${t('Importar {n}', { n: nSel })}</button></div>`;
  }
  const html = `<div class="form">${modalHead(t('Importar extrato'))}${body}</div>`;
  const existing = $('#modal-root .modal');
  if (existing) {
    const t1 = existing.scrollTop;
    const t2 = existing.querySelector('.imp-table')?.scrollTop || 0;
    existing.innerHTML = html;
    existing.scrollTop = t1;
    const it = existing.querySelector('.imp-table');
    if (it) it.scrollTop = t2;
  } else openModal(html, { wide: true });
  S.imp = st;
}

const normName = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Acha a categoria por id, nome em português ou inglês (para planilhas com coluna Categoria). */
function findCategory(name, type) {
  const n = normName(name);
  if (!n) return null;
  const cats = categoriesSorted(type);
  const cur = lang();
  const hit = cats.find((c) => c.id === name.trim() || normName(c.name) === n || normName(cname(c)) === n || (c.nameEn && normName(c.nameEn) === n))
    || (() => { setLang(cur === 'en' ? 'pt' : 'en'); const r = cats.find((c) => normName(cname(c)) === n); setLang(cur); return r; })();
  return hit?.id || null;
}
function findPerson(name) {
  const n = normName(name);
  if (!n) return null;
  if (['familia', 'family', 'fam', 'familia (conjunto)', 'family (shared)'].includes(n)) return 'fam';
  return meta().people.find((p) => normName(p.name) === n)?.id || null;
}

function impBuildRows() {
  const st = S.imp;
  const parsed = rowsToTx(st.raw, st.map);
  const existing = store.list('transactions');
  const fallback = { expense: 'c-outros-gastos', income: 'c-outras-receitas' };
  st.currency = account(st.accountId)?.currency || base();
  const ctx = { accounts: store.list('accounts'), transactions: existing, payFrom: cardPayFrom, billDue: billDueOn };
  st.rows = parsed.map((p) => {
    const dup = existing.some((tx) => tx.date === p.date && Math.abs(Number(tx.amount) - p.amount) < 0.005
      && (normDesc(tx.desc) === normDesc(p.desc) || (st.accountId && tx.accountId === st.accountId)))
      || !!manualMatch(p, st.accountId, existing); // lançado à mão alguns dias antes do cartão registrar
    const xf = p.catName ? null : classifyTransfer(p, st.accountId, ctx);
    let categoryId = findCategory(p.catName, p.type) || guessCategory(p.desc, p.type);
    let review = !categoryId || /verificar|check/i.test(p.notes || '');
    if (!categoryId || store.get('categories', categoryId)?.type !== p.type) { categoryId = store.get('categories', fallback[p.type]) ? fallback[p.type] : categoriesSorted(p.type)[0]?.id; review = true; }
    // Pagamento de fatura / transferência: entra como Transferência (não conta como gasto nem receita),
    // saindo da conta que paga e entrando no cartão — senão a fatura somaria com as compras do cartão.
    if (xf?.untracked) {
      return { ...p, categoryId, review: true, dup, transfer: false, include: !dup, untracked: xf.card.name,
        notes: [p.notes, t('Pagamento de fatura do {c} sem as compras no app: conta como despesa', { c: xf.card.name })].filter(Boolean).join(' · ') };
    }
    if (xf) return { ...p, type: 'transfer', origType: p.type, categoryId: '', review: false, dup: dup || xf.dup, transfer: true, include: !(dup || xf.dup), fromId: xf.fromId, toId: xf.toId };
    return { ...p, categoryId, review, dup, transfer: false, include: !dup };
  });
}

/** Cidade de cada linha: a coluna de cidade do arquivo ou o que a descrição do cartão traz ("LOJA 12 BOULDER CO"). */
async function impPlaces() {
  const st = S.imp;
  if (!st?.rows?.length) return;
  const rows = st.rows;
  const [us, br] = await Promise.all([citiesOf('US').catch(() => []), citiesOf('BR').catch(() => [])]);
  const used = usedPlaces(store.list('transactions'));
  const web = onlineCity(store.list('transactions'), st.currency);
  for (const r of rows) {
    r.place = r.cityText ? parseCityCell(r.cityText, { us, br, used, region: r.regionText, country: r.countryText || ccOfCurrency[st.currency] || '' }) : null;
    if (!r.place && st.currency === 'USD') r.place = parseStatementPlace(r.desc, { us, used });
    if (!r.place?.city) { // sem cidade no extrato: a do último lançamento igual ou, na internet, a das últimas compras online
      const last = placeOfDesc(r.desc);
      if (last) r.place = { ...pickPlace(last, 'guess'), ...(last.online || r.place?.online ? { online: true } : {}), ...(last.weak ? { weak: true } : {}), why: t('mesma cidade do último lançamento igual') };
      else if (r.place?.online) r.place = web;
    }
  }
  if (S.imp === st && st.rows === rows && st.step === 2) renderImport();
}

async function impDo() {
  const st = S.imp;
  let fxFor = () => rateFor(st.currency);
  if (st.currency !== base()) {
    // Câmbio oficial de cada data do extrato.
    const dates = [...new Set(st.rows.filter((r) => r.include).map((r) => r.date))];
    const map = {};
    await Promise.all(dates.map(async (d) => {
      try { const r = await ratesOn(d); map[d] = rateFromBRL(r.brlPer, st.currency, base()); } catch { /* */ }
    }));
    fxFor = (d) => map[d] || rateFor(st.currency);
  }
  const recs = st.rows.filter((r) => r.include).map((r) => ({
    id: uid() + Math.random().toString(36).slice(2, 4),
    type: r.type, date: r.date, desc: r.desc, amount: round2(r.amount), currency: st.currency,
    fx: st.currency === base() ? 1 : fxFor(r.date), categoryId: r.categoryId,
    accountId: st.accountId, notes: r.notes || '', createdBy: store.device.me, source: 'csv',
    ...(r.type === 'transfer' ? { accountId: r.fromId || undefined, ...(r.toId ? { toAccountId: r.toId } : {}) } : {}),
    ...(r.place ? { place: r.place } : {}),
    ...(r.review ? { review: true } : {}),
  }));
  store.upsertMany('transactions', recs, t('Importou {n} lançamentos de {f}', { n: recs.length, f: st.fileName }));
  closeModal();
  const nRev = recs.filter((r) => r.review).length;
  toast(nRev ? t('{n} lançamentos importados · {r} para revisar', { n: recs.length, r: nRev }) : t('{n} lançamentos importados', { n: recs.length }));
}

// =====================================================================
// Eventos
// =====================================================================
const formOf = () => $('#modal-root form');
/** Pergunta e exclui um lançamento (com os vinculados de IOF/câmbio e o comprovante). */
function confirmDeleteTx(tx) {
  if (!tx || !confirm(t('Excluir "{d}" ({v})?', { d: tx.desc || cname(cat(tx.categoryId)), v: fm(baseAmount(tx)) }))) return false;
  store.remove('transactions', tx.id, `${t('Excluiu')} ${tx.desc || cname(cat(tx.categoryId))} ${fmc(tx.amount, tx.currency)}`);
  for (const k of ['iof', 'fx']) { const l = linkedOf(tx.id, k); if (l) store.remove('transactions', l.id); }
  if (tx.receipt?.path) deleteReceiptFile(tx.receipt.path);
  return true;
}
const ACTIONS = {
  monthDrill: (el) => { S.drillOpen = {}; openMonthDrill(el.dataset.v, el.dataset.m, el.dataset.mode); },
  mView: (el) => { S.mView = el.dataset.v; try { localStorage.setItem('ff.mView', S.mView); } catch { /* */ } render(); },
  drillToggle: (el) => {
    S.drillOpen = S.drillOpen || {};
    const k = el.dataset.k;
    S.drillOpen[k] = !el.closest('.dr-g').classList.contains('open');
    const scroll = $('#modal-root .modal')?.scrollTop || 0;
    openMonthDrill(el.dataset.type, el.dataset.m, S.drillMode);
    const m = $('#modal-root .modal'); if (m) m.scrollTop = scroll;
  },
  drillEdit: (el) => { const tx = store.get('transactions', el.dataset.id); if (tx) { closeModal(); openTx(tx); } },
  drillPost: (el) => {
    const r = store.get('recurring', el.dataset.id);
    if (!r) return;
    if (postRecurring(r, el.dataset.m)) { toast(t('{d} lançado', { d: r.desc })); openMonthDrill(el.dataset.type, el.dataset.m, S.drillMode); }
  },
  drillToList: (el) => {
    S.month = el.dataset.m;
    S.f = { cat: '', person: '', account: '', type: el.dataset.type };
    S.q = '';
    closeModal();
    location.hash = '#/lancamentos';
    render();
  },
  fcToggle: (el) => {
    S.fcOpen = S.fcOpen || {};
    S.fcOpen[el.dataset.id] = el.dataset.open !== '1';
    render();
  },
  nextTab: (el) => {
    S.nextTab = el.dataset.v;
    if (el.dataset.id) { S.fcOpen = S.fcOpen || {}; S.fcOpen[el.dataset.id] = true; }
    render();
    if (el.closest('.attn')) setTimeout(() => document.getElementById('proximos')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  },
  taxTab: (el) => { S.taxTab = el.dataset.v; render(); },
  taxYear: (el) => { S.taxYear = taxYearOf() + Number(el.dataset.d); render(); },
  newPaystub: () => openPaystub(null),
  editPaystub: (el) => { const p = store.get('paystubs', el.dataset.id); if (p) openPaystub(p); },
  deletePaystub: async (el) => {
    const f = el.closest('form');
    const p = store.get('paystubs', f.dataset.id);
    if (!p || !confirm(t('Excluir este holerite?'))) return;
    if (p.file?.path) deleteReceiptFile(p.file.path);
    store.remove('paystubs', p.id, `${t('Excluiu holerite')} ${personName(p.personId)} ${p.date}`);
    closeModal();
  },
  viewTaxFile: async (el) => {
    const w = window.open('', '_blank');
    try {
      const url = await receiptUrl(el.dataset.path);
      if (w) w.location = url; else window.location = url;
    } catch {
      if (w) w.close();
      toast(t('Não foi possível abrir o arquivo (sem conexão?)'), 'err');
    }
  },
  removeTaxDocFile: (el) => {
    const d = store.get('taxDocs', el.dataset.id);
    if (!d) return;
    const files = [...(d.files || [])];
    const [gone] = files.splice(Number(el.dataset.i), 1);
    if (!gone || !confirm(t('Remover este arquivo?'))) return;
    deleteReceiptFile(gone.path);
    store.upsert('taxDocs', { ...d, files }, `${t('Removeu arquivo')} ${d.title || d.key}`);
  },
  taxExport: () => exportTaxPack(taxYearOf()),
  taxPrint: () => window.print(),
  nwToggle: (el) => {
    const k = el.dataset.k;
    S.nwOpen = S.nwOpen || {};
    S.nwOpen[k] = !S.nwOpen[k];
    render();
  },
  fixOpening: (el) => {
    const f = el.closest('form');
    const cur = parseAmount(f.openingBalance.value) || 0;
    f.openingBalance.value = round2(cur + Number(el.dataset.diff)).toFixed(2);
    updateAcctBal(f);
    toast(t('Saldo inicial ajustado — salve para gravar'));
  },
  budgetMode: (el) => { S.budgetMode = el.dataset.v; render(); },
  impUnTransfer: (el) => {
    const r = S.imp.rows[Number(el.dataset.i)];
    r.type = r.origType || 'expense';
    r.categoryId = guessCategory(r.desc, r.type) || (r.type === 'income' ? 'c-outras-receitas' : 'c-outros-gastos');
    r.review = true;
    renderImport();
  },
  goReview: () => { location.hash = '#/lancamentos'; setTimeout(() => document.getElementById('revisar')?.scrollIntoView({ behavior: 'smooth' }), 80); },
  reviewOk: (el) => {
    const tx = store.get('transactions', el.dataset.id);
    if (!tx) return;
    if (S.ruleFor === tx.id) S.ruleFor = null;
    store.upsert('transactions', { id: tx.id, review: false, updatedBy: store.device.me }, `${t('Revisou')} ${tx.desc}`);
    render();
  },
  reviewAll: () => {
    const ids = $$('.review-list li').map((li) => li.dataset.id);
    store.upsertMany('transactions', ids.map((id) => ({ id, review: false, updatedBy: store.device.me })), t('Revisou {n} lançamentos', { n: ids.length }));
    render(); toast(t('{n} lançamentos confirmados', { n: ids.length }));
  },
  ruleCreate: (el) => {
    const li = el.closest('li') || el.closest('.rv-rule');
    const tx = store.get('transactions', el.dataset.id);
    const match = (li.querySelector('.rule-key')?.value || '').trim();
    if (!tx || !normDesc(match)) { toast(t('Informe o texto da regra'), 'err'); return; }
    store.upsert('rules', { match, categoryId: tx.categoryId, type: tx.type, createdBy: store.device.me }, `${t('Regra')} "${match}" → ${cname(cat(tx.categoryId))}`);
    let n = 0;
    if (li.querySelector('.rule-apply')?.checked) {
      const key = ` ${normDesc(match)} `;
      const upd = store.list('transactions').filter((x) => x.id !== tx.id && x.type === tx.type && x.categoryId !== tx.categoryId
        && ` ${normDesc(x.desc)} `.includes(key) && (x.review || x.categoryId === 'c-outros-gastos' || x.categoryId === 'c-outras-receitas'))
        .map((x) => ({ id: x.id, categoryId: tx.categoryId, review: false, updatedBy: store.device.me }));
      if (upd.length) store.upsertMany('transactions', upd, t('Regra "{m}" aplicada a {n} lançamentos', { m: match, n: upd.length }));
      n = upd.length;
    }
    store.upsert('transactions', { id: tx.id, review: false }, `${t('Revisou')} ${tx.desc}`);
    S.ruleFor = null;
    render();
    toast(n ? t('Regra criada e aplicada a mais {n}', { n }) : t('Regra criada'));
  },
  ruleSkip: () => { S.ruleFor = null; render(); },
  deleteRule: (el) => {
    const r = store.get('rules', el.dataset.id);
    if (r && confirm(t('Excluir a regra "{m}"?', { m: r.match }))) { store.remove('rules', r.id, `${t('Excluiu regra')} "${r.match}"`); render(); }
  },
  dropReceipt: (el) => {
    const f = el.form;
    f._receipt = null;
    setAttached(f, `<label class="btn ghost sm">📎 ${t('Anexar foto')}<input type="file" accept="image/*" data-change="receiptAttach" hidden></label>`);
  },
  removeReceipt: (el) => {
    const f = el.form;
    f._removeReceipt = true; f._receipt = null;
    setAttached(f, `<span class="muted small">${t('O comprovante será removido ao salvar.')}</span>
      <label class="btn ghost sm">📎 ${t('Anexar outra foto')}<input type="file" accept="image/*" data-change="receiptAttach" hidden></label>`);
  },
  viewReceipt: async (el) => {
    const box = el.closest('.receipt-attached');
    const path = el.dataset.path;
    el.disabled = true;
    try {
      const url = await receiptUrl(path);
      box.insertAdjacentHTML('beforeend', `<a class="receipt-full" href="${url}" target="_blank" rel="noopener"><img alt="${esc(t('Comprovante'))}" src="${url}"></a>`);
      el.remove();
    } catch {
      el.disabled = false;
      toast(t('Não foi possível abrir o comprovante (sem conexão?)'), 'err');
    }
  },
  receiptPaste: (el) => {
    const f = el.form;
    const box = f.querySelector('.receipt-box');
    box.hidden = false;
    box.innerHTML = `<label class="small">${t('Cole aqui o texto do recibo ou do e-mail da compra (no iPhone: toque e segure o texto na foto › Copiar)')}
      <textarea class="receipt-paste" rows="5"></textarea></label>
      <button type="button" class="btn sm" data-act="receiptRead">${t('Preencher com este texto')}</button>`;
    box.querySelector('textarea').focus();
  },
  receiptRead: (el) => {
    const f = el.form;
    const text = f.querySelector('.receipt-paste')?.value || '';
    if (text.trim()) applyReceipt(f, text, null);
  },
  receiptAmt: (el) => {
    const f = el.form;
    f.amount.value = Number(el.dataset.v).toFixed(2);
    $$('.receipt-amts .chip', f).forEach((c) => c.classList.toggle('on', c === el));
    updateFx(f);
  },
  closeModal,
  geoPeriod: (el) => { S.geo = { ...S.geo, period: el.dataset.k, sel: null, view: null }; render(); },
  geoOpen: (el) => { S.geo = { ...S.geo, cc: el.dataset.k, sel: null, view: null, all: false }; render(); $('#mapa')?.scrollIntoView({ block: 'start' }); },
  geoWorld: () => { S.geo = { ...S.geo, cc: '', sel: null, view: null, all: false }; render(); },
  geoAll: () => { S.geo.all = true; render(); },
  geoZoom: (el) => ({ in: geoApi?.zoomIn, out: geoApi?.zoomOut, all: geoApi?.reset })[el.dataset.k]?.(),
  geoFocus: () => geoApi?.focus(S.geo.sel?.keys || []),
  geoDrill: (el) => openPlaceDrill(el.dataset.k),
  pickPlace: (el) => { const f = el.closest('form'); const p = JSON.parse(el.dataset.p); setPlace(f, { ...p, ...(f.online.checked ? { online: true } : {}), src: 'user' }); },
  placeKeep: (el) => { const f = el.closest('form'); setPlace(f, confirmPlace(f._place)); },
  placeReview: () => openPlaceReview(),
  placeOnly: (el) => { S.placeOnly = el.dataset.k; S.placeMax = 30; openPlaceReview(); },
  placeMore: () => keepScroll(() => { S.placeMax = (S.placeMax || 30) + 60; openPlaceReview(); }),
  placeChange: (el) => openPlaceGroup(el.dataset.k),
  placeOk: (el) => keepScroll(() => {
    const g = placeGroups().find((x) => x.key === el.dataset.k);
    if (!g) return;
    savePlaces(g.txs, (tx) => confirmPlace(tx.place), t('Confirmou {c} em {n} lançamentos: {d}', { c: placeLabel(g.place), n: g.txs.length, d: g.desc }));
    toast(t('Cidade confirmada'));
    openPlaceReview();
  }),
  newTx: () => openTx(),
  editTx: (el) => openTx(store.get('transactions', el.dataset.id)),
  deleteTx: () => {
    const tx = store.get('transactions', formOf().dataset.id);
    if (!confirmDeleteTx(tx)) return;
    closeModal(); toast(t('Lançamento excluído'));
  },
  goDupes: () => { location.hash = '#/lancamentos'; setTimeout(() => document.getElementById('duplicados')?.scrollIntoView({ behavior: 'smooth' }), 80); },
  dupDelete: (el) => {
    const tx = store.get('transactions', el.dataset.id);
    if (!tx || !confirmDeleteTx(tx)) return;
    render(); toast(t('Lançamento excluído'));
  },
  dupKeep: (el) => {
    const keys = (el.dataset.keys || '').split(',').filter(Boolean);
    if (!keys.length) return;
    const first = store.get('transactions', keys[0].split('|')[0]);
    store.upsertMany('dupMarks', keys.map((id) => ({ id, by: store.device.me })), `${t('Não é duplicado')}: ${first?.desc || ''}`);
    render(); toast(t('Mantidos. Esse par não aparece mais.'));
  },
  duplicateTx: () => {
    const tx = store.get('transactions', formOf().dataset.id);
    const { id, recurringId, createdAt, updatedAt, fx, receipt, linkedTo, linkKind, ...rest } = tx;
    openTx({ ...rest, date: todayISO() });
  },
  saveAgain: (el) => {
    const f = el.closest('form');
    if (f.reportValidity()) saveTx(f, true);
  },
  pickToAccount: (el) => {
    const f = el.closest('form');
    f.toAccountId.value = el.dataset.id;
    $$('.to-chip', f).forEach((c) => c.classList.toggle('on', c === el));
    // vindo de fora do app, o valor é o que chegou: a moeda segue a conta de destino
    const dest = store.get('accounts', el.dataset.id);
    if (f.fromOut.value === '1' && dest?.currency && dest.currency !== f.currency.value) {
      f.currency.value = dest.currency; f.fx.value = rateFor(dest.currency); f.fx.dataset.manual = ''; fillFxForDate(f); updateFx(f);
    }
    updateXfer(f);
  },
  pickAccount: (el) => {
    const f = el.closest('form');
    const out = !!el.dataset.out;
    const on = out ? f.fromOut.value === '1' : f.accountId.value === el.dataset.id;
    f.accountId.value = on || out ? '' : el.dataset.id;
    f.fromOut.value = out && !on ? '1' : '';
    $$('.acct-chip', f).forEach((c) => c.classList.toggle('on', !on && c === el));
    // origem e destino não podem ser a mesma conta
    $$('.to-chip', f).forEach((c) => {
      const same = !!c.dataset.id && c.dataset.id === f.accountId.value;
      c.hidden = same;
      if (same && c.classList.contains('on')) { c.classList.remove('on'); f.toAccountId.value = ''; }
    });
    const cur = el.dataset.cur;
    if (!on && cur && cur !== f.currency.value) {
      f.currency.value = cur; f.fx.value = rateFor(cur); f.fx.dataset.manual = ''; fillFxForDate(f); updateFx(f);
    }
    updateXfer(f);
  },
  pickInst: (el) => {
    const f = el.closest('form');
    const id = el.dataset.id;
    f.inst.value = id;
    const it = INST[id];
    $$('.inst-tile', f).forEach((x) => x.classList.toggle('on', x.dataset.id === id));
    f.querySelector('.inst-current').innerHTML = instCurrent(f);
    if (it && !f.name.value.trim()) f.name.value = f.kind.value === 'card' ? `${t('Cartão')} ${it.name}` : it.name;
    if (it && f.dataset.id === '') f.currency.value = it.country === 'BR' ? 'BRL' : 'USD';
    f.querySelector('.inst-picker').hidden = true;
  },
  toggleInstPicker: (el) => {
    const p = el.closest('form').querySelector('.inst-picker');
    p.hidden = !p.hidden;
    if (!p.hidden) p.querySelector('input[type=search]')?.focus();
  },
  instTab: (el) => {
    S.instTab = el.dataset.v;
    const f = el.closest('form');
    $$('.inst-tabs button', f).forEach((b) => b.classList.toggle('on', b === el));
    f.querySelector('.inst-grid').innerHTML = instGrid(f.inst.value);
  },
  removeLogo: (el) => {
    const f = el.closest('form');
    f.logo.value = '';
    f.querySelector('.inst-current').innerHTML = instCurrent(f);
  },
  pickColor: (el) => {
    const f = el.closest('form');
    f.color.value = el.dataset.v;
    $$('.swatch', f).forEach((x) => x.classList.toggle('on', x === el));
  },
  splitStart: (el) => {
    const f = el.closest('form');
    const c = store.get('categories', f.categoryId.value);
    splitOpen(f, [{ categoryId: c && !c.savings ? c.id : '' }, {}]);
  },
  splitAdd: (el) => {
    const f = el.closest('form');
    f.querySelector('.split-rows').insertAdjacentHTML('beforeend', splitRowHtml(f.type.value));
    updateSplit(f);
  },
  splitDel: (el) => {
    const f = el.closest('form');
    const row = el.closest('.split-row');
    row.parentNode.removeChild(row);
    if (!$$('.split-row', f).length) splitClose(f); else updateSplit(f);
  },
  splitCancel: (el) => {
    const f = el.closest('form');
    const first = splitRows(f).find((r) => r.categoryId);
    splitClose(f);
    if (first) fillCategories(f, first.categoryId);
  },
  pickCat: (el) => {
    const f = el.closest('form');
    f.categoryId.value = el.dataset.id;
    $$('.chips.quick .chip', f).forEach((c) => c.classList.toggle('on', c === el));
    showCatHint(f);
  },
  month: (el) => { const d = Number(el.dataset.d); S.month = d ? addMonths(S.month, d) : currentMonth(); render(); },
  year: (el) => { S.month = addMonths(S.month, 12 * Number(el.dataset.d)); render(); },
  setMonth: (el) => { S.month = el.dataset.m; if (el.dataset.go) S.budgetTab = el.dataset.go; render(); },
  clearFilters: () => { S.q = ''; S.f = { cat: '', person: '', account: '', type: '' }; render(); },
  budgetTab: (el) => { S.budgetTab = el.dataset.v; render(); },
  budgetEdit: (el) => { S.budgetEdit = el.dataset.v; render(); },
  copyBudgetFromActuals: () => {
    const months = [1, 2, 3].map((i) => addMonths(S.month, -i));
    const sums = months.map(monthSummary);
    const target = S.budgetEdit === 'padrao' ? t('o orçamento padrão') : t('o orçamento de {m}', { m: monthLabel(S.month) });
    if (!confirm(t('Preencher {x} com a média de {a} a {b}, arredondada para cima em múltiplos de 10? Categorias sem gasto ficam como estão.', { x: target, a: monthLabel(months[2], true), b: monthLabel(months[0], true) }))) return;
    let n = 0;
    for (const c of categoriesSorted()) {
      const avg = sums.reduce((acc, s) => acc + (s.byCat[c.id] || 0), 0) / 3;
      if (!avg) continue;
      const v = Math.ceil(avg / 10) * 10;
      if (S.budgetEdit === 'padrao') store.data.categories[c.id] = { ...c, budget: v, updatedAt: Date.now() };
      else store.data.budgets[`${S.month}|${c.id}`] = { id: `${S.month}|${c.id}`, month: S.month, categoryId: c.id, amount: v, updatedAt: Date.now() };
      n++;
    }
    store.markChanged(t('Orçamento sugerido pela média ({n} categorias)', { n }));
    toast(n ? t('{n} categorias preenchidas', { n }) : t('Sem histórico suficiente nos últimos 3 meses'));
  },
  postRecurring: (el) => {
    const r = store.get('recurring', el.dataset.id);
    if (r && postRecurring(r)) toast(t('{d} lançado', { d: r.desc }));
  },
  postAllRecurring: () => {
    const list = recurringDueIn(S.month).filter((d) => !d.posted && !d.rec.variable);
    list.forEach((d) => postRecurring(d.rec));
    toast(t('{n} contas lançadas', { n: list.length }));
  },
  editRecurring: (el) => openRecurring(el.dataset.id),
  deleteRecurring: () => {
    const r = store.get('recurring', formOf().dataset.id);
    if (!confirm(t('Excluir a conta fixa "{d}"? Os lançamentos já feitos continuam.', { d: r.desc }))) return;
    store.remove('recurring', r.id, `${t('Excluiu conta fixa')} ${r.desc}`); closeModal();
  },
  editGoal: (el) => openGoal(el.dataset.id),
  goalAdd: (el) => openGoalAdd(el.dataset.id),
  deleteGoal: () => {
    const g = store.get('goals', formOf().dataset.id);
    if (!confirm(t('Excluir a meta "{d}"?', { d: g.name }))) return;
    store.remove('goals', g.id, `${t('Excluiu meta')} ${g.name}`); closeModal();
  },
  editInvestment: (el) => openInvestment(el.dataset.id),
  invDetail: (el) => openInvDetail(el.dataset.id),
  invUpdate: (el) => openInvUpdate(el.dataset.id),
  invClose: () => openInvClose(),
  invImport: () => openInvImport(),
  invImpBack: () => { S.invImp.step = 1; renderInvImport(); },
  invImpDo: (el) => invImpDo(el),
  invTrade: (el) => openTrade(el.dataset.id, el.dataset.side),
  invPrice: (el) => openPrice(el.dataset.id),
  showQuoteErrors: () => {
    const errs = store.device.quotesInfo?.errors || {};
    openModal(`<div class="form">${modalHead(t('Avisos do robô de cotações'))}
      <ul class="plain">${Object.entries(errs).map(([k, v]) => `<li><b>${esc(k)}</b> — ${esc(v)}</li>`).join('')}</ul>
      <p class="muted small">${t('Confira o código do investimento (ex.: PETR4, VOO, "Tesouro IPCA+ 2035", CNPJ do fundo, id "bitcoin").')}</p></div>`);
  },
  refreshQuotes: async (el) => {
    if (!gh) { toast(t('Conecte o GitHub em Ajustes para usar cotações automáticas'), 'err'); return; }
    el.disabled = true;
    try {
      await gh.dispatch('cotacoes.yml');
      toast(t('Robô de cotações acionado — os preços chegam em 1 a 2 minutos'));
      setTimeout(() => loadQuotes({ force: true }), 75_000);
      setTimeout(() => loadQuotes({ force: true }), 150_000);
    } catch (e) {
      await loadQuotes({ force: true });
      const qi = store.device.quotesInfo;
      const waiting = awaitingQuote();
      if (e.status === 403 && waiting.length) {
        // Ativos novos que o robô ainda não viu: não adianta reler o arquivo — precisa rodar o robô.
        toast(t('{n} sem cotação ainda ({s}). O robô busca sozinho 1–2 min após a sincronização (robô v4.7). Para rodar agora: Actions › Cotações › Run workflow no repositório de dados.',
          { n: waiting.length, s: waiting.slice(0, 4).map((i) => i.symbol).join(', ') + (waiting.length > 4 ? '…' : '') }), 'warn');
        scheduleQuoteRetry();
      } else if (e.status === 403 && qi?.updatedAt) {
        // Sem permissão para acionar: não é erro — usa o último resultado do robô.
        toast(t('Cotações atualizadas com a última execução do robô ({d}). Ele roda sozinho todo dia útil.', { d: new Date(qi.updatedAt).toLocaleString(dateLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) }));
      } else {
        toast(e.status === 404 ? t('Robô não encontrado: instale o workflow no repositório de dados (README).')
          : e.status === 403 ? t('O token não pode acionar o robô (dê a permissão Actions: Read and write). Mesmo assim ele roda sozinho todo dia útil.')
          : t(e.message), 'err');
      }
      render();
    } finally { el.disabled = false; }
  },
  invEditEntry: (el) => {
    const e = store.get('invEntries', el.dataset.id);
    if (!e) return;
    if (e.kind === 'trade') openTrade(el.dataset.inv, e.side, e.id);
    else if (e.kind === 'price') openPrice(el.dataset.inv, e.id);
    else openInvUpdate(el.dataset.inv, e.id);
  },
  invDelEntry: (el) => {
    if (!confirm(t('Excluir esta atualização de saldo?'))) return;
    store.remove('invEntries', el.dataset.id, t('Excluiu atualização de saldo'));
    openInvDetail(el.dataset.inv);
  },
  invArchive: async (el) => {
    const inv = store.get('investments', el.dataset.id);
    const st = invStats(inv);
    if (!confirm(t('Encerrar "{d}"? Será registrado saldo zero hoje, com resgate de {v}. O histórico continua no patrimônio passado.', { d: inv.name, v: fmc(st.value, inv.currency) }))) return;
    let entry;
    if (inv.mode === 'units') {
      const pos = unitsTimeline(inv);
      entry = await tradeEntry(inv, { date: todayISO(), side: 'sell', qty: pos.qty, price: pos.price || 0, note: t('Encerrado') });
    } else entry = await addInvEntry(inv, { date: todayISO(), value: 0, flow: -st.value, note: t('Encerrado') });
    store.upsert('invEntries', entry, `${t('Encerrou')} ${inv.name}`);
    store.upsert('investments', { id: inv.id, archived: true });
    closeModal(); toast(t('Investimento encerrado'));
  },
  invReopen: (el) => { store.upsert('investments', { id: el.dataset.id, archived: false }, t('Reativou investimento')); openInvDetail(el.dataset.id); },
  deleteInvestment: () => {
    const inv = store.get('investments', formOf().dataset.id);
    if (!confirm(t('Excluir "{d}" e todo o histórico de saldos? Para manter o histórico, use Encerrar.', { d: inv.name }))) return;
    for (const e of invEntriesOf(inv.id)) store.data.invEntries[e.id] = { id: e.id, deleted: true, updatedAt: Date.now() };
    store.remove('investments', inv.id, `${t('Excluiu investimento')} ${inv.name}`); closeModal();
  },
  fxRefresh: () => autoFx({ force: true }),
  editCategory: (el) => openCategory(el.dataset.id),
  deleteCategory: () => {
    const c = store.get('categories', formOf().dataset.id);
    const used = store.list('transactions').filter((tx) => txHasCategory(tx, c.id)).length;
    if (!confirm(used ? t('{n} lançamento(s) usam "{d}" e ficarão como "Sem categoria". Excluir mesmo assim?', { n: used, d: cname(c) }) : t('Excluir a categoria "{d}"?', { d: cname(c) }))) return;
    store.remove('categories', c.id, `${t('Excluiu categoria')} ${cname(c)}`); closeModal();
  },
  editAccount: (el) => openAccount(el.dataset.id, el.dataset.kind),
  deleteAccount: () => {
    const a = store.get('accounts', formOf().dataset.id);
    if (!confirm(t('Excluir "{d}"? Os lançamentos continuam, sem conta associada.', { d: a.name }))) return;
    store.remove('accounts', a.id, `${t('Excluiu conta')} ${a.name}`); closeModal();
  },
  addPerson: () => {
    const name = prompt(t('Nome da pessoa:'));
    if (!name?.trim()) return;
    const ids = meta().people.map((p) => Number(p.id.slice(1)) || 0);
    store.setMeta({ people: [...meta().people, { id: 'p' + (Math.max(0, ...ids) + 1), name: name.trim() }] }, `${t('Adicionou')} ${name.trim()}`);
  },
  syncNow: () => syncNow(),
  goSyncSettings: () => { go('ajustes'); setTimeout(() => $('#sync')?.scrollIntoView({ behavior: 'smooth' }), 50); },
  connectMode: (el) => { S.connectMode = el.dataset.v; render(); },
  showInvite,
  copyInvite: async () => {
    const ta = $('#invite-code');
    try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand('copy'); }
    toast(t('Código copiado'));
  },
  disconnect: () => {
    if (!confirm(t('Desconectar este aparelho do GitHub? Os dados continuam aqui e no GitHub; só para de sincronizar.'))) return;
    store.device.sync = null; store.saveDevice(); setupSync(); render();
  },
  openImport,
  impBack: () => { S.imp.step = 1; renderImport(); },
  impDo,
  exportCsv: () => exportCsv(filteredTx(), S.q ? 'busca' : S.month),
  exportCsvAll: () => exportCsv(store.list('transactions').sort((a, b) => a.date.localeCompare(b.date)), 'completo'),
  backup: () => download(`financas-backup-${todayISO()}.json`, serialize(store.data), 'application/json'),
  wipeDevice: () => {
    if (!confirm(t('Apagar TODOS os dados deste aparelho? (O que já está no GitHub continua lá.)'))) return;
    localStorage.clear(); location.reload();
  },
  ob: (el) => { S.onboarding = el.dataset.v; render(); },
  setMe: (el) => { store.device.me = el.dataset.id; store.saveDevice(); render(); },
  setLang: (el) => { store.device.lang = el.dataset.v; store.saveDevice(); setLang(el.dataset.v); render(); },
};

function exportCsv(list, tag) {
  const rows = [[t('Data'), t('Tipo'), t('Descrição'), t('Categoria'), t('Grupo'), t('Lançado por'), t('Conta'), t('Moeda'), t('Valor'), t('Câmbio'), `${t('Valor')} ${base()}`, t('Cidade'), t('Estado'), t('País'), t('Pela internet'), t('Observações')]];
  // Lançamento dividido: uma linha por parte (a soma por categoria fica certa na planilha).
  for (const tx of byCategoryRows(list)) {
    const c = cat(tx.categoryId);
    const note = [tx.part ? t('parte {i} de {n} · total {v}', { i: tx.part.i + 1, n: tx.part.n, v: fmc(tx.part.total, tx.currency || base()) }) : '', tx.notes || ''].filter(Boolean).join(' · ');
    rows.push([tx.date, tx.type === 'income' ? t('Receita') : tx.type === 'transfer' ? t('Transferência') : t('Despesa'), tx.desc, cname(c), groupName(c.group), personName(tx.createdBy),
      account(tx.accountId)?.name || '', tx.currency || base(), tx.amount, tx.fx || 1, baseAmount(tx), tx.place?.city || (tx.place?.online ? 'Online' : ''), tx.place?.region || '', tx.place?.country || '', tx.place?.online ? t('sim') : '', note]);
  }
  download(`lancamentos-${tag}.csv`, '﻿' + toCSV(rows), 'text/csv');
}

const CHANGES = {
  paystubFile: async (el) => {
    const file = el.files?.[0];
    const f = el.form;
    if (!file || !f) return;
    const st = f.querySelector('.ps-status');
    f._file = file;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    if (isPdf) { st.textContent = t('PDF anexado — preencha os valores (a leitura automática funciona com foto ou print).'); return; }
    st.innerHTML = `<span class="spinner"></span> ${t('Lendo o holerite…')}`;
    try {
      const R = await receiptLib();
      const text = await R.readReceipt(file, (m) => { if (m.status === 'recognizing text') st.textContent = t('Lendo o holerite… {p}%', { p: Math.round((m.progress || 0) * 100) }); });
      const r = parsePaystub(text);
      f.country.value = r.country;
      $$('.ps-fields', f).forEach((x) => { x.hidden = x.dataset.c !== r.country; });
      let n = 0;
      for (const [k] of STUB_FIELDS[r.country]) {
        const inp = f[`${r.country}_${k}`];
        if (inp && r[k] != null && !inp.value) { inp.value = r[k].toFixed(2); n++; }
      }
      st.textContent = n ? t('Li {n} valores — confira antes de salvar.', { n }) : t('Não consegui ler os valores; preencha à mão. O arquivo fica anexado.');
      checkPaystub(f);
    } catch (e) {
      console.warn(e);
      st.textContent = t('Não foi possível ler a imagem neste aparelho; preencha à mão. O arquivo fica anexado.');
    }
  },
  taxDocStatus: (el) => {
    const y = taxYearOf();
    const d = store.get('taxDocs', el.dataset.id) || { id: el.dataset.id, year: y, key: el.dataset.key, files: [] };
    store.upsert('taxDocs', { ...d, status: el.value }, `${t('Documento')} ${d.title || d.key}: ${el.value}`);
  },
  taxDocFile: async (el) => {
    const y = taxYearOf();
    const files = [...(el.files || [])];
    if (!files.length) return;
    const d = store.get('taxDocs', el.dataset.id) || { id: el.dataset.id, year: y, key: el.dataset.key, files: [] };
    const added = [];
    for (const file of files) added.push(await stashTaxFile(file, `impostos/${y}/documentos`, `${el.dataset.key}-${uid()}`));
    store.upsert('taxDocs', { ...d, files: [...(d.files || []), ...added], status: d.status && d.status !== 'pending' ? d.status : 'received' },
      `${t('Anexou')} ${added.length} ${t('arquivo(s)')}: ${d.title || d.key}`);
    flushReceipts();
    toast(t('Arquivo anexado'));
  },
  taxForeign: (el) => {
    const y = taxYearOf();
    const prof = taxProf(y);
    store.upsert('taxYears', { ...prof, foreign: { ...(prof.foreign || {}), [el.dataset.id]: el.checked } }, `${t('Impostos')} ${y}: ${t('contas no exterior')}`);
  },
  tokenExpiry: (el) => { store.device.tokenExpiry = el.value || ''; store.saveDevice(); render(); },
  reviewCat: (el) => {
    const tx = store.get('transactions', el.dataset.id);
    if (!tx || el.value === tx.categoryId || isSplit(tx)) return;
    S.ruleFor = tx.id;
    store.upsert('transactions', { id: tx.id, categoryId: el.value, updatedBy: store.device.me }, `${t('Revisou')} ${tx.desc}`);
    render();
  },
  receiptAttach: async (el) => {
    const file = el.files?.[0];
    if (file && el.form) await attachReceipt(el.form, file);
  },
  receiptFile: async (el) => {
    const file = el.files?.[0];
    const f = el.form;
    if (!file || !f) return;
    const box = f.querySelector('.receipt-box');
    const btn = f.querySelector('.receipt-btn');
    box.hidden = false;
    box.innerHTML = `<p class="muted"><span class="spinner"></span> <span class="receipt-status">${t('Preparando a leitura…')}</span></p>`;
    btn.classList.add('busy');
    const status = (m) => {
      const el2 = box.querySelector('.receipt-status');
      if (!el2) return;
      if (m.status === 'recognizing text') el2.textContent = t('Lendo o recibo… {p}%', { p: Math.round((m.progress || 0) * 100) });
      else if (/load|initializ/i.test(m.status || '')) el2.textContent = t('Carregando o leitor (só na primeira vez demora mais)…');
    };
    try {
      const R = await receiptLib();
      const text = await R.readReceipt(file, status);
      await applyReceipt(f, text, file);
      await attachReceipt(f, file);
    } catch (e) {
      console.warn(e);
      box.innerHTML = `<p class="neg">${t('Não foi possível ler a imagem neste aparelho. Use "Colar texto" ou preencha à mão.')}</p>`;
    } finally {
      btn.classList.remove('busy');
      el.value = '';
    }
  },
  filter: (el) => { S.f[el.dataset.k] = el.value; render(); },
  hideEmpty: (el) => { S.hideEmpty = el.checked; try { localStorage.setItem('ff.hideEmpty', el.checked ? '1' : ''); } catch { /* */ } render(); },
  showArchived: (el) => { S.showArchived = el.checked; render(); },
  me: (el) => { store.device.me = el.value; store.saveDevice(); render(); toast(t('Aparelho atualizado')); },
  budget: (el) => {
    const id = el.dataset.id;
    const c = store.get('categories', id);
    const raw = el.value.trim();
    const v = raw === '' ? 0 : round2(parseAmount(raw));
    if (!Number.isFinite(v)) { toast(t('Valor inválido'), 'err'); return; }
    if (S.budgetEdit === 'padrao') {
      if ((c.budget || 0) === v) return;
      store.upsert('categories', { id, budget: v }, `${t('Orçamento')} ${cname(c)}: ${fm0(v)}`);
    } else {
      const bid = `${S.month}|${id}`;
      if (raw === '') { if (store.get('budgets', bid)) store.remove('budgets', bid, `${t('Removeu ajuste')} ${cname(c)} ${S.month}`); }
      else store.upsert('budgets', { id: bid, month: S.month, categoryId: id, amount: v }, `${t('Orçamento')} ${cname(c)} ${S.month}: ${fm0(v)}`);
    }
  },
  restore: async (el) => {
    const file = el.files[0];
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      if (!raw.meta || !raw.transactions) throw new Error(t('Arquivo não parece um backup deste app'));
      const { data } = mergeData(store.data, normalize(raw));
      migrate(data);
      store.data = data;
      store.markChanged(t('Restaurou backup'));
      toast(t('Backup mesclado com os dados atuais'));
    } catch (e) { toast(e.message, 'err'); }
  },
  impField: (el) => { S.imp[el.dataset.k] = el.value; },
  invImpField: (el) => { S.invImp[el.dataset.k] = el.value; },
  invImpRow: (el) => { S.invImp.plan[Number(el.dataset.i)].include = el.checked; renderInvImport(); },
  invImpFile: async (el) => {
    const file = el.files[0];
    if (!file) return;
    try {
      S.invImp.parsed = parseInvestmentsCsv(await file.text());
      S.invImp.fileName = file.name;
      S.invImp.step = 2;
      invImpPlan();
      renderInvImport();
    } catch (e) { toast(t('Arquivo não reconhecido: {m}', { m: t(e.message) }), 'err'); }
  },
  uploadLogo: async (el) => {
    const file = el.files[0];
    const f = el.closest('form');
    if (!file || !f) return;
    try {
      f.logo.value = await imageToDataUrl(file);
      f.querySelector('.inst-current').innerHTML = instCurrent(f);
    } catch { toast(t('Não consegui ler a imagem'), 'err'); }
  },
  impFile: async (el) => {
    const file = el.files[0];
    if (!file) return;
    const text = await file.text();
    const all = parseCSV(text);
    if (all.length < 2) { toast(t('Arquivo vazio ou não reconhecido'), 'err'); return; }
    // Alguns bancos colocam linhas de resumo antes do cabeçalho: procura a linha com "date/data".
    let hi = all.findIndex((r) => r.some((c) => /^(transaction |posted |posting |trans\. )?date$|^data/i.test(c)));
    if (hi < 0) hi = 0;
    const header = all[hi];
    const raw = all.slice(hi + 1).filter((r) => r.length >= Math.min(3, header.length));
    S.imp = { ...S.imp, step: 2, fileName: file.name, header, raw, map: guessMapping(header, raw) };
    impBuildRows();
    renderImport();
    await impPlaces();
  },
  impMap: (el) => {
    const k = el.dataset.k;
    S.imp.map[k] = k === 'fmt' ? el.value : k === 'negIsExpense' ? el.value === '1' : Number(el.value);
    impBuildRows(); renderImport(); impPlaces();
  },
  impRow: (el) => { S.imp.rows[Number(el.dataset.i)].include = el.checked; renderImport(); },
  impAll: (el) => { S.imp.rows.forEach((r) => { r.include = el.checked; }); renderImport(); },
  impCat: (el) => { S.imp.rows[Number(el.dataset.i)].categoryId = el.value; },
};

/** Refaz a janela sem voltar ao topo. */
function keepScroll(fn) {
  const top = $('#modal-root .modal')?.scrollTop || 0;
  fn();
  const m = $('#modal-root .modal');
  if (m) m.scrollTop = top;
}

const FORMS = {
  placeGroup: (f) => {
    const place = readPlace(f);
    const ids = new Set($$('input[name="ids"]:checked', f).map((x) => x.value));
    if (!place?.city) { toast(t('Informe a cidade'), 'err'); return; }
    if (!ids.size) { toast(t('Marque pelo menos um lançamento'), 'err'); return; }
    const txs = store.list('transactions').filter((tx) => ids.has(tx.id));
    savePlaces(txs, () => confirmPlace(place), t('Cidade {c} em {n} lançamentos: {d}', { c: placeLabel(place), n: txs.length, d: f.desc.value }));
    toast(t('Cidade atualizada'));
    openPlaceReview();
  },
  tx: (f) => saveTx(f, false),
  paystub: async (f) => {
    const c = f.country.value;
    const id = f.dataset.id || uid();
    const prev = store.get('paystubs', id);
    const rec = { id, personId: f.personId.value, date: f.date.value, country: c, kind: f.kind.value, notes: f.notes.value.trim(), file: prev?.file || null };
    for (const [k] of STUB_FIELDS.US) rec[k] = null;
    for (const [k] of STUB_FIELDS.BR) rec[k] = null;
    for (const [k] of STUB_FIELDS[c]) {
      const v = parseAmount(f[`${c}_${k}`].value);
      rec[k] = Number.isFinite(v) ? round2(Math.abs(v)) : null;
    }
    if (!rec.gross) { toast(t('Informe o valor bruto'), 'err'); return; }
    rec.fx = 1;
    if (c === 'BR' && base() !== 'BRL') {
      rec.fx = prev?.date === rec.date && prev?.fx ? prev.fx : rateFor('BRL');
      try { const r = await ratesOn(rec.date); rec.fx = rateFromBRL(r.brlPer, 'BRL', base()) || rec.fx; } catch { /* cotação dos Ajustes */ }
    }
    if (f._file) {
      if (prev?.file?.path) deleteReceiptFile(prev.file.path);
      rec.file = await stashTaxFile(f._file, `impostos/${rec.date.slice(0, 4)}/holerites`, `${rec.date}-${id}`);
    }
    if (!prev) rec.createdBy = store.device.me; else rec.updatedBy = store.device.me;
    store.upsert('paystubs', rec, `${t('Holerite')} ${personName(rec.personId)} ${rec.date}`);
    if (f._file) flushReceipts();
    S.taxYear = Number(rec.date.slice(0, 4));
    closeModal();
    toast(t('Holerite salvo'));
  },
  taxProfile: (f) => {
    const y = taxYearOf();
    const prof = taxProf(y);
    const n = (name) => { const v = parseAmount(f[name]?.value); return Number.isFinite(v) ? round2(v) : null; };
    const extras = {};
    $$('.extra-row', f).forEach((row) => {
      const k = row.dataset.key;
      const e = {};
      $$('input', row).forEach((inp) => { const v = parseAmount(inp.value); if (Number.isFinite(v)) e[inp.name.split('_').pop()] = round2(v); });
      if (Object.keys(e).length) extras[k] = e;
    });
    store.upsert('taxYears', {
      ...prof, id: String(y),
      children: n('children') ?? 2, brWagesSource: f.brWagesSource.value,
      inv: Object.fromEntries(['interestUS', 'interestForeign', 'foreignPassiveTax', 'ordDividends', 'qualDividends', 'ltcg', 'stcg', 'otherIncome'].map((k) => [k, n(k)])),
      extras, priorFed: n('priorFed'), priorCt: n('priorCt'), priorAgi: n('priorAgi'),
    }, `${t('Impostos')} ${y}: ${t('premissas')}`);
    toast(t('Premissas salvas'));
  },
  taxDed: (f) => {
    const y = taxYearOf();
    const prof = taxProf(y);
    const ded = {};
    for (const k of DED_LINES) { const v = parseAmount(f[k]?.value); if (Number.isFinite(v)) ded[k] = round2(v); }
    store.upsert('taxYears', { ...prof, id: String(y), ded }, `${t('Impostos')} ${y}: ${t('deduções')}`);
    toast(t('Valores salvos'));
  },
  taxDocAdd: (f) => {
    const y = taxYearOf();
    const title = f.title.value.trim();
    if (!title) return;
    const key = `custom-${uid()}`;
    store.upsert('taxDocs', { id: `${y}-${key}`, year: y, key, title, status: 'pending', files: [] }, `${t('Documento')} ${title}`);
    f.reset();
  },
  recurring: (f) => {
    const amount = round2(Math.abs(parseAmount(f.amount.value)));
    if (!amount || !f.categoryId.value) { toast(t('Preencha valor e categoria'), 'err'); return; }
    const rec = {
      id: f.dataset.id || undefined, type: f.type.value, desc: f.desc.value.trim(), amount,
      currency: f.currency.value, variable: f.variable.checked, categoryId: f.categoryId.value,
      day: Math.max(1, Math.min(31, Number(f.day.value) || 1)),
      accountId: f.accountId.value, startMonth: f.startMonth.value || currentMonth(),
      endMonth: f.endMonth.value || '', active: f.active.checked,
    };
    store.upsert('recurring', rec, `${f.dataset.id ? t('Editou conta fixa') : t('Criou conta fixa')} ${rec.desc}`);
    closeModal(); toast(t('Conta fixa salva'));
  },
  goal: (f) => {
    const target = round2(parseAmount(f.target.value));
    if (!(target > 0)) { toast(t('Informe o valor alvo'), 'err'); return; }
    const prev = f.dataset.id ? store.get('goals', f.dataset.id) : null;
    const catId = f.catId.value || '';
    const entered = round2(parseAmount(f.current.value) || 0);
    // Se o valor guardado não mudou, mantém a base (valor informado + lançamentos depois dele).
    const keep = prev && (prev.catId || '') === catId && Math.abs(entered - goalCurrent(prev)) < 0.005;
    store.upsert('goals', {
      id: f.dataset.id || undefined, name: f.name.value.trim(), icon: f.icon.value.trim(), target,
      current: keep ? prev.current : entered, sinceAt: keep ? prev.sinceAt || 0 : Date.now(), catId,
      deadline: f.deadline.value || '', notes: f.notes.value.trim(),
    }, `${t('Meta')} ${f.name.value.trim()}`);
    closeModal();
  },
  goalAdd: (f) => {
    const g = store.get('goals', f.dataset.id);
    const v = round2(parseAmount(f.value.value));
    if (!Number.isFinite(v)) { toast(t('Valor inválido'), 'err'); return; }
    const current = f.mode.value === 'add' ? round2(goalCurrent(g) + v) : v;
    store.upsert('goals', { id: g.id, current, sinceAt: Date.now() }, `${t('Meta')} ${g.name}: ${fm0(current)}`);
    closeModal();
  },
  investment: async (f) => {
    const isNew = !f.dataset.id;
    const prev = isNew ? null : store.get('investments', f.dataset.id);
    const mode = prev ? (prev.mode || 'balance') : f.mode.value;
    const rec = {
      id: f.dataset.id || undefined, mode, name: f.name.value.trim(), icon: f.icon.value.trim(),
      institution: f.institution.value.trim(), class: f.class.value, currency: f.currency.value,
      personId: prev?.personId || 'fam', notes: f.notes.value.trim(),
    };
    if (mode === 'units') {
      rec.market = f.market.value;
      rec.symbol = f.symbol.value.trim();
      if (rec.market !== 'MANUAL' && !rec.symbol) { toast(t('Informe o código para buscar a cotação'), 'err'); return; }
      if (['US', 'B3'].includes(rec.market)) rec.symbol = rec.symbol.toUpperCase();
    }
    const inv = store.upsert('investments', rec, `${t('Investimento')} ${rec.name}`);
    if (isNew && mode === 'units') {
      const qty = parseAmount(f.qty.value);
      const avg = parseAmount(f.avg.value);
      if (qty > 0 && avg >= 0) {
        store.upsert('invEntries', await tradeEntry(inv, { date: f.pdate.value || todayISO(), side: 'buy', qty, price: avg || 0, note: t('Posição inicial'), opening: true }),
          `${t('Posição')} ${inv.name}: ${fmtQty(qty)}`);
      }
    } else if (isNew && f.value?.value.trim()) {
      const value = parseAmount(f.value.value);
      if (Number.isFinite(value)) {
        store.upsert('invEntries', await addInvEntry(inv, { date: f.date.value || todayISO(), value }), `${t('Saldo')} ${inv.name}`);
      }
    }
    closeModal(); toast(t('Investimento salvo'));
    if (isNew && mode === 'units') loadQuotes({ force: true });
  },
  trade: async (f) => {
    const inv = store.get('investments', f.dataset.id);
    const qty = Math.abs(parseAmount(f.qty.value));
    const price = parseAmount(f.price.value);
    const fees = parseAmount(f.fees.value) || 0;
    const side = f.side.value;
    if (!(qty > 0) || !(price >= 0)) { toast(t('Informe quantidade e preço'), 'err'); return; }
    const prev = f.dataset.entry ? store.get('invEntries', f.dataset.entry) : null;
    const pos = unitsTimeline(inv);
    const available = pos.qty + (prev ? (prev.side === 'sell' ? 1 : -1) * Number(prev.qty) : 0);
    if (side === 'sell' && qty > available + 1e-9) { toast(t('Quantidade maior que a posição ({q})', { q: fmtQty(available) }), 'err'); return; }
    const rec = await tradeEntry(inv, { date: f.date.value, side, qty, price, fees, note: prev?.note || '', opening: isOpening(prev) });
    if (prev) rec.id = prev.id;
    store.upsert('invEntries', rec,
      `${prev ? t('Editou') + ' ' : ''}${side === 'sell' ? t('Venda') : t('Compra')} ${inv.name}: ${fmtQty(qty)} × ${fmc(price, inv.currency)} (${shortDate(rec.date)})`);
    openInvDetail(inv.id);
    toast(prev ? t('Operação atualizada') : t('Operação registrada'));
  },
  price: async (f) => {
    const inv = store.get('investments', f.dataset.id);
    const price = parseAmount(f.price.value);
    if (!(price >= 0)) { toast(t('Valor inválido'), 'err'); return; }
    const date = f.date.value || todayISO();
    const prevId = f.dataset.entry;
    const id = priceEntryId(inv.id, date);
    if (prevId && prevId !== id) store.remove('invEntries', prevId); // mudou de mês: o id acompanha o mês
    store.upsert('invEntries', { id, investmentId: inv.id, kind: 'price', date, price, source: t('manual'), fx: await fxOn(inv.currency, date) },
      `${t('Cotação')} ${inv.name}: ${fmc(price, inv.currency)}`);
    openInvDetail(inv.id);
  },
  invUpdate: async (f) => {
    const inv = store.get('investments', f.dataset.id);
    const value = parseAmount(f.value.value);
    if (!Number.isFinite(value)) { toast(t('Valor inválido'), 'err'); return; }
    const flow = (parseAmount(f.inflow.value) || 0) - Math.abs(parseAmount(f.outflow.value) || 0);
    const rec = await addInvEntry(inv, { date: f.date.value, value, flow, note: f.note.value.trim() });
    if (f.dataset.entry) rec.id = f.dataset.entry;
    store.upsert('invEntries', rec, `${t('Saldo')} ${inv.name}: ${fmc0(value, inv.currency)}`);
    openInvDetail(inv.id);
    toast(t('Saldo atualizado'));
  },
  invClose: async (f) => {
    const date = f.date.value || todayISO();
    const entries = [];
    for (const inv of store.list('investments').filter((i) => !i.archived && i.mode !== 'units')) {
      const raw = f[`v_${inv.id}`]?.value.trim();
      if (!raw) continue;
      const value = parseAmount(raw);
      if (!Number.isFinite(value)) continue;
      const flow = parseAmount(f[`f_${inv.id}`]?.value) || 0;
      entries.push(await addInvEntry(inv, { date, value, flow }));
    }
    if (!entries.length) { toast(t('Nenhum saldo preenchido'), 'err'); return; }
    store.upsertMany('invEntries', entries, t('Atualizou {n} saldos de investimentos', { n: entries.length }));
    closeModal(); toast(t('{n} saldos atualizados', { n: entries.length }));
  },
  category: (f) => {
    let group = f.group.value;
    if (group === '__new') group = f.newGroup.value.trim();
    if (!group) { toast(t('Informe o grupo'), 'err'); return; }
    const prev = f.dataset.id ? store.get('categories', f.dataset.id) : null;
    const name = f.name.value.trim();
    const hint = f.hint.value.trim();
    const nameEn = f.nameEn.value.trim();
    const hintEn = f.hintEn.value.trim();
    // Só guarda o que difere do plano padrão — assim as categorias padrão continuam traduzindo sozinhas.
    const id0 = f.dataset.id || '';
    const def = catDefaults({ id: id0, name });
    const hintSaved = def.hpt && hint === def.hpt ? '' : hint;
    const defH = catDefaults({ id: id0, name, hint: hintSaved });
    store.upsert('categories', {
      id: f.dataset.id || undefined,
      name,
      hint: hintSaved,
      nameEn: nameEn === def.en ? '' : nameEn,
      hintEn: hintEn === defH.hen ? '' : hintEn,
      icon: f.icon.value.trim() || '📦', group, type: f.type.value, savings: f.savings.checked,
      destId: f.savings.checked ? f.destId.value || '' : '',
      budget: round2(parseAmount(f.budget.value) || 0),
      ...(f.dataset.id ? {} : { order: 500 + store.list('categories').length }),
    }, `${t('Categoria')} ${name}`);
    closeModal();
  },
  account: (f) => {
    const kind = f.kind.value;
    const last4 = f.last4.value.replace(/\D/g, '').slice(-4);
    const rec = {
      id: f.dataset.id || undefined, kind, name: f.name.value.trim(), currency: f.currency.value,
      inst: f.inst.value, logo: f.logo.value, personId: f.personId.value, notes: f.notes.value.trim(),
      ...(f.dataset.id ? {} : { order: store.list('accounts').length }),
    };
    const ob = parseAmount(f.openingBalance.value);
    if (f.openingDate.value && Number.isFinite(ob)) Object.assign(rec, { openingDate: f.openingDate.value, openingBalance: round2(kind === 'card' ? -ob : ob) });
    else if (f.openingDate.value && !f.openingBalance.value.trim()) Object.assign(rec, { openingDate: f.openingDate.value, openingBalance: 0 });
    else Object.assign(rec, { openingDate: null, openingBalance: null });
    Object.assign(rec, { inNetWorth: null, nwFrom: null });
    if (kind === 'card') {
      Object.assign(rec, {
        network: f.network.value, last4, color: f.color.value,
        closingDay: Number(f.closingDay.value) || '', dueDay: Number(f.dueDay.value) || '', payFrom: f.payFrom?.value || '',
      });
    }
    store.upsert('accounts', rec, `${kind === 'card' ? t('Cartão') : t('Conta')} ${rec.name}`);
    closeModal();
    toast(t('Salvo'));
  },
  family: (f) => {
    const people = meta().people.map((p) => ({ ...p, name: f[`p_${p.id}`].value.trim() || p.name }));
    store.setMeta({ household: f.household.value.trim(), people }, t('Atualizou família'));
    toast(t('Salvo'));
  },
  display: (f) => {
    store.device.numberLocale = f.locale.value;
    store.device.theme = f.theme.value;
    store.device.lang = f.lang.value;
    store.saveDevice();
    setLang(f.lang.value);
    applyTheme();
    render();
    toast(t('Salvo'));
  },
  fx: (f) => {
    const fx = { ...meta().fx };
    let manual = false;
    for (const c of Object.keys(CURRENCIES)) {
      const el = f[`fx_${c}`];
      if (!el) continue;
      const v = parseAmount(el.value);
      if (v > 0 && Math.abs(v - (fx[c] || 0)) > 1e-9) { fx[c] = v; manual = true; }
    }
    const patch = { fx, fxAuto: f.fxAuto.checked };
    if (manual) { patch.fxSource = ''; patch.fxDate = ''; }
    store.setMeta(patch, t('Atualizou câmbio'));
    if (patch.fxAuto && !manual) autoFx({ force: true });
    toast(t('Salvo'));
  },
  newHousehold: (f) => {
    const people = [{ name: f.p1.value }, { name: f.p2.value }];
    const d = newHousehold({
      household: f.household.value, people, baseCurrency: f.base.value, fxBRL: parseAmount(f.fx.value) || 5.4,
    });
    const meId = f.me.value;
    store.device.me = d.meta.people.find((p) => p.id === meId) ? meId : d.meta.people[0].id;
    store.saveDevice();
    store.setData(d);
    S.onboarding = null;
    go('painel');
    autoFx({ force: false });
    setTimeout(() => toast(t('Pronto! Conecte o GitHub em Ajustes para compartilhar.')), 300);
  },
  connect: async (f) => {
    let cfg;
    try {
      cfg = f.invite ? parseInvite(f.invite.value)
        : { owner: f.owner.value.trim(), repo: f.repo.value.trim(), branch: f.branch.value.trim() || 'main', path: f.path.value.trim() || 'financas.json', token: f.token.value.trim() };
    } catch (e) { toast(t(e.message), 'err'); return; }
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true; btn.textContent = t('Conectando…');
    try {
      const g = new GitHubStore(cfg);
      const info = await g.checkRepo();
      if (!info.private) {
        if (!confirm(t('ATENÇÃO: o repositório {r} é PÚBLICO — qualquer pessoa veria suas finanças. Recomendo torná-lo privado no GitHub antes. Continuar mesmo assim?', { r: info.fullName }))) throw new Error(t('Conexão cancelada'));
      }
      if (!info.canWrite) throw new Error(t('O token não tem permissão de escrita (Contents: read and write)'));
      const remote = await g.read();
      store.device.sync = cfg;
      store.saveDevice();
      if (!store.data && remote) {
        // Novo aparelho entrando em um controle existente.
        const d = normalize(remote.data);
        migrate(d);
        store.setData(d, { local: false });
        store.dirty = false; store.changeLog = []; store.saveDevice();
      } else if (!store.data && !remote) {
        S.onboarding = 'new';
        setupSync(); render();
        toast(t('Repositório conectado e vazio — crie o controle'), 'ok');
        return;
      }
      setupSync();
      S.onboarding = null;
      render();
      await syncNow();
      toast(t('Conectado ao GitHub'));
    } catch (e) {
      toast(t(e.message), 'err');
      btn.disabled = false; btn.textContent = t('Conectar');
    }
  },
  replaceToken: async (f) => {
    const cfg = { ...store.device.sync, token: f.token.value.trim() };
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      const info = await new GitHubStore(cfg).checkRepo();
      if (!info.canWrite) throw new Error(t('O token não tem permissão de escrita (Contents: read and write)'));
      store.device.sync = cfg;
      store.device.tokenExpiry = f.exp.value || '';
      store.saveDevice();
      setupSync(); render();
      await syncNow();
      toast(t('Token atualizado'));
    } catch (e) {
      toast(t(e.message), 'err');
      btn.disabled = false;
    }
  },
};

function bindGlobalEvents() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (el.classList.contains('modal-backdrop') && e.target !== el) return;
    const fn = ACTIONS[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset?.change && CHANGES[el.dataset.change]) CHANGES[el.dataset.change](el, e);
    const f = el.form;
    if (el.name === 'savings' && f?.dataset.form === 'category') f.querySelector('.cat-dest').hidden = !el.checked;
    if (f?.dataset.form === 'tx' || f?.dataset.form === 'recurring') {
      if (el.name === 'type') {
        $$('.type-seg label', f).forEach((l) => l.classList.toggle('on', l.contains(f.querySelector('[name=type]:checked'))));
        const tr = el.value === 'transfer';
        if (f.dataset.form === 'tx') {
          f.querySelector('.cat-pick').hidden = tr;
          f.querySelector('.to-field').hidden = !tr;
          f.querySelector('.lbl-acc').textContent = tr ? t('De (conta)') : t('Conta / cartão');
          const out = f.querySelector('.from-out');
          out.hidden = !tr;
          if (!tr && f.fromOut.value === '1') { f.fromOut.value = ''; out.classList.remove('on'); }
          updateXfer(f);
          updateDest(f);
        }
        if (!tr) fillCategories(f, '');
        if (f.dataset.form === 'tx' && splitOn(f)) { if (tr) splitClose(f); else splitOpen(f, [{}, {}]); }
      }
      if (el.name === 'destId') el.dataset.touched = '1';
      if (el.name === 'categoryId') {
        $$('.chips.quick .chip', f).forEach((c) => c.classList.toggle('on', c.dataset.id === el.value));
        showCatHint(f);
      }
      if (el.name === 'placeCc') {
        if (el.value === '+') allCountries(el);
        else if (f._place && f._place.country !== el.value) setPlace(f, null);
        if (f.city.value.trim() && !f._place) searchPlace(f);
      }
      if (el.name === 'online' && f.city && !f._place) updatePlace(f);
      if (f.dataset.form === 'tx') {
        if (el.name === 'currency') { f.fx.value = rateFor(el.value); f.fx.dataset.manual = ''; fillFxForDate(f); updateXfer(f); }
        if (el.name === 'currency' && !f.city.value.trim() && ccOfCurrency[el.value]) setCc(f, ccOfCurrency[el.value]);
        if (el.name === 'desc') updatePlace(f);
        if (el.name === 'date' && f.currency.value !== base()) fillFxForDate(f);
        if (el.name === 'date') updateXfer(f);
        if (el.name === 'desc' && !f.categoryId.value) {
          const g = guessCategory(el.value);
          if (g && store.get('categories', g)?.type === f.type.value) { f.categoryId.value = g; fillCategories(f, g); }
        }
        updateFx(f);
      }
    }
    if (f?.dataset.form === 'account' && el.name === 'kind') {
      $$('.kind-seg label', f).forEach((l) => l.classList.toggle('on', l.contains(f.querySelector('[name=kind]:checked'))));
      f.querySelector('.card-fields').hidden = el.value !== 'card';
      updateAcctBal(f);
    }
    if (f?.dataset.form === 'account' && el.name === 'currency') updateAcctBal(f);
    if (f?.dataset.form === 'paystub' && el.name === 'country') {
      $$('.ps-fields', f).forEach((x) => { x.hidden = x.dataset.c !== el.value; });
      checkPaystub(f);
    }
    if (f?.dataset.form === 'investment' && el.name === 'mode') {
      $$('.mode-seg label', f).forEach((l) => l.classList.toggle('on', l.contains(f.querySelector('[name=mode]:checked'))));
      $$('.units-fields', f).forEach((x) => { x.hidden = el.value !== 'units'; });
      $$('.balance-fields', f).forEach((x) => { x.hidden = el.value !== 'balance'; });
    }
    if (f?.dataset.form === 'investment' && el.name === 'symbol' && !f.name.value.trim()) f.name.value = el.value.trim();
    if (f?.dataset.form === 'investment' && el.name === 'market') {
      f.symbol.placeholder = t(MARKET_HINT[el.value]);
      if (MARKET_CURRENCY[el.value]) f.currency.value = MARKET_CURRENCY[el.value];
      if (MARKET_CLASS[el.value]) f.class.value = MARKET_CLASS[el.value];
    }
    if (f?.dataset.form === 'trade') {
      if (el.name === 'side') $$('.side-seg label', f).forEach((l) => l.classList.toggle('on', l.contains(f.querySelector('[name=side]:checked'))));
      updateTradeTotal(f);
    }
    if (f?.dataset.form === 'category' && el.name === 'group') {
      f.querySelector('.new-group').hidden = el.value !== '__new';
    }
    if (f?.dataset.form === 'goalAdd' && el.name === 'mode') {
      $$('.seg label', f).forEach((l) => l.classList.toggle('on', l.contains(f.querySelector('[name=mode]:checked'))));
    }
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset?.input === 'q') { S.q = el.value; render(); }
    if (el.form?.dataset.form === 'trade') updateTradeTotal(el.form);
    if (el.form?.dataset.form === 'investment' && el.name === 'symbol' && !el.form.name.value) { /* nome sugerido abaixo */ }
    if (el.dataset?.input === 'instQ') { S.instQ = el.value; el.form.querySelector('.inst-grid').innerHTML = instGrid(el.form.inst.value); }
    if (el.form?.dataset.form === 'account' && ['openingBalance', 'openingDate', 'bankBalance', 'bankDate'].includes(el.name)) updateAcctBal(el.form);
    if (el.form?.dataset.form === 'paystub') checkPaystub(el.form);
    if (el.name === 'city' && el.form?.querySelector('.place-field')) searchPlace(el.form);
    if (el.form?.dataset.form === 'tx') {
      if (el.name === 'fx') { el.dataset.manual = '1'; const n = el.form.querySelector('.fx-src'); if (n) n.textContent = t('informado manualmente'); }
      if (el.name === 'amount' || el.name === 'fx') updateFx(el.form);
      if (el.name === 'amount' || el.classList.contains('sp-amt')) updateSplit(el.form);
      if (['amount', 'fx', 'toAmount', 'fees'].includes(el.name)) updateXfer(el.form);
    }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    FORMS[f.dataset.form]?.(f, e.submitter);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal();
    if (e.key === 'Enter' && e.target.dataset?.change === 'budget') e.target.blur();
    if ((e.key === 'n' || e.key === 'N') && !e.target.closest('input,textarea,select') && !$('#modal-root').innerHTML && store.ready) {
      e.preventDefault(); openTx();
    }
  });
  // Ícones de instituições: tenta o próximo serviço; sem ícone bom, mostra o monograma.
  const fallback = (img) => {
    const alt = img.dataset.alt;
    if (alt) { img.removeAttribute('data-alt'); img.src = alt; return; }
    const box = img.parentElement;
    if (!box?.dataset.mono) return;
    box.classList.add('mono');
    box.style.background = box.dataset.color;
    box.textContent = box.dataset.mono;
  };
  document.addEventListener('error', (e) => { if (e.target.classList?.contains('logo-img')) fallback(e.target); }, true);
  document.addEventListener('load', (e) => {
    const img = e.target;
    if (img.classList?.contains('logo-img') && img.parentElement?.dataset.mono && img.naturalWidth > 0 && img.naturalWidth < 24) fallback(img);
  }, true);
  // Tooltip dos gráficos (mouse e toque).
  const tip = $('#tip');
  const show = (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (!el) { tip.hidden = true; return; }
    tip.innerHTML = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)) + 'px';
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
  };
  document.addEventListener('touchstart', () => {}, { passive: true }); // liga o :active (resposta ao toque) no iOS
  document.addEventListener('pointerover', show);
  document.addEventListener('pointerdown', show);
  document.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true, capture: true });
}

let toastTimer;
function toast(msg, kind = 'ok') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, kind === 'err' ? 4500 : kind === 'warn' ? 8000 : 2200);
}

init();
