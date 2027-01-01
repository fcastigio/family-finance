// Estimativa de imposto de renda — federal (EUA) e Connecticut. Só cálculo, sem tela: testável no Node.
// É uma estimativa para acompanhar o ano e chegar organizado ao preparador; não é a declaração.
//
// Fontes (2027):
//  - Faixas, dedução padrão, crédito por filho, AMT: IRS Rev. Proc. 2026-35 (IR-2026-133, 05/11/2026)
//  - Ganhos de capital 0/15/20%: Rev. Proc. 2026-35
//  - Teto do SALT e redução por renda: IRC §164(b)(7) (OBBBA) — US$ 40.804, a partir de MAGI de US$ 510.050
//  - Teto do Social Security: SSA, 14/10/2026 — US$ 192.300
//  - 401(k): IRS Notice 2026-66 — US$ 25.500
//  - Connecticut: Form CT-1040 TCS (Rev. 12/25). CT não corrige as faixas pela inflação; sem lei nova, valem para 2027.

export const TAX = {
  2027: {
    year: 2027,
    fed: {
      brackets: [ // MFJ: [teto da faixa, alíquota]
        [25600, 0.10], [104050, 0.12], [218250, 0.22], [416650, 0.24], [529100, 0.32], [793650, 0.35], [Infinity, 0.37],
      ],
      std: 33200,
      ltcg: [[102100, 0], [633600, 0.15], [Infinity, 0.20]],
      ctc: 2300, ctcPhaseStart: 400000, // US$ 50 a menos a cada US$ 1.000 acima (não indexado)
      saltCap: 40804, saltPhaseStart: 510050, saltFloor: 10000,
      charityFloorPct: 0.005, charityNonItemizer: 2000,
      medicalFloorPct: 0.075,
      niitRate: 0.038, niitThreshold: 250000,
      addlMedicareRate: 0.009, addlMedicareThreshold: 250000, addlMedicareEmployer: 200000,
      ssWageBase: 192300, ssRate: 0.062, medicareRate: 0.0145,
      k401: 25500,
      safeHarborHighPct: 1.10, safeHarborAgi: 150000, safeHarborCurrentPct: 0.90,
    },
    ct: {
      // Tabela B (MFJ): [teto, base, alíquota, a partir de]
      brackets: [[20000, 0, 0.02, 0], [100000, 400, 0.045, 20000], [200000, 4000, 0.055, 100000], [400000, 9500, 0.06, 200000],
        [500000, 21500, 0.065, 400000], [1000000, 28000, 0.069, 500000], [Infinity, 62500, 0.0699, 1000000]],
      exemption: 24000, exemptionPhaseStart: 48000, // some US$ 1 por US$ 1; zera em US$ 71.000 (o CT arredonda em faixas de US$ 1.000)
      safeHarborPriorPct: 1.0, safeHarborCurrentPct: 0.90,
    },
    due: [ // 1040-ES e CT-1040ES
      { q: 1, date: '2027-04-15', from: '2027-01-01', to: '2027-03-31' },
      { q: 2, date: '2027-06-15', from: '2027-04-01', to: '2027-05-31' },
      { q: 3, date: '2027-09-15', from: '2027-06-01', to: '2027-08-31' },
      { q: 4, date: '2028-01-18', from: '2027-09-01', to: '2027-12-31' },
    ],
    fbar: { aggregate: 10000 },
    f8938: { endOfYear: 100000, anyTime: 150000 }, // casados, declaração conjunta, morando nos EUA
  },
};

export const taxParams = (year) => TAX[year] || null;

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pos = (v) => Math.max(0, Number(v) || 0);

/** Imposto por faixas progressivas ([teto, alíquota]). */
export function bracketTax(income, brackets) {
  let tax = 0, prev = 0;
  for (const [top, rate] of brackets) {
    if (income <= prev) break;
    tax += (Math.min(income, top) - prev) * rate;
    prev = top;
  }
  return tax;
}

/** Alíquota marginal federal para uma renda tributável. */
export const marginalRate = (taxable, brackets) => (brackets.find(([top]) => taxable <= top) || brackets[brackets.length - 1])[1];

/**
 * Imposto federal sobre renda tributável com parte preferencial (dividendos qualificados + ganho de capital de longo prazo),
 * pelo empilhamento da Qualified Dividends and Capital Gain Tax Worksheet.
 */
export function federalIncomeTax(taxable, preferential, P) {
  const pref = Math.min(pos(preferential), pos(taxable));
  const ordinary = pos(taxable) - pref;
  let tax = bracketTax(ordinary, P.brackets);
  let start = ordinary;
  let left = pref;
  for (const [top, rate] of P.ltcg) {
    if (left <= 0) break;
    const room = pos(top - start);
    const take = Math.min(room, left);
    tax += take * rate;
    left -= take; start += take;
  }
  return tax;
}

/** Imposto de Connecticut (CT-1040 TCS): Tabela B + C (devolução da faixa de 2%) + D (recaptura) − crédito pessoal. */
export function ctTax(ctAgi, C) {
  const agi = pos(ctAgi);
  let exemption = C.exemption;
  if (agi > C.exemptionPhaseStart) exemption = pos(C.exemption - Math.ceil((agi - C.exemptionPhaseStart) / 1000) * 1000);
  const taxable = pos(agi - exemption);
  const row = C.brackets.find(([top]) => taxable <= top);
  const initial = row[1] + (taxable - row[3]) * row[2];
  // Tabela C — MFJ: zero até US$ 100.500; +US$ 50 a cada US$ 5.000; máx. US$ 500
  const addBack = agi <= 100500 ? 0 : Math.min(500, 50 * Math.ceil((agi - 100500) / 5000));
  const recapture = ctRecapture(agi);
  // Tabela E (crédito pessoal) é zero acima de US$ 100.500 para MFJ — não se aplica a esta faixa de renda.
  return { exemption, taxable, initial: r2(initial), addBack, recapture, tax: r2(initial + addBack + recapture) };
}

/**
 * Tabela D — recaptura (MFJ), em faixas de US$ 10.000:
 * zero até 210 mil; +50 por faixa até 500 (300–400 mil); +180 por faixa de 400 a 500 mil (2.300 na faixa 490–500 mil);
 * de 500 mil a 1,08 milhão sobe até 6.700 (faixa 1.070–1.080 mil) e fica em 6.800 acima.
 * As linhas exatas acima de 500 mil estão na pág. 4 do CT-1040 TCS; aqui são interpoladas (diferença de poucos dólares).
 */
export function ctRecapture(agi) {
  if (agi <= 210000) return 0;
  const band = (lo) => Math.ceil((agi - lo) / 10000);
  if (agi <= 300000) return Math.min(500, 50 * band(210000));
  if (agi <= 400000) return 500;
  if (agi <= 500000) return 500 + 180 * band(400000);
  if (agi <= 1080000) return Math.round(2300 + (4400 / 58) * band(500000));
  return 6800;
}

/** Valores das deduções itemizadas (Schedule A) com o teto do SALT e o piso das doações. */
export function itemized({ agi, stateIncomeTax = 0, propertyTax = 0, mortgageInterest = 0, charity = 0, medical = 0 }, P) {
  const saltPaid = pos(stateIncomeTax) + pos(propertyTax);
  const cap = Math.max(P.saltFloor, P.saltCap - 0.3 * pos(agi - P.saltPhaseStart));
  const salt = Math.min(saltPaid, cap);
  const charityDed = pos(charity - P.charityFloorPct * agi);
  const medicalDed = pos(medical - P.medicalFloorPct * agi);
  return { saltPaid: r2(saltPaid), saltCap: r2(cap), salt: r2(salt), mortgage: r2(pos(mortgageInterest)), charity: r2(charityDed), medical: r2(medicalDed),
    total: r2(salt + pos(mortgageInterest) + charityDed + medicalDed) };
}

/**
 * Estimativa completa. Tudo em US$.
 * input = {
 *   wagesUS, medicareWages, fedWithheld, ctWithheld, medicareWithheld,
 *   wagesForeign, foreignWageTax, foreignWagesSource: 'us' | 'foreign',
 *   interestUS, interestForeign, foreignPassiveTax, ordDividends, qualDividends, ltcg, stcg, otherIncome,
 *   propertyTax, mortgageInterest, charity, medical, children,
 *   fedEstimatedPaid, ctEstimatedPaid, priorYearFedTax, priorYearCtTax, priorYearAgi
 * }
 */
export function estimate(year, input) {
  const T = taxParams(year);
  if (!T) return null;
  const P = T.fed, C = T.ct;
  const i = { ...input };
  const num = (k) => Number(i[k]) || 0;

  // Renda
  const capNet = num('ltcg') + num('stcg');
  const capAllowed = capNet < 0 ? Math.max(-3000, capNet) : capNet;
  const wages = num('wagesUS') + num('wagesForeign');
  const interest = num('interestUS') + num('interestForeign');
  const dividends = num('ordDividends');
  const agi = wages + interest + dividends + capAllowed + num('otherIncome');

  // Deduções
  const stateIncomeTax = num('ctWithheld') + num('ctEstimatedPaid');
  const item = itemized({ agi, stateIncomeTax, propertyTax: num('propertyTax'), mortgageInterest: num('mortgageInterest'), charity: num('charity'), medical: num('medical') }, P);
  const useItemized = item.total > P.std;
  const deduction = useItemized ? item.total : P.std;
  const nonItemizerCharity = useItemized ? 0 : Math.min(P.charityNonItemizer, pos(num('charity')));
  const taxable = pos(agi - deduction - nonItemizerCharity);

  // Imposto de renda (ordinário + preferencial)
  const prefIncome = pos(num('qualDividends')) + pos(Math.min(num('ltcg'), capNet));
  const incomeTax = federalIncomeTax(taxable, prefIncome, P);

  // Crédito por filho (só a parte não reembolsável importa nesta faixa de renda)
  const ctcFull = num('children') * P.ctc;
  const ctcReduction = agi > P.ctcPhaseStart ? Math.ceil((agi - P.ctcPhaseStart) / 1000) * 50 : 0;
  const ctc = pos(ctcFull - ctcReduction);

  // Crédito de imposto estrangeiro (Form 1116), por categoria, limitado à proporção da renda estrangeira.
  // Salário: só é renda "estrangeira" se o trabalho foi feito fora dos EUA. Trabalho remoto daqui = fonte EUA → sem crédito.
  const share = (foreignIncome) => (taxable > 0 ? Math.min(1, pos(foreignIncome) / Math.max(agi, 1)) : 0);
  const generalForeign = i.foreignWagesSource === 'foreign' ? num('wagesForeign') : 0;
  const generalLimit = incomeTax * share(generalForeign);
  const ftcGeneral = Math.min(pos(num('foreignWageTax')) * (i.foreignWagesSource === 'foreign' ? 1 : 0), generalLimit);
  const passiveLimit = incomeTax * share(num('interestForeign'));
  const ftcPassive = Math.min(pos(num('foreignPassiveTax')), passiveLimit);
  const ftc = ftcGeneral + ftcPassive;

  // Impostos adicionais
  const nii = pos(interest + dividends + capAllowed);
  const niit = P.niitRate * Math.min(nii, pos(agi - P.niitThreshold));
  const addlMedicare = P.addlMedicareRate * pos(num('medicareWages') - P.addlMedicareThreshold);
  // O empregador já retém 0,9% acima de US$ 200 mil por pessoa; isso vem junto com o "Medicare" do contracheque.
  const addlMedicareWithheld = pos(num('medicareWithheld') - P.medicareRate * num('medicareWages'));

  const fedTotal = pos(incomeTax - ctc - ftc) + niit + addlMedicare;
  const fedPaid = num('fedWithheld') + addlMedicareWithheld + num('fedEstimatedPaid');

  // Connecticut (CT AGI ≈ AGI federal; o CT não dá crédito por imposto pago a outro país)
  const ct = ctTax(agi, C);

  const ctPaid = num('ctWithheld') + num('ctEstimatedPaid');

  // Porto seguro para não pagar multa por pagamento estimado insuficiente
  const prior = num('priorYearFedTax');
  const fedRequired = Math.min(P.safeHarborCurrentPct * fedTotal, prior > 0 ? prior * (num('priorYearAgi') > P.safeHarborAgi || !num('priorYearAgi') ? P.safeHarborHighPct : 1) : Infinity);
  const ctPrior = num('priorYearCtTax');
  const ctRequired = Math.min(C.safeHarborCurrentPct * ct.tax, ctPrior > 0 ? ctPrior * C.safeHarborPriorPct : Infinity);

  return {
    year,
    income: { wagesUS: r2(num('wagesUS')), wagesForeign: r2(num('wagesForeign')), interest: r2(interest), dividends: r2(dividends), capital: r2(capAllowed), other: r2(num('otherIncome')), agi: r2(agi) },
    deduction: { useItemized, std: P.std, itemized: item, amount: r2(deduction + nonItemizerCharity), nonItemizerCharity },
    taxable: r2(taxable),
    fed: {
      incomeTax: r2(incomeTax), marginal: marginalRate(taxable, P.brackets), ctc: r2(ctc),
      ftcGeneral: r2(ftcGeneral), ftcPassive: r2(ftcPassive), ftc: r2(ftc),
      ftcUnused: r2(pos(num('foreignWageTax') - ftcGeneral) + pos(num('foreignPassiveTax') - ftcPassive)),
      niit: r2(niit), addlMedicare: r2(addlMedicare),
      total: r2(fedTotal), withheld: r2(num('fedWithheld') + addlMedicareWithheld), estimated: r2(num('fedEstimatedPaid')), paid: r2(fedPaid),
      balance: r2(fedTotal - fedPaid), required: Number.isFinite(fedRequired) ? r2(fedRequired) : null,
      effective: agi > 0 ? fedTotal / agi : 0,
    },
    ct: { ...ct, paid: r2(ctPaid), withheld: r2(num('ctWithheld')), estimated: r2(num('ctEstimatedPaid')), balance: r2(ct.tax - ctPaid), required: Number.isFinite(ctRequired) ? r2(ctRequired) : null },
  };
}

/**
 * Pagamentos trimestrais sugeridos: o que falta para chegar ao valor exigido (porto seguro),
 * descontada a retenção prevista no ano, dividido pelas parcelas que ainda vencem.
 */
export function quarterlyPlan(year, { required, withheldProjected, paidByQuarter = {}, today }) {
  const T = taxParams(year);
  if (!T || required == null) return [];
  const need = pos(required - withheldProjected);
  const per = need / 4;
  let carried = 0;
  return T.due.map((d) => {
    const paid = Number(paidByQuarter[d.q]) || 0;
    const target = per + carried;
    carried = Math.max(0, target - paid);
    return { ...d, suggested: r2(target), paid: r2(paid), late: today > d.date && paid + 0.5 < target, open: r2(Math.max(0, target - paid)) };
  });
}

// ---------- Leitura de contracheque (texto do OCR ou colado) ----------
// Holerite brasileiro: vencimentos, INSS, IRRF, descontos, líquido. Paystub americano: gross, 401(k), impostos, net.
// Em cada linha com a palavra-chave, pega o primeiro valor (a coluna do período; a do acumulado no ano vem depois).
const MONEY_RE = /-?\(?\$?\s?R?\$?\s?\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})\)?|-?\d+[.,]\d{2}/g;

function moneyIn(line, br) {
  const out = [];
  for (const m of line.matchAll(MONEY_RE)) {
    let s = m[0].replace(/[R$\s()]/g, '');
    const neg = s.startsWith('-') || /^\(/.test(m[0]);
    s = s.replace(/^-/, '');
    const usesCommaDecimal = br ? /,\d{2}$/.test(s) : /,\d{2}$/.test(s) && !/\.\d{2}$/.test(s);
    s = usesCommaDecimal ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    const v = Number(s);
    if (Number.isFinite(v) && /[.,]\d{2}$/.test(m[0].replace(/\)$/, ''))) out.push(neg ? -v : v);
  }
  return out;
}

export function parsePaystub(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const all = lines.join(' ');
  const br = /INSS|IRRF|I\.R\.R\.F|vencimentos|proventos|l[ií]quido|holerite|sal[aá]rio/i.test(all) && !/gross pay|net pay|federal/i.test(all);
  const find = (re, pick = 0) => {
    for (const l of lines) {
      if (!re.test(l)) continue;
      const v = moneyIn(l, br);
      if (v.length) return Math.abs(v[Math.min(pick, v.length - 1)]);
    }
    return null;
  };
  if (br) {
    return {
      country: 'BR', currency: 'BRL',
      gross: find(/total\s+(de\s+)?(vencimentos|proventos)|total\s+bruto|sal[aá]rio\s+bruto/i) ?? find(/sal[aá]rio\s+(base|mensal)|^sal[aá]rio/i),
      inss: find(/\bINSS\b/i),
      irrf: find(/\bI\.?R\.?R\.?F\b|imposto\s+de\s+renda/i),
      otherDed: null,
      totalDed: find(/total\s+(de\s+)?descontos/i),
      net: find(/l[ií]quido\s+(a\s+receber|a\s+pagar)?|valor\s+l[ií]quido/i),
    };
  }
  return {
    country: 'US', currency: 'USD',
    gross: find(/gross\s*(pay|earnings|wages)?\b|total\s+earnings/i),
    k401: find(/401\s*\(?k\)?/i),
    pretax: find(/medical|dental|vision|health|fsa|hsa|commuter|section\s*125/i),
    fedWh: find(/fed(eral)?\s*(income\s*)?(tax|withholding|w\/h|fit)|\bFITW?\b/i),
    ssWh: find(/social\s*security|oasdi|fica\s*-?\s*ss/i),
    medWh: find(/medicare|fica\s*-?\s*med/i),
    ctWh: find(/\bCT\b.*(tax|income|w\/h|withholding)|connecticut|state\s*(income\s*)?tax/i),
    net: find(/net\s*pay|net\s*amount|take\s*home/i),
  };
}
