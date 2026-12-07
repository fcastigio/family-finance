import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReceipt, ruleCategory } from '../js/receipt.js';

test('recibo de mercado nos EUA', () => {
  const r = parseReceipt(`STOP & SHOP
Store #0101 Springfield IL
(217) 555-0182
BANANAS 1.29
MILK 2% GAL 4.79
CHICKEN BREAST 12.48
SUBTOTAL 18.56
TAX 0.00
TOTAL $18.56
VISA ****0000 18.56
12/04/2026 10:42 AM
THANK YOU`, { today: '2026-12-06' });
  assert.equal(r.total, 18.56);
  assert.equal(r.currency, 'USD');
  assert.equal(r.date, '2026-12-04');
  assert.equal(r.merchant, 'Stop & Shop');
  assert.equal(ruleCategory(r.merchant), 'c-mercado');
});

test('cupom fiscal brasileiro', () => {
  const r = parseReceipt(`PADARIA BELLA VISTA LTDA
CNPJ 12.345.678/0001-90
Rua das Flores, 100 - Curitiba PR
CUPOM FISCAL ELETRONICO
PAO FRANCES KG 12,90
CAFE EXPRESSO 7,50
QTD TOTAL DE ITENS 2
VALOR TOTAL R$ 20,40
Cartao de Credito 20,40
05/11/2026 08:15`, { today: '2026-12-06' });
  assert.equal(r.total, 20.4);
  assert.equal(r.currency, 'BRL');
  assert.equal(r.date, '2026-11-05');
  assert.equal(r.merchant, 'Padaria Bella Vista');
  assert.equal(ruleCategory(r.merchant), 'c-restaurantes');
});

test('print de pedido online (Amazon)', () => {
  const r = parseReceipt(`Order Details
Order placed December 3, 2026
Order # 112-4455667-8899000
Sold by: Amazon.com Services LLC
Items(s) Subtotal: $42.97
Shipping & Handling: $0.00
Total before tax: $42.97
Estimated tax to be collected: $2.73
Grand Total: $45.70`, { today: '2026-12-06' });
  assert.equal(r.total, 45.7);
  assert.equal(r.date, '2026-12-03');
  assert.match(r.merchant, /Amazon/);
  assert.ok(r.amounts.some((a) => a.value === 42.97));
});

test('total em linha separada e valor com milhar', () => {
  const r = parseReceipt(`Best Buy\nTotal\n$1,249.99\nTax $81.25`, { today: '2026-12-06' });
  assert.equal(r.total, 1249.99);
});

test('sem palavra total: usa o maior valor que não é imposto', () => {
  const r = parseReceipt(`CVS pharmacy\nVitamins 15.99\nShampoo 8.49\nTax 1.94`, { today: '2026-12-06' });
  assert.equal(r.total, 15.99);
  assert.equal(ruleCategory('CVS pharmacy'), 'c-farmacia');
});

test('data futura é ignorada e iFood em reais', () => {
  const r = parseReceipt(`iFood\nPedido entregue\nSubtotal R$ 58,90\nTaxa de entrega R$ 6,99\nTotal R$ 65,89\n04 de dezembro de 2026\nAgendado para 20/12/2026`, { today: '2026-12-06' });
  assert.equal(r.total, 65.89);
  assert.equal(r.currency, 'BRL');
  assert.equal(r.date, '2026-12-04');
});

test('NFS-e de prestador de serviço (texto do OCR, com ruído)', () => {
  const r = parseReceipt(`mr Re i TS cada O
4122023 1714 Usuário 11 222 333/0001-00 - Né e - Nota Fiscal Eletrônica do Servos - São Paulo
PREFEITURA DO MUNICIPIO DE EXEMPLO | goo1a780
SECRETARIA MUNICIPAL DA FAZENDA Gata e Hora de Emissão. |
- [15/03/2023 17:14:20
NOTA FISCAL ELETRÔNICA DE SERVIÇOS - NFES-e [Coan oe sonia
er AB1C-23DE
PRESTADOR DE SERVIÇOS
11.222 3331000100 i cal 3.111.222
15 CLINICA EXEMPLO SAUDE LTDA - ME
R DAS FLORES 00100 - VILA MARIANA - CEP: 04000.000
TOMADOR DE SERVIÇOS
“13 PESSOA EXEMPLO
DISCRIMINAÇÃO DOS SERVIÇOS
- — VALOR TOTAL DO SERVIÇO = RS 512,00
1401 - Manutencao "
OUTRAS INFORMAÇÕES`, { today: '2026-12-06', exclude: ['Pessoa', 'Outra'] });
  assert.equal(r.merchant, 'Clinica Exemplo Saude');
  assert.equal(r.total, 512);
  assert.equal(r.currency, 'BRL');
  assert.equal(r.date, '2023-03-15');
  assert.equal(r.service, 'Manutencao');
});

test('comprovante de Pix e boleto: quem recebeu', () => {
  const pix = parseReceipt(`Comprovante de transferência
Pix enviado
Valor R$ 150,00
Para
MARIA DA SILVA SERVICOS
CPF ***.123.456-**
Instituição NU PAGAMENTOS
De
OUTRA EXEMPLO
05/12/2026 - 14:32`, { today: '2026-12-06', exclude: ['Pessoa', 'Outra'] });
  assert.equal(pix.merchant, 'Maria da Silva Servicos');
  assert.equal(pix.total, 150);
  const bol = parseReceipt(`Comprovante de pagamento de boleto
Beneficiário: ESCOLA PEQUENO SABER LTDA
Pagador: PESSOA EXEMPLO
Data do pagamento 10/11/2026
Valor pago R$ 2.350,00`, { today: '2026-12-06', exclude: ['Pessoa'] });
  assert.equal(bol.merchant, 'Escola Pequeno Saber');
  assert.equal(bol.total, 2350);
  assert.equal(bol.date, '2026-11-10');
});

test('recibo americano com endereço e código no topo', () => {
  const r = parseReceipt(`Trans #4471-AB
TRADER JOE'S #523
100 Main St
Springfield IL 62701
Store #523 (217) 555-4100
SALE TRANSACTION
BANANAS 0.29
TOTAL $23.45
12/01/2026`, { today: '2026-12-06' });
  assert.equal(r.merchant, "Trader Joe's");
});
