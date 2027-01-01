// Cidade do lançamento e gastos por lugar. Lojas e valores inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  setGeoReader, citiesOf, topCities, searchCities, resolveTyped, parseStatementPlace, parseCityCell, parseReceiptPlace, spendByPlace, usedPlaces, placeKey, placeLabel, onlineCity, payeeKey, suggestedGroups, confirmPlace,
} from '../js/places.js';
import { guessMapping, rowsToTx } from '../js/csv.js';
import { cluster, fitBox, projWorld, projCountry, decodeRing } from '../js/spendmap.js';

setGeoReader(async (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const us = await citiesOf('US');
const br = await citiesOf('BR');
const top = await topCities();

test('extrato: cidade e estado no fim da descrição', () => {
  const at = (d, used) => { const p = parseStatementPlace(d, { us, used }); return p && (p.online ? 'online' : `${p.city}|${p.region}|${p.src}`); };
  assert.equal(at('LOJA EXEMPLO #0042 BOULDER CO'), 'Boulder|CO|doc');
  assert.equal(at('PADARIA TESTE Santa Fe NM'), 'Santa Fe|NM|doc');
  assert.equal(at('RESTAURANTE COM NOME LONGBOULDER CO'), 'Boulder|CO|doc'); // 25 letras de loja, coladas na cidade
  assert.equal(at('MERCADO XYZ SAN LUIS OBISCA'), 'San Luis Obispo|CA|doc'); // cortada em 13 letras e colada no estado
  assert.equal(at('LOJA VIRTUAL EXEMPLO.COM CA'), 'online');
  assert.equal(at('ASSINATURA TESTE 800-555-0100 CA'), 'online');
  assert.equal(at('OFICINA TESTE 303-555-0100 CO'), '||doc'); // só o país: o estado pode ser o da sede
  assert.equal(at('SP LOJA INVENTADA BOULDER CO'), 'online');
  assert.equal(at('LOJA EXEMPLO NORTH BOULDER CO'), null); // bairro fora da lista não vira a cidade vizinha
  assert.equal(at('Pagamento sem lugar'), null);
  assert.equal(at('LOJA EXEMPLO BOULDER'), null); // sem estado não adivinha…
  assert.equal(at('LOJA EXEMPLO BOULDER', [{ city: 'Boulder', region: 'CO', country: 'US', lat: 40, lon: -105 }]), 'Boulder|CO|doc'); // …a não ser que já seja usada
});

test('coluna de cidade do CSV (banco americano e a exportação do próprio app)', () => {
  const head = ['Date', 'Payee', 'Address', 'Amount'];
  const raw = [['01/05/2030', 'LOJA', 'BOULDER       CO ', '-10.00']];
  const m = guessMapping(head, raw);
  assert.equal(m.city, 2);
  const r = rowsToTx(raw, m)[0];
  assert.equal(placeLabel(parseCityCell(r.cityText, { us, br, country: 'US' })), 'Boulder, CO');
  const own = guessMapping(['Data', 'Descrição', 'Valor', 'Cidade', 'Estado', 'País', 'Observações'], []);
  assert.deepEqual([own.city, own.region, own.country], [3, 4, 5]);
  assert.equal(placeKey(parseCityCell('Londrina', { us, br, region: 'PR', country: 'BR' })), 'BR|PR|londrina');
  assert.equal(parseCityCell('Online', {}).online, true);
  assert.equal(parseCityCell('', { us, br }), null);
});

test('recibo: cidade da loja, não a de entrega', () => {
  assert.equal(placeLabel(parseReceiptPlace('Loja Teste\n12 Main St\nBoulder, CO 80301\nTotal 9.99', { us, br })), 'Boulder, CO');
  assert.equal(placeLabel(parseReceiptPlace('MERCADO TESTE LTDA\nRua A, 10 - Centro\nLondrina - PR\nTOTAL R$ 10,00', { us, br })), 'Londrina, PR');
  assert.equal(parseReceiptPlace('Order 1\nShip to:\nFulano\nBoulder, CO 80301', { us, br }), null);
});

test('busca: usadas primeiro, acento, nome em português e estado', () => {
  const used = [{ city: 'Bouldertown', region: 'XX', country: 'US' }];
  assert.equal(searchCities('boulder', { used, cities: us, top })[0].city, 'Boulder'); // nome exato ganha
  assert.equal(searchCities('boulde', { used, cities: us, top })[0].city, 'Bouldertown');
  assert.equal(searchCities('sao paulo', { cities: br, top })[0].city, 'São Paulo');
  assert.equal(searchCities('Nova York', { cities: br, top })[0].country, 'US');
  assert.equal(searchCities('Londres', { cities: us, top })[0].country, 'GB');
  assert.equal(searchCities('Portland, ME', { cities: us, top })[0].region, 'ME');
  assert.deepEqual(searchCities('a', { cities: us }), []);
});

test('texto digitado sem escolher sugestão', () => {
  const a = resolveTyped('londrina', 'BR', { cities: br });
  assert.deepEqual([a.city, a.region, a.src], ['Londrina', 'PR', 'user']);
  assert.ok(Number.isFinite(a.lat));
  const b = resolveTyped('Vila Inventada', 'BR', { cities: br });
  assert.deepEqual([b.city, b.country, b.lat], ['Vila Inventada', 'BR', null]);
  assert.equal(resolveTyped('  ', 'BR'), null);
});

test('soma por lugar fecha com o total', () => {
  const P = (city, country, src = 'doc') => ({ city, region: '', country, lat: 1, lon: 1, src });
  const rows = [
    { tx: { id: 'a', place: P('Boulder', 'US') }, v: 10 }, { tx: { id: 'a', place: P('Boulder', 'US') }, v: 5 }, // dividido em duas partes
    { tx: { id: 'b', place: P('Denver', 'US', 'guess') }, v: 20 }, { tx: { id: 'c', place: P('Londrina', 'BR') }, v: 7 },
    { tx: { id: 'd', place: { online: true } }, v: 3 }, { tx: { id: 'e' }, v: 2 }, { tx: { id: 'f', place: { country: 'US', city: '' } }, v: 1 },
    { tx: { id: 'g', place: { ...P('Boulder', 'US'), online: true } }, v: 4 },
  ];
  const s = spendByPlace(rows);
  assert.equal(s.total, 52);
  assert.equal(s.n, 7);
  assert.equal(s.countries.reduce((x, c) => x + c.v, 0) + s.none.v, s.total);
  assert.deepEqual([s.online, s.none], [{ v: 7, n: 2 }, { v: 5, n: 2 }]); // online é um recorte; sem cidade de referência, também conta em "sem cidade"
  const c = s.countries[0];
  assert.deepEqual([c.cc, c.v, c.n, c.guess, c.noCity.v], ['US', 40, 4, 20, 1]);
  assert.deepEqual(c.cities.map((x) => [x.place.city, x.v, x.n, x.online]), [['Denver', 20, 1, 0], ['Boulder', 19, 2, 4]]);
});

test('compra pela internet: guarda a cidade de referência sem deixar de ser online', () => {
  const B = { city: 'Boulder', region: 'CO', country: 'US', lat: 1, lon: 1 };
  assert.equal(placeLabel({ ...B, online: true }), 'Boulder, CO');
  assert.equal(placeLabel({ online: true }), 'Online');
  assert.equal(placeKey({ ...B, online: true }), placeKey(B));
  const txs = [{ date: '2030-01-01', place: { ...B, city: 'Denver', online: true } }, { date: '2030-02-01', place: { ...B, online: true, weak: true, why: 'x' } }, { date: '2030-03-01', place: { ...B, city: 'Aspen' } }];
  assert.deepEqual(onlineCity(txs), { ...B, src: 'guess', online: true });
  assert.equal(onlineCity([{ ...txs[0], currency: 'USD' }, { ...txs[1], currency: 'BRL' }], 'USD').city, 'Denver'); // cada moeda com a sua
  assert.deepEqual(onlineCity([]), { online: true, src: 'guess' });
  assert.equal(usedPlaces(txs).some((p) => p.online || p.why), false);
});

test('sugestões por quem recebeu: juntam códigos diferentes, separam cidades e somem ao confirmar', () => {
  assert.equal(payeeKey('LOJA MARK* 5X4AB SITE.COM/ABWA'), payeeKey('LOJA MARK* 77KQ2 SITE.COM/ABWA'));
  assert.equal(payeeKey('LOJA.COM 800-555-0100 CA'), payeeKey('LOJA.COM'));
  assert.notEqual(payeeKey('LOJA.COM 800-555-0100 CA'), payeeKey('OUTRA.COM/BILL 800-555-0100 CA'));
  const p = (city, x = {}) => ({ city, region: 'CO', country: 'US', lat: 1, lon: 1, src: 'guess', ...x });
  const rows = [
    { tx: { id: 'a', type: 'expense', desc: 'Pix — Fulano Teste', place: p('Boulder', { weak: true, why: 'motivo' }) }, v: 10 },
    { tx: { id: 'b', type: 'expense', desc: 'Pix — Fulano Teste', place: p('Boulder', { weak: true, why: 'motivo' }) }, v: 15 },
    { tx: { id: 'c', type: 'expense', desc: 'Pix — Fulano Teste', place: p('Denver') }, v: 90 },
    { tx: { id: 'd', type: 'expense', desc: 'Loja', place: p('Denver', { src: 'doc' }) }, v: 500 },
    { tx: { id: 'e', type: 'expense', desc: 'Outra' }, v: 500 },
  ];
  const g = suggestedGroups(rows);
  assert.deepEqual(g.map((x) => [x.place.city, x.v, x.txs.length, x.weak, x.why]), [['Denver', 90, 1, false, ''], ['Boulder', 25, 2, true, 'motivo']]);
  const ok = confirmPlace(rows[0].tx.place);
  assert.deepEqual(ok, { city: 'Boulder', region: 'CO', country: 'US', lat: 1, lon: 1, src: 'user' });
  assert.equal(suggestedGroups([{ tx: { ...rows[0].tx, place: ok }, v: 1 }]).length, 0);
});

test('lugares usados: sem repetir, mais recente primeiro', () => {
  const p = (city) => ({ city, region: '', country: 'BR' });
  const u = usedPlaces([{ date: '2030-01-01', place: p('Londrina') }, { date: '2030-02-01', place: p('Maringá') }, { date: '2030-01-15', place: p('Londrina') }, { date: '2030-03-01', place: { online: true } }]);
  assert.deepEqual(u.map((x) => [x.city, x.n]), [['Maringá', 1], ['Londrina', 2]]);
});

test('mapa: bolhas juntas somam, e separam ao aproximar', () => {
  const r = (v) => Math.sqrt(v);
  const pts = [{ sx: 10, sy: 10, v: 100, key: 'a' }, { sx: 14, sy: 10, v: 25, key: 'b' }, { sx: 200, sy: 10, v: 9, key: 'c' }];
  const near = cluster(pts, r);
  assert.deepEqual(near.map((c) => [c.v, c.items.length]), [[125, 2], [9, 1]]);
  const far = cluster(pts.map((p) => ({ ...p, sx: p.sx * 10, sy: p.sy * 10 })), r);
  assert.equal(far.length, 3);
});

test('mapa: projeções, contornos e enquadramento', () => {
  const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
  near(projWorld(0, 0)[0], 0); near(projWorld(0, 0)[1], 0);
  near(projWorld(180, 0)[0] / 180, (2 * Math.sqrt(3)) / (3 * 1.340264), 1e-4); // Equal Earth no equador
  assert.ok(projWorld(0, 60)[1] < 0 && projCountry(0, 60)[1] < projCountry(0, 30)[1]); // norte para cima
  assert.deepEqual(decodeRing([10, 20, 1, 1, -2, 0], 10, (x, y) => [x, y]), [[1, 2], [1.1, 2.1], [0.9, 2.1]]);
  const t = fitBox([0, 0, 10, 10], 200, 100, 0);
  near(t.k, 10); near(t.x, 50); near(t.y, 0);
  const world = JSON.parse(fs.readFileSync(new URL('../geo/world.json', import.meta.url), 'utf8'));
  for (const cc of ['US', 'BR', 'FR', 'PT', 'SG']) assert.ok(world.labels[cc], cc);
  for (const cc of ['US', 'BR', 'FR', 'SG', 'CH']) assert.ok(fs.existsSync(new URL(`../geo/map/${cc}.json`, import.meta.url)), cc);
});
