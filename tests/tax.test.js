import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bracketTax, federalIncomeTax, ctTax, ctRecapture, itemized, estimate, quarterlyPlan, TAX } from '../js/tax.js';

const P = TAX[2027].fed, C = TAX[2027].ct;

test('faixas federais 2027 (MFJ): imposto no topo de cada faixa', () => {
  // valores calculados à mão a partir da tabela do Rev. Proc. 2026-35
  assert.equal(Math.round(bracketTax(25600, P.brackets)), 2560);
  assert.equal(Math.round(bracketTax(104050, P.brackets)), 2560 + 9414);
  assert.equal(Math.round(bracketTax(218250, P.brackets)), 11974 + 25124);
  assert.equal(Math.round(bracketTax(416650, P.brackets)), 37098 + 47616);
  assert.equal(Math.round(bracketTax(661375 + 132275, P.brackets)), Math.round(84714 + 0.32 * (529100 - 416650) + 0.35 * (793650 - 529100)));
});

test('ganho de capital empilhado sobre a renda ordinária', () => {
  // 50k ordinário + 100k LTCG: 52.100 a 0% (até 102.100), 47.900 a 15%
  const t = federalIncomeTax(150000, 100000, P);
  assert.equal(Math.round(t), Math.round(bracketTax(50000, P.brackets) + 47900 * 0.15));
  // tudo acima de 633.600 a 20%
  const t2 = federalIncomeTax(800000, 100000, P);
  assert.equal(Math.round(t2), Math.round(bracketTax(700000, P.brackets) + 100000 * 0.20));
});

test('Connecticut: tabela B, devolução da faixa de 2% e recaptura (MFJ)', () => {
  assert.equal(ctTax(60000, C).exemption, 12000);
  assert.equal(ctTax(80000, C).exemption, 0);
  const a = ctTax(305000, C); // 9.500 + 6% de 105k + 500 + 500
  assert.equal(a.initial, 15800); assert.equal(a.addBack, 500); assert.equal(a.recapture, 500); assert.equal(a.tax, 16800);
  assert.equal(ctRecapture(215000), 50);
  assert.equal(ctRecapture(495000), 2300);
  assert.equal(ctRecapture(1075000), 6700);
  assert.equal(ctRecapture(2e6), 6800);
});

test('SALT: teto de 40.804 cai 30% do excesso acima de 510.050, até o piso de 10 mil', () => {
  assert.equal(itemized({ agi: 400000, stateIncomeTax: 30000, propertyTax: 20000 }, P).salt, 40804);
  assert.equal(itemized({ agi: 560050, stateIncomeTax: 30000, propertyTax: 20000 }, P).saltCap, 40804 - 15000);
  assert.equal(itemized({ agi: 900000, stateIncomeTax: 30000, propertyTax: 20000 }, P).salt, 10000);
  assert.equal(itemized({ agi: 200000, charity: 1500 }, P).charity, 500); // piso de 0,5% da AGI
});

test('estimativa: salário do Brasil com trabalho feito daqui é fonte EUA (sem crédito); de fora, gera crédito limitado', () => {
  const base = { wagesUS: 400000, medicareWages: 400000, fedWithheld: 90000, ctWithheld: 24000, medicareWithheld: 400000 * 0.0145 + 0.009 * 200000,
    wagesForeign: 60000, foreignWageTax: 15000, children: 2 };
  const us = estimate(2027, { ...base, foreignWagesSource: 'us' });
  const br = estimate(2027, { ...base, foreignWagesSource: 'foreign' });
  assert.equal(us.income.agi, 460000);
  assert.equal(us.fed.ftc, 0);
  assert.ok(br.fed.ftc > 0 && br.fed.ftc <= 15000);
  assert.ok(br.fed.total < us.fed.total);
  assert.equal(us.fed.ctc, 4600 - 60 * 50); // crédito por filho: 2 × 2.300, menos 50 por mil acima de 400 mil
  // Add'l Medicare: 0,9% sobre 150k acima de 250k; empregador reteve 0,9% sobre 200k
  assert.equal(us.fed.addlMedicare, 1350);
  assert.equal(us.deduction.useItemized, false); // só SALT de 24k < dedução padrão
});

test('pagamentos trimestrais: o que falta é dividido e o atraso passa para a parcela seguinte', () => {
  const q = quarterlyPlan(2027, { required: 100000, withheldProjected: 60000, paidByQuarter: { 1: 5000 }, today: '2027-05-01' });
  assert.equal(q.length, 4);
  assert.equal(q[0].suggested, 10000); assert.equal(q[0].late, true);
  assert.equal(q[1].suggested, 15000);
});

test('leitura de holerite (Brasil) e paystub (EUA)', async () => {
  const { parsePaystub } = await import('../js/tax.js');
  const br = parsePaystub(`DEMONSTRATIVO DE PAGAMENTO DE SALÁRIO
001 SALARIO BASE 30 25.000,00
998 INSS 951,63
999 IRRF 5.800,12
TOTAL DE VENCIMENTOS 25.000,00
TOTAL DE DESCONTOS 7.051,75
LÍQUIDO A RECEBER 17.948,25`);
  assert.equal(br.country, 'BR');
  assert.equal(br.gross, 25000); assert.equal(br.inss, 951.63); assert.equal(br.irrf, 5800.12); assert.equal(br.net, 17948.25);
  const us = parsePaystub(`EARNINGS  Current  YTD
Gross Pay $20,000.00 $40,000.00
401(k) 1,200.00 2,400.00
Medical Pre-Tax 250.00 500.00
Federal Income Tax 4,100.55 8,201.10
Social Security 1,224.50 2,449.00
Medicare 286.38 572.76
CT State Income Tax 1,150.00 2,300.00
Net Pay $11,788.57 $23,577.14`);
  assert.equal(us.country, 'US');
  assert.equal(us.gross, 20000); assert.equal(us.k401, 1200); assert.equal(us.pretax, 250);
  assert.equal(us.fedWh, 4100.55); assert.equal(us.ssWh, 1224.5); assert.equal(us.medWh, 286.38); assert.equal(us.ctWh, 1150); assert.equal(us.net, 11788.57);
});
