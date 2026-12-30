/**
 * T-078 : noms Shein avec bloc vendeur, marque inconnue, catégorie, nettoyage, conseils et chiffres.
 * Lancer : npm run verif:t078. Sans base ni réseau, vendeurs et coordonnées inventés.
 */
import assert from 'node:assert/strict';
import { parseSheinOrder, splitModel } from '../app/lib/parseShein';
import { knownProfit, parseSalesCSV, salesToCSV, dbToSale, type Sale } from '../app/lib/sales';
import { dbToPurchase, type Purchase, duplicatePurchase } from '../app/lib/stock';
import { guessCategory } from '../app/lib/articleName';
import { applyClean, cleanupRows, retype, undoClean } from '../app/lib/cleanup';
import { earners, goalProgress, identicalSales, parseGoal, priceHint, relaunch, surelyDistinct } from '../app/lib/insights';
import { saleForArticle, saleTitle } from '../app/lib/sellArticle';
import { groupByMonth } from '../app/lib/stats';
import { SUBJ, FROM, N1, N2, LAYOUTS } from './fixtures-t078';
import { createDemoClient } from '../app/lib/demo/client';

let passed = 0;
let failed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log('ok -', name); }
  catch (e) { failed++; console.log('ÉCHEC -', name, '\n   ', String((e as Error).message).split('\n').slice(0, 12).join('\n    ')); }
}

async function testAsync(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log('ok -', name); }
  catch (e) { failed++; console.log('ÉCHEC -', name, '\n   ', String((e as Error).message).slice(0, 600)); }
}

// ── A. Bloc vendeur du mail Shein ──
for (const [label, body] of Object.entries(LAYOUTS)) {
  test(`A : ${label}`, () => {
    const r = parseSheinOrder(SUBJ, body, '2026-12-21', '', FROM);
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.deepEqual(
      r.order.items.map((i) => [i.model, i.article, i.color, i.size, i.quantity, i.unitPrice]),
      [['NOVVYNE', N1, 'Abricot', 'M', 2, 15.5], ['Elenzga', N2, 'Noir', 'L', 1, 22.1]],
    );
    assert.equal(r.order.orderNumber, 'GSO1TEST0000AB1');
    assert.equal(r.order.date, '2026-12-21');
  });
}

test('A : marque inconnue reconnue, nom commun jamais pris pour une marque', () => {
  const m = (s: string) => splitModel(s).model;
  assert.equal(m('Zorvanna Manteau long en laine'), 'Zorvanna');
  assert.equal(m('EMERY ROSE Robe fleurie'), 'EMERY ROSE');
  assert.equal(m('Kimblee Élégante robe de soirée'), 'Kimblee');
  assert.equal(m('SHEIN Zorvanna Robe midi'), 'SHEIN Zorvanna');
  for (const s of ['Robe longue noire', 'Manteau court ajusté', 'ROBE LONGUE NOIRE', 'Élégante robe de soirée', 'Petite Robe noire', 'Nouvelle Robe d\'été',
    'Femme Robe longue', 'Vintage Robe à pois', 'Noire Robe', '2 pièces Ensemble', 'Lot de 2 Tops', "d'hiver", 'ras-du-cou', 'Automne Hiver Manteau', 'Sexy Top dos nu', 'taille cintrée, coupe trapèze', 'Mini Jupe plissée', "Vêtement d'extérieur", 'Chic Blazer cintré', 'Pull doux', 'Col montant Robe pull']) {
    assert.equal(m(s), '', s);
  }
  assert.equal(m('SHEIN MANTEAU long'), 'SHEIN');
});


// ── Catégorie, nettoyage, conseils, CSV ──
const V = (id: string, o: Partial<Sale> = {}): Sale => ({ id, date: '2026-11-10', article: 'Robe', category: 'Robes', size: 'M', purchasePrice: 10, salePrice: 20, shippingCost: 0, boosterCost: 0, ...o });
const AA = (id: string, o: Partial<Purchase> = {}): Purchase => ({ id, date: '2026-10-01', article: 'Robe', model: '', color: '', size: 'M', purchasePrice: 10, sku: '', orderNumber: '', status: 'en_stock', ...o } as Purchase);
const POLLUTED = 'Vendu par: BOUTIQUE EXEMPLE CO., LIMITED ;1 Example Street, Dublin 2, D02 XX00, Ireland ;contact@exemple.test ;+35300000000 NOVVYNE Robe élégante pour femme, taille cintrée, coupe trapèze';

test('C : catégorie déduite du nom', () => {
  const want: [string, string][] = [['Robe longue avec ceinture', 'Robes'], ['Robes à pois', 'Robes'], ['Manteau à capuche', 'Manteaux'], ['Jupe plissée', 'Bas'], ['taille cintrée, coupe trapèze', 'Autre'], ["d'hiver", 'Autre'], ['Robe pull grise', 'Robes'], ['NOVVYNE Robe élégante', 'Robes']];
  for (const [n, c] of want) assert.equal(guessCategory(n), c, n);
});
test('B : nettoyage proposé, nom coupé jamais inventé', () => {
  const rows = cleanupRows([AA('1', { article: POLLUTED }), AA('2', { article: "d'hiver", status: 'vendu' }), AA('3', { article: 'Robe saine', model: 'Aloruh' })],
    [V('achat-2', { article: "d'hiver", category: 'Autre' }), V('v1', { article: 'Robe à pois', category: 'Autre' }), V('v2', { article: 'jolie trouvaille', category: 'Hauts' })]);
  assert.deepEqual(rows.map((r) => [r.key, r.ready]).sort(), [['a-1', true], ['a-2', false], ['v-v1', true]]);
  const a = rows.find((r) => r.key === 'a-1')!;
  assert.equal(a.after.model, 'NOVVYNE'); assert.equal(a.after.article, 'Robe élégante pour femme, taille cintrée, coupe trapèze');
  assert.equal(rows.find((r) => r.key === 'v-v1')!.after.category, 'Robes');
});
test('prix conseillé : médiane, nombre affiché, rien sous 3 ventes', () => {
  const sales = [15, 20, 30, 40].map((p, i) => V('h' + i, { salePrice: p }));
  const h = priceHint(sales, [], { model: '', article: 'Robe bleue', size: 'M' })!;
  assert.equal(h.price, 25); assert.equal(h.n, 4);
  assert.equal(priceHint(sales.slice(0, 2), [], { model: '', article: 'Robe', size: 'M' }), null);
  assert.equal(priceHint(sales, [], { model: '', article: 'objet inconnu', size: 'M' }), null);
});
test('à relancer : ancienneté et argent immobilisé', () => {
  const r = relaunch([AA('1', { date: '2026-10-01', purchasePrice: 12.5 }), AA('2', { date: '2026-11-08' }), AA('3', { date: '2026-08-01', purchasePrice: 7.4 })], '2026-11-10');
  assert.deepEqual(r.items.map((x) => [x.p.id, x.days]), [['3', 101], ['1', 40]]); assert.equal(r.money, 19.9);
});
test('ce qui rapporte : recompté à la main', () => {
  const e = earners([V('achat-1', { salePrice: 25 }), V('b', { salePrice: 22 }), V('c', { salePrice: 16 }), V('d', { purchasePrice: 0 }), V('e', { size: 'L' })], [AA('1')], 'taille');
  assert.equal(e.rows.length, 1); assert.equal(e.rows[0].profit, 33); assert.equal(e.rows[0].avg, 11); assert.equal(e.rows[0].margin, 52); // 33 / 63
  assert.equal(e.rows[0].days, 40); assert.equal(e.rows[0].daysN, 1); assert.equal(e.small, 1); assert.equal(e.excluded, 1);
});
test('ventes identiques : deux articles de stock distincts ne sont pas des doublons', () => {
  const g = identicalSales([V('a'), V('b'), V('c', { salePrice: 21 })]); assert.equal(g.length, 1); assert.equal(surelyDistinct(g[0]), false);
  assert.equal(surelyDistinct([V('achat-1'), V('achat-2')]), true);
});
test('objectif du mois', () => {
  const g = goalProgress({ kind: 'benefice', value: 100 }, [V('a'), V('b', { purchasePrice: 0 }), V('c', { salePrice: 40 })], new Date(2026, 10, 17));
  assert.equal(g.done, 40); assert.equal(g.left, 60); assert.equal(g.daysLeft, 14); assert.equal(g.perWeek, 30);
  assert.equal(parseGoal('{"kind":"ventes","value":-3}'), null); assert.equal(parseGoal('cassé'), null);
});
test('bénéfice connu : une vente sans prix d’achat ne compte pas 100 %', () => {
  assert.equal(knownProfit(V('a', { purchasePrice: 0 })), 0); assert.equal(knownProfit(V('a', { shippingCost: 1.5 })), 8.5);
  assert.equal(groupByMonth([V('a'), V('b', { purchasePrice: 0 })], knownProfit)[0][1].profit, 10);
});
test('A : vendre un article au nom encore brut ne recopie pas le bloc vendeur', () => {
  const p = { id: 'x', article: 'Vendu par: BOUTIQUE EXEMPLE CO., LIMITED ;1 Example Street, Dublin 2, D02 XX00, Ireland ;contact@exemple.test ;+35300000000 NOVVYNE Robe élégante, coupe trapèze', model: '', size: 'M', purchasePrice: 10 } as Purchase;
  const s = saleForArticle(p, 25, '2026-12-22');
  assert.equal(s.article, 'NOVVYNE — Robe élégante, coupe trapèze'); assert.equal(s.category, 'Robes'); assert.equal(saleTitle(s, p), s.article);
});
test('Dupliquer : date du jour, sans numéro de commande, SKU et photo gardés', () => {
  const p = { id: 'x', date: '2026-11-24', article: 'Robe', model: 'NOVVYNE', color: 'Noir', size: 'M', purchasePrice: 12.5, sku: 'sz1', orderNumber: 'GSO1', status: 'vendu', photoUrl: 'https://img.ltwebstatic.com/a.jpg' } as Purchase;
  assert.deepEqual(duplicatePurchase(p, 'y', '2026-12-30'), { ...p, id: 'y', date: '2026-12-30', orderNumber: '', status: 'en_stock' });
  assert.equal(p.orderNumber, 'GSO1');
});
test('CSV : Excel français, formule neutralisée, retour identique', () => {
  const src = [V('a', { article: 'Robe "été", col V ; bleue', purchasePrice: 12.49, salePrice: 24.9 }), V('b', { article: '=1+1' })];
  const csv = salesToCSV(src); assert.ok(csv.startsWith('\uFEFF')); assert.ok(csv.includes('24,90')); assert.ok(csv.includes("'=1+1"));
  const back = parseSalesCSV(csv); assert.equal(back.length, 2); assert.equal(back[0].article, src[0].article); assert.equal(back[0].salePrice, 24.9); assert.equal(back[0].purchasePrice, 12.49);
});
(async () => {
  const db = createDemoClient({ extra: true }), rows = cleanupRows(((await db.from('purchases').select('*')).data as any[]).map(dbToPurchase), ((await db.from('sales').select('*')).data as any[]).map(dbToSale));
  const names = async () => JSON.stringify([(await db.from('purchases').select('*')).data, (await db.from('sales').select('*')).data]);
  const start = await names();
  await testAsync('B : écrire puis annuler rend la base d’origine', async () => {
    const cut = retype(rows.find((r) => r.before.article === "d'hiver")!, { article: "Manteau long d'hiver" });
    assert.equal(cut.after.category, 'Manteaux');
    for (const r of [rows.find((x) => x.after.model === 'NOVVYNE')!, cut]) assert.equal((await applyClean(db, r)).ok, true);
    assert.notEqual(await names(), start);
    const v = ((await db.from('sales').select('*')).data as any[]).find((x) => x.id === cut.saleId); assert.equal(v.article, "Aloruh — Manteau long d'hiver");
    assert.equal((await applyClean(db, cut)).ok, false, 'nom changé entre-temps : refusé');
    for (const r of [rows.find((x) => x.after.model === 'NOVVYNE')!, cut]) assert.equal((await undoClean(db, r)).ok, true);
    assert.equal(await names(), start);
  });

console.log(`\n${passed} tests OK, ${failed} en échec`);
if (failed) process.exit(1);
})();
