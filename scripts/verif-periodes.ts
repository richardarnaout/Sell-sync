/** T-078, tour 4 : mois et années (Ventes, accueil, Analyse). Données inventées. Lancer : npm run verif:periodes. Aucun réseau. */
import assert from 'node:assert/strict';
import { bestOfYear, cumulatedYears, gapWithLastMonth, lastMonths, monthName, rebuyAdvice, salesOfYear, shiftMonth, yearMonths, yearsOf } from '../app/lib/periods';
import { totals, salesOfMonth } from '../app/lib/dashboard';
import { dbToSale, type Sale } from '../app/lib/sales';
import { dbToPurchase } from '../app/lib/stock';
import { DEMO_SALES } from '../app/lib/demo/data';

let passed = 0, failed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log('ok -', name); }
  catch (e) { failed++; console.log('ÉCHEC -', name, '\n   ', String((e as Error).message).split('\n').slice(0, 10).join('\n    ')); }
}
const near = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) < 0.006, `${m} ${a} ≠ ${b}`);
let n = 0;
const sale = (date: string, salePrice: number, purchasePrice: number, x: Partial<Sale> = {}): Sale =>
  ({ id: `s${++n}`, date, article: 'Robe fleurie', category: 'Robes', size: 'M', purchasePrice, salePrice, shippingCost: 0, boosterCost: 0, ...x });
const S = [
  sale('2025-11-30', 20, 12), sale('2025-12-31', 30, 10, { shippingCost: 2 }), sale('2026-01-01', 25, 10), sale('2026-01-31', 18, 20),
  sale('2026-02-28', 40, 0), sale('2026-02-10', 15, 0, { isPersonal: true }), sale('2026-12-01', 22, 9), sale('2026-12-31', 19, 9, { boosterCost: 1 }),
];
const demo = (DEMO_SALES as Record<string, unknown>[]).map((r) => dbToSale(r));

test('décembre + 1 = janvier suivant, janvier − 1 = décembre d’avant', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01'); assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(shiftMonth('2026-01', -13), '2024-12'); assert.equal(shiftMonth('2026-06', 0), '2026-06'); assert.equal(shiftMonth('2025-12', 13), '2027-01');
});
test('aller-retour sur 36 mois, sans jamais sortir de 01 à 12', () => {
  let k = '2024-05'; for (let i = 0; i < 36; i++) { k = shiftMonth(k, 1); assert.match(k, /^\d{4}-(0[1-9]|1[0-2])$/); } assert.equal(k, '2027-05');
  for (let i = 0; i < 36; i++) k = shiftMonth(k, -1); assert.equal(k, '2024-05');
});
test('années : de la première vente à aujourd’hui, sans trou', () => {
  assert.deepEqual(yearsOf([{ date: '2023-04-01' }], '2026-12-23'), [2023, 2024, 2025, 2026]);
  assert.deepEqual(yearsOf([], '2026-01-01'), [2026]); assert.deepEqual(yearsOf(S, '2026-12-23'), [2025, 2026]);
});
test('choix d’une année : ses ventes, rien d’autre', () => {
  assert.deepEqual(salesOfYear(S, 2025).map((s) => s.date), ['2025-11-30', '2025-12-31']); assert.equal(salesOfYear(S, 2026).length, 6); assert.equal(salesOfYear(S, 2024).length, 0);
});
test('31 décembre et 1er janvier tombent dans deux années et deux mois différents', () => {
  assert.equal(yearMonths(S, 2025)[11].count, 1); assert.equal(yearMonths(S, 2026)[0].count, 2); assert.equal(yearMonths(S, 2026)[11].count, 2);
});
for (const [label, list, years] of [['inventées', S, [2025, 2026]], ['démo', demo, yearsOf(demo, '2026-12-23')]] as [string, Sale[], number[]][]) {
  test(`total du mois = somme de ses ventes (${label})`, () => {
    for (const y of years) for (const r of yearMonths(list, y)) {
      let rev = 0, gain = 0, c = 0;
      for (const s of list) if (s.date.startsWith(r.key)) { c++; rev += s.salePrice; if (!s.isPersonal && s.purchasePrice > 0) gain += s.salePrice - s.purchasePrice - s.shippingCost - s.boosterCost; }
      assert.equal(r.count, c, r.key); near(r.revenue, rev, r.key); near(r.profit, gain, r.key);
    }
  });
  test(`total de l’année = somme de ses 12 mois, et toutes les années = toutes les ventes (${label})`, () => {
    let all = 0;
    for (const y of years) {
      const t = totals(salesOfYear(list, y)), m = yearMonths(list, y); assert.equal(m.length, 12);
      near(m.reduce((a, r) => a + r.profit, 0), t.profit); near(m.reduce((a, r) => a + r.revenue, 0), t.revenue); assert.equal(m.reduce((a, r) => a + r.count, 0), t.count); all += t.count;
    }
    assert.equal(all, list.length);
  });
}
test('un mois sans vente vaut zéro, pas NaN', () => { const r = yearMonths(S, 2026)[5]; assert.equal(r.key, '2026-06'); assert.equal(r.count, 0); assert.equal(r.profit, 0); assert.equal(r.revenue, 0); });
test('meilleur mois de l’année, et rien s’il n’y a qu’un mois de ventes ou aucun gain', () => {
  assert.equal(bestOfYear(yearMonths(S, 2026))!.key, '2026-12'); assert.equal(bestOfYear(yearMonths(S, 2025))!.key, '2025-12');
  assert.equal(bestOfYear(yearMonths([sale('2026-03-01', 20, 5)], 2026)), null); assert.equal(bestOfYear(yearMonths([sale('2026-03-01', 5, 20), sale('2026-04-01', 5, 20)], 2026)), null);
});
test('écart avec le mois dernier, à la même date ; en janvier, comparé à décembre', () => {
  const l = [...[1, 5, 10].map((d) => sale(`2026-12-${String(d).padStart(2, '0')}`, 20, 10)), sale('2026-12-28', 90, 10), ...[2, 3, 10].map((d) => sale(`2027-01-${String(d).padStart(2, '0')}`, 25, 10))];
  const g = gapWithLastMonth(l, '2027-01-10')!; near(g.diff, 15); assert.equal(g.month, 'décembre');
});
test('écart : rien sous 3 ventes d’un côté ou de l’autre', () => {
  const l = [sale('2026-12-01', 20, 10), sale('2026-12-02', 20, 10), ...[1, 2, 3].map((d) => sale(`2027-01-0${d}`, 25, 10))]; assert.equal(gapWithLastMonth(l, '2027-01-10'), null); assert.equal(gapWithLastMonth([], '2027-01-10'), null);
});
test('12 derniers mois : janvier commence en février de l’an passé, zéros compris', () => {
  const l = lastMonths(S, '2026-01-15'); assert.equal(l.length, 12); assert.equal(l[0].key, '2025-02'); assert.equal(l[11].key, '2026-01'); assert.equal(l[11].count, 2); assert.equal(l[0].count, 0);
});
test('gain cumulé : décembre = total de l’année, la courbe s’arrête au mois en cours', () => {
  const c = cumulatedYears(S, '2026-12-23'); assert.deepEqual(c.years, ['2025', '2026']); near(c.data[11]['2026'] as number, totals(salesOfYear(S, 2026)).profit);
  const d = cumulatedYears(S.filter((s) => s.date < '2026-03'), '2026-03-02'); assert.equal(d.data[2]['2026'], d.data[1]['2026']); assert.equal(d.data[3]['2026'], undefined);
});
test('à racheter : 3 ventes au moins, gain moyen positif, perso et sans prix d’achat écartés', () => {
  const l = [...[1, 2, 3].map((d) => sale(`2026-05-0${d}`, 20, 10)), sale('2026-05-04', 90, 0), sale('2026-05-05', 90, 0, { isPersonal: true }),
    sale('2026-05-06', 30, 10, { size: 'L' }), sale('2026-05-07', 30, 10, { size: 'L' }), ...[1, 2, 3].map((d) => sale(`2026-06-0${d}`, 5, 10, { size: 'S' })), ...[1, 2, 3].map((d) => sale(`2026-06-0${d}`, 25, 10, { size: '', category: 'Hauts' }))];
  const p = [dbToPurchase({ id: 'p1', user_id: 'u', date: '2026-06-01', article: 'Robe longue', size: 'm', purchase_price: 9 }), dbToPurchase({ id: 'p2', user_id: 'u', date: '2026-06-01', article: 'Robe longue', size: 'L', purchase_price: 9 })];
  const r = rebuyAdvice(l, p, '2026-06-10').categories.filter((x) => x.verdict === 'racheter'); assert.equal(r.length, 1); assert.deepEqual([r[0].category, r[0].size, r[0].sold, r[0].inStock], ['Robes', 'M', 4, 1]); assert.equal(r[0].profitN, 3); near(r[0].profit!, 10);
});
test('à racheter : pas assez de ventes, aucun conseil', () => assert.ok(rebuyAdvice([sale('2026-05-01', 20, 5)], [], '2026-06-10').categories.every((x) => x.verdict === 'attendre')));
test('noms de mois', () => { assert.equal(monthName('2026-01'), 'Janvier'); assert.equal(monthName('2026-12'), 'Décembre'); assert.equal(salesOfMonth(S, '2026-08').length, 0); });

console.log(`\n${passed} tests OK, ${failed} en échec`);
if (failed) process.exit(1);
