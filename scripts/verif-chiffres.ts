/**
 * T-078, tour 2 : aucune annonce ne contient vendeur, adresse, e-mail ou téléphone (démo et vraie route, IA factice) ;
 * chaque pourcentage et classement d'Analyse et d'Aujourd'hui est recompté ici, depuis les lignes démo brutes.
 * Lancer : npm run verif:chiffres. Aucun réseau, aucune clé.
 */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { LAYOUTS, SUBJ, FROM } from './fixtures-t078';
import { parseSheinOrder } from '../app/lib/parseShein';
import { CONDITIONS, listingInput, plainAd, safeAd, withCondition } from '../app/lib/listing';
import { MIN_PROFIT, MIN_PROFIT_RATE, priceAdvice, weakText } from '../app/lib/price';
import { dbToSale, today, type Sale } from '../app/lib/sales';
import { dbToPurchase } from '../app/lib/stock';
import { effectiveCategory, earners, identicalSales, itemPrice, priceHint, surelyDistinct } from '../app/lib/insights';
import { cleanArticle } from '../app/lib/articleName';
import { useSalesStats, type SalesStats } from '../app/lib/useSalesStats';
import { totals, salesOfMonth, prevMonthKey, evolutionPct } from '../app/lib/dashboard';
import { DEMO_SALES, DEMO_PURCHASES, demoExtra } from '../app/lib/demo/data';
import { demoAi } from '../app/lib/demo/ai';
import PriceNote from '../app/components/PriceNote';
import { aiDeps } from '../app/lib/ai';
import { POST as listing } from '../app/api/ai/listing/route';
import { POST as analyst } from '../app/api/ai/analyst/route';

let passed = 0, failed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log('ok -', name); }
  catch (e) { failed++; console.log('ÉCHEC -', name, '\n   ', String((e as Error).message).split('\n').slice(0, 14).join('\n    ')); }
}
const near = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) < 0.006, `${m} ${a} ≠ ${b}`);

// ── 1. Annonces ──
const FORBIDDEN: [string, RegExp][] = [
  ['vendeur', /vendu(e?s?)? par|sold by|acme|styles|boutique exemple|ecommerce|\bco\.|limited/i],
  ['adresse', /mills|4th floor|quay|dublin|ireland|d02|x0x0|example street|xx00/i],
  ['e-mail', /@|contact-|example\.com|exemple\.test/i],
  ['téléphone', /\+?353|0{5,}|000 0000/],
  ['shein', /shein/i],
];
const isClean = (where: string, v: unknown) => { const t = JSON.stringify(v); for (const [k, re] of FORBIDDEN) assert.ok(!re.test(t), `${where} : ${k} dans ${t.slice(0, 400)}`); };

/** Nom sale tel que l'ancien import l'enregistrait : tout ce qui précède « SKU » dans le mail, à la suite. */
const rawName = (body: string) => body.split(/SKU:/)[0].replace(/Bonjour,|Numéro de commande\s*:\s*\S+|Date de paiement\s*:\s*\d+\s+\S+\s+\d{4}(?:\s+\d\d:\d\d(?::\d\d)?)?/g, ' ').replace(/\s+/g, ' ').trim();
const row = (id: string, article: string, model = 'SHEIN') => ({ id, date: '2026-12-01', article, model, color: 'Abricot', size: 'M', purchase_price: 15.5, sku: '', order_number: '', status: 'en_stock', photo_url: '' });

const DB = { sales: [] as any[], purchases: [] as any[] };
aiDeps.makeClient = (() => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
  rpc: async () => ({ data: 1, error: null }),
  from: (t: string) => {
    if (t === 'ai_cache') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }), upsert: async () => ({ error: null }) };
    let r = t === 'sales' ? DB.sales : DB.purchases;
    const b: any = { select: () => b, eq: (c: string, v: any) => { r = r.filter((x) => x[c] === v); return b; },
      range: async (f: number, to: number) => ({ data: r.slice(f, to + 1), error: null }), maybeSingle: async () => ({ data: r[0] ?? null, error: null }) };
    return b;
  },
})) as any;
let sent: any = null, echo: string = '';
// Pire cas : l'IA recopie le bloc vendeur partout, même s'il ne lui a pas été envoyé.
aiDeps.object = (async (_s: any, _sys: string, content: any) => { sent = content;
  return { title: `SHEIN ${echo}`.slice(0, 200), description: `Jolie robe. ${echo}\nContactez Contact-TEST@example.com ou +35310000000.`, keywords: ['robe', 'shein', ...(/dublin/i.test(echo) ? ['Dublin'] : []), 'Contact-TEST@example.com', echo.slice(0, 40)] }; }) as any;
aiDeps.text = (async (_sys: string, facts: string) => { sent = facts; return 'Bilan.'; }) as any;
const call = (h: (r: NextRequest) => Promise<Response>, body: unknown) => h(new NextRequest('http://localhost/api/ai/x', {
  method: 'POST', body: JSON.stringify(body), headers: { authorization: 'Bearer good', 'content-type': 'application/json' } }));
const ID = '11111111-1111-1111-1111-111111111111';

const sales: Sale[] = DEMO_SALES.map(dbToSale).map((s) => ({ ...s, category: effectiveCategory(s) }));
const purchases = DEMO_PURCHASES.map(dbToPurchase);

// ── 2. Recompte indépendant, depuis les lignes brutes ──
interface R { id: string; date: string; name: string; sp: number; profit: number; known: boolean; perso: boolean; cat: string; size: string }
const raw: R[] = DEMO_SALES.map((r: any) => {
  const perso = r.is_personal === true, pp = Number(r.purchase_price) || 0, known = !perso && pp > 0, sp = Number(r.sale_price);
  return { id: r.id, date: r.date, name: r.article, sp, known, perso, size: r.size || '', cat: effectiveCategory(dbToSale(r)),
    profit: known ? sp - pp - (Number(r.shipping_cost) || 0) - (Number(r.booster_cost) || 0) : 0 };
});
const sum = (l: R[], f: (r: R) => number) => l.reduce((a, r) => a + f(r), 0);
const refMargin = (l: R[]) => { const k = l.filter((r) => r.known); return (sum(k, (r) => r.profit) / sum(k, (r) => r.sp)) * 100; };
const month = today().slice(0, 7);
const of = (k: string) => raw.filter((r) => r.date.startsWith(k));
const num = (s: string) => Number(s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));

const groups = identicalSales(sales, purchases).filter((g) => !surelyDistinct(g));
let st!: SalesStats;
const hook = (sel: string | null) => { renderToString(createElement(() => { st = useSalesStats(sales, purchases, sel, groups); return null; })); return st; };

(async () => {
  for (const [label, body] of Object.entries(LAYOUTS)) await test(`annonce propre : ${label}`, async () => {
    const parsed = parseSheinOrder(SUBJ, body, '2026-12-21', '', FROM);
    assert.ok(parsed.ok); if (!parsed.ok) return;
    const names = [...parsed.order.items.map((i) => [i.article, i.model]), [rawName(body), 'SHEIN'], [rawName(body), '']];
    for (const [article, model] of names) {
      const r = row(ID, article, model), p = dbToPurchase(r);
      const ad = plainAd(listingInput(p));
      isClean('démo', ad); assert.ok(/robe|ensemble/i.test(ad.title), ad.title); assert.ok(ad.title.length <= 80 && !/taille taille|\b(en|de|à|et|col) taille /i.test(ad.title), ad.title);
      DB.purchases = [r]; DB.sales = []; echo = article;
      const res = await call(listing, { purchase_id: ID });
      assert.equal(res.status, 200);
      isClean('envoyé à l’IA', sent); const out = await res.json(); isClean('rendu par la route', out); assert.ok(!/contactez/i.test(out.description), out.description);
    }
  });
  await test('annonce propre : tous les articles en stock de la démo, par le chemin démo', async () => {
    for (const p of purchases) isClean(p.id, await demoAi('/api/ai/listing', { purchase_id: p.id }));
  });
  await test('un seul prix conseillé par article (stock, vente rapide, annonce)', async () => {
    for (const p of purchases) {
      const ad: any = await demoAi('/api/ai/listing', { purchase_id: p.id });
      const h = priceHint(sales, purchases, { ...cleanArticle(p), size: p.size });
      assert.equal(ad.price.median, h?.price ?? 0, p.article); assert.deepEqual(ad.price, itemPrice(sales, purchases, p));
    }
  });

  await test('prix : robe achetée 6,00 € et robe achetée 21,40 €, même marché, conseils différents', () => {
    // Même jeu que l'écran de démonstration : les lignes de base et celles ajoutées pour T-078.
    const x = demoExtra(), P = [...purchases, ...x.purchases.map(dbToPurchase)], S = [...sales, ...x.sales.map(dbToSale).map((s) => ({ ...s, category: effectiveCategory(s) }))];
    const [cheap, dear] = [6, 21.4].map((c) => P.find((p) => p.purchasePrice === c && p.status === 'en_stock')!);
    const a = itemPrice(S, P, cheap), b = itemPrice(S, P, dear);
    // Recompté à la main sur les ventes de robes de la démo (aucune marque ni taille n'atteint 3 ventes).
    const robes = S.filter((s) => s.salePrice > 0 && !s.isPersonal && s.category === 'Robes').map((s) => s.salePrice).sort((m, n) => m - n);
    const mid = robes.length >> 1, market = robes.length % 2 ? robes[mid] : (robes[mid - 1] + robes[mid]) / 2;
    assert.equal(a.median, market); assert.equal(b.median, market, 'le conseil ne doit pas être gonflé par le prix d’achat');
    assert.equal(a.weak, false); assert.equal(a.min, 11); assert.equal(a.profit, market - 6); assert.equal(weakText(a), '');
    assert.equal(b.weak, true); assert.equal(b.min, 28); assert.equal(b.profit, Math.round((market - 21.4) * 100) / 100);
    assert.equal(b.reached, robes.filter((x) => x >= 28).length);
    assert.equal(a.advised, market); assert.equal(b.advised, null, 'aucun prix conseillé sous le minimum');
    assert.match(weakText(b), /^Article difficile à rentabiliser\. .*23,00 €, soit 1,60 € de bénéfice\. Il faudrait 28,00 € au minimum\./);
    for (const x of [a, b]) { const cost = x === a ? 6 : 21.4; assert.ok(x.min! - cost >= Math.max(MIN_PROFIT, cost * MIN_PROFIT_RATE)); }
  });
  await test('prix conseillé : un seul, jamais sous le minimum ; sinon aucun, et l’écran le dit', async () => {
    const check = (a: ReturnType<typeof itemPrice>, tag: string) => {
      const html = renderToString(createElement(PriceNote, { a })).replace(/<!-- -->/g, '');
      if (a.advised !== null) { assert.equal(a.advised, a.median, tag); assert.ok(a.min === null || a.advised >= a.min, `${tag} : ${a.advised} < ${a.min}`); assert.equal(weakText(a), '', tag); }
      else if (a.n) { assert.ok(a.min !== null && a.median < a.min, tag); assert.match(weakText(a), /difficile à rentabiliser.*au minimum/, tag); assert.match(html, /data-price-note="faible"/); }
      assert.doesNotMatch(html, /conseillé/i, tag);   // le mot n'accompagne que le prix conseillé lui-même
      if (a.advised !== null && a.profit !== null) assert.match(html, /Bénéfice estimé.*si tu vends à/, tag);
    };
    const x = demoExtra(), P = [...purchases, ...x.purchases.map(dbToPurchase)], S = [...sales, ...x.sales.map(dbToSale)];
    const stock = P.filter((p) => p.status === 'en_stock'); assert.ok(stock.length > 10);
    for (const p of stock) { check(itemPrice(S, P, p), p.article); if (!purchases.some((q) => q.id === p.id)) continue; const ad: any = await demoAi('/api/ai/listing', { purchase_id: p.id }); check(ad.price, 'annonce ' + p.article); }
    let none = 0, some = 0;   // achats de 0,10 € à 60 €, trois marchés, frais compris ; les bords sont couverts au centime
    for (const m of [[4, 5, 6], [20, 23.25, 31], [15, 15, 15, 60]]) for (const fee of [0, 2.35]) for (let c = 10; c <= 6000; c += 1) {
      const a = priceAdvice(m.map((v) => ({ salePrice: v, shippingCost: fee, boosterCost: 0 })), 'robes', c / 100);
      if (a.advised === null) { none++; assert.ok(a.median < a.min!); } else { some++; assert.ok(a.advised >= a.min!); }
      if (c % 97 === 0) check(a, `${m} ${fee} ${c}`);
    }
    assert.ok(none > 100 && some > 100); check(priceAdvice([], '', 10), 'sans vente'); check(priceAdvice([{ salePrice: 9, shippingCost: 0, boosterCost: 0 }], 'robes', 10), 'une vente');
  });
  await test('comparables : « bas » ne s’écrit jamais seul (se lisait « prix bas »)', () => {
    const x = demoExtra(), P = [...purchases, ...x.purchases.map(dbToPurchase)], S = [...sales, ...x.sales.map(dbToSale)];
    const jupe = P.find((p) => /^jupe/i.test(cleanArticle(p).article) && p.status === 'en_stock')!; assert.match(itemPrice(S, P, jupe).basis, /jupes et pantalons|même/);
    for (const p of P) assert.doesNotMatch(itemPrice(S, P, p).basis, /(?<!\p{L})bas(?!\p{L})/iu, p.article);
  });
  await test('annonce copiée : aucune ligne vide ni « à préciser »', () => {
    const x = listingInput(dbToPurchase(row(ID, 'Robe midi', 'NOVVYNE')));
    const d = (description: string) => safeAd({ title: 'Robe midi', description, keywords: [] }, x).description;
    assert.equal(d('Robe fluide.\nCouleur : à préciser\nMatière :\nTaille : M\nComposition : non précisée\nMarque : -\nLongueur : N/A'), 'Robe fluide.\nTaille : M');
    assert.equal(d('Robe fluide, taille M, matière à préciser. Coupe midi.'), 'Robe fluide, taille M. Coupe midi.');
    assert.equal(d('Robe fluide à volants.\nTaille : M'), 'Robe fluide à volants.\nTaille : M');
    assert.equal(d('État : à préciser'), 'Robe midi.');
    const bare = plainAd({ ...x, brand: '', color: '', size: '' }).description; assert.equal(bare, 'Robe midi.');
  });
  await test('annonce : une ligne Shein n’est jamais une marque ; une vraie marque reste', async () => {
    for (const l of ['Privé', 'EZwear', 'BAE', 'Frenchy', 'Petite', 'Basics', 'SXY', 'Curve', 'Modely', 'LUNE']) for (const model of [`SHEIN ${l}`, l]) {
      const r = row(ID, 'Robe midi rouge portefeuille', model), x = listingInput(dbToPurchase(r));
      assert.equal(x.brand, '', model); assert.ok(x.line, model);
      const told = new RegExp(`(?<!\\p{L})${l}(?!\\p{L})|marque`, 'iu');
      assert.doesNotMatch(JSON.stringify(plainAd(x)), told, model);
      DB.purchases = [r]; DB.sales = []; echo = 'Robe midi';
      const res = await call(listing, { purchase_id: ID }); assert.equal(res.status, 200);
      assert.doesNotMatch(JSON.stringify(sent), new RegExp(`${l}|Marque :`), `envoyé à l’IA : ${model}`);
    }
    const ai = safeAd({ title: 'Robe Privé rouge', description: 'Robe marque Privé, fluide. Taille M.', keywords: ['privé', 'robe rouge'] }, listingInput(dbToPurchase(row(ID, 'Robe rouge', 'SHEIN Privé'))));
    assert.doesNotMatch(JSON.stringify(ai), /priv/i); assert.match(ai.title, /robe/i);
    const nov = plainAd(listingInput(dbToPurchase(row(ID, 'Robe midi', 'NOVVYNE'))));
    assert.match(nov.title, /^NOVVYNE/); assert.match(nov.description, /Marque : NOVVYNE/); assert.ok(nov.keywords.includes('novvyne'));
  });
  await test('annonce : état jamais inventé, aucune information répétée dans la description', () => {
    const x = listingInput(dbToPurchase(row(ID, 'Robe midi', 'NOVVYNE')));
    const ai = safeAd({ title: 'Robe midi neuve', description: 'Robe fluide. Neuve avec étiquette ! Très bon état. Coupe midi.', keywords: ['robe midi', 'robe neuve'] }, x);
    assert.doesNotMatch(JSON.stringify(ai), /neuve|étiquette|état/i); assert.match(ai.description, /Robe fluide\..*Coupe midi\./);
    for (const none of ['', 'inventé']) assert.equal(withCondition(ai.description, none), ai.description, 'aucune ligne sans choix');
    for (const c of CONDITIONS) assert.ok(withCondition(ai.description, c).endsWith(`État : ${c.toLowerCase()}`));
    for (const p of purchases) {
      const ad = plainAd(listingInput(p)), words = ad.description.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
      assert.equal(new Set(words).size, words.length, ad.description); assert.equal(new Set(ad.keywords).size, ad.keywords.length);
    }
  });

  await test('Analyse : cartes, pour « tout » et pour chaque mois', () => {
    for (const k of [null, ...new Set(raw.map((r) => r.date.slice(0, 7)))]) {
      const l = k ? of(k) : raw, s = hook(k).stats;
      near(s.totalProfit, sum(l, (r) => r.profit), 'bénéfice'); near(s.totalRevenue, sum(l, (r) => r.sp), 'CA');
      near(s.knownRevenue, sum(l.filter((r) => r.known), (r) => r.sp), 'CA de la marge');
      near(s.avgMargin, (s.totalProfit / s.knownRevenue) * 100, 'marge'); near(s.avgMargin, refMargin(l), 'marge');
      near(s.avgSalePrice, sum(l, (r) => r.sp) / l.length, 'moyenne'); assert.equal(s.count, l.length);
    }
  });
  await test('Analyse : « Catégorie à privilégier » = la première de « Ce qui rapporte vraiment »', () => {
    const card = hook(null).stats && hook(null).suggestions.find((s) => s.title === 'Catégorie à privilégier'), top = earners(sales, purchases, 'categorie').rows[0];
    assert.ok(card && top); assert.ok(card.body.startsWith(`« ${top.key} »`), card.body); assert.ok(card.body.includes(top.avg.toFixed(2).replace('.', ',')), card.body); assert.doesNotMatch(card.body, /chiffre d.affaires/);
  });
  await test('Analyse : tableau mensuel, rythme, meilleur mois', () => {
    const s = hook(null), keys = [...new Set(raw.map((r) => r.date.slice(0, 7)))].sort();
    assert.deepEqual(s.monthRows.map((m) => m.key), [...keys].reverse());
    for (const m of s.monthRows) { near(m.margin, refMargin(of(m.key))); near(m.revenue, sum(of(m.key), (r) => r.sp)); near(m.profit, sum(of(m.key), (r) => r.profit)); }
    const done = keys.filter((k) => k < month); assert.ok(done.length >= 3);
    assert.equal(s.goal!.monthsCount, done.length, 'mois terminés'); near(s.goal!.avgRev, sum(raw.filter((r) => r.date < month), (r) => r.sp) / done.length);
    near(s.goal!.avgCount, raw.filter((r) => r.date < month).length / done.length);
    assert.equal(s.bestMonth![1].label.toLowerCase().includes('20'), true);
    near(s.bestMonth![1].profit, Math.max(...keys.map((k) => sum(of(k), (r) => r.profit))));
  });
  await test('Analyse : catégories, tailles, articles les plus vendus, jours', () => {
    const s = hook(null);
    near(s.byCat.reduce((a, c) => a + c.revenue, 0), sum(raw, (r) => r.sp));
    s.byCat.forEach((c, i) => { near(c.revenue, sum(raw.filter((r) => r.cat === c.name), (r) => r.sp), c.name); if (i) assert.ok(s.byCat[i - 1].revenue >= c.revenue); });
    for (const z of s.topSizes) assert.equal(z.count, raw.filter((r) => (r.size || 'N/A') === z.size).length);
    const extra = new Set(groups.flatMap((g) => g.slice(1).map((x) => x.id))), sure = raw.filter((r) => !extra.has(r.id));
    assert.equal(s.doubtfulCount, extra.size);
    s.topArticles.forEach((a, i) => { assert.equal(a.count, sure.filter((r) => r.name === a.name).length, a.name); if (i) assert.ok(s.topArticles[i - 1].count >= a.count); });
    s.byDayOfWeek.forEach((d, i) => assert.equal(d.ventes, raw.filter((r) => (new Date(r.date + 'T12:00').getDay() + 6) % 7 === i).length));
  });
  await test('Suggestions : meilleur ratio = vrai maximum, sans doublon non confirmé ; chaque % se recalcule dans sa phrase', () => {
    const s = hook(null), extra = new Set(groups.flatMap((g) => g.slice(1).map((x) => x.id)));
    // Tour 3 : seulement les articles vendus au moins 3 fois. La démo n'en a aucun : la suggestion doit se taire…
    const ratio = (x: typeof s) => x.suggestions.find((i) => i.title === 'Meilleur ratio de revente');
    const by = new Map<string, number>();
    for (const r of raw.filter((x) => x.known && !extra.has(x.id))) by.set(r.name, (by.get(r.name) ?? 0) + 1);
    assert.equal(!!ratio(s), [...by.values()].some((n) => n >= 3));
    // … et apparaître à la 3e vente, avec le bon chiffre.
    const like = (id: string, article: string, date: string) => ({ ...sales[0], id, article, date, purchasePrice: 5, salePrice: 20, shippingCost: 0, boosterCost: 0, isPersonal: false });
    const at = (n: number) => { let r: any; const l = Array.from({ length: n }, (_, i) => like(`x${i}`, 'Robe test', `2026-11-0${i + 1}`)); renderToString(createElement(() => { r = useSalesStats(l, [], null, []); return null; })); return ratio(r); };
    assert.equal(at(2), undefined); assert.match(at(3)!.body, /Robe test.*45,00.*60,00.*75.*3 ventes/);
    let n = 0;
    for (const x of s.suggestions) {
      const pc = x.body.match(/(\d+(?:,\d+)?)\s*%/); if (!pc) continue; n++;
      const eur = [...x.body.matchAll(/(\d[\d\s\u00a0\u202f]*(?:,\d+)?)\s*€/g)].map((m) => num(m[1]));
      assert.ok(eur.length >= 2, x.body);
      assert.ok(Math.abs((eur[0] / eur[1]) * 100 - num(pc[1])) <= (pc[1].includes(',') ? 0.06 : 0.6), x.body);
    }
    assert.ok(n >= 1);
    const rec = s.suggestions.find((x) => x.title === 'Ta vente la plus rentable');
    if (rec) assert.ok(rec.body.includes(raw.reduce((a, b) => (b.profit > a.profit ? b : a)).name));
  });
  await test('Ce qui rapporte vraiment : bénéfice, ventes et marge de chaque ligne', () => {
    for (const by of ['categorie', 'taille', 'achat', 'marque'] as const) for (const r of earners(sales, purchases, by).rows) {
      assert.ok(Math.abs((r.profit / r.revenue) * 100 - Number(r.margin)) <= 0.51, `${by} ${r.key}`); near(r.avg, r.profit / r.count, r.key);
      if (by === 'categorie') { const l = raw.filter((x) => x.known && x.cat === r.key); assert.equal(l.length, r.count); near(r.revenue, sum(l, (x) => x.sp)); near(r.profit, sum(l, (x) => x.profit)); }
    }
  });
  await test('Aujourd’hui : bénéfice, CA, marge du mois, évolution à la même date', () => {
    const cur = totals(salesOfMonth(sales, month)), l = of(month), day = today().slice(8);
    near(cur.profit, sum(l, (r) => r.profit)); near(cur.revenue, sum(l, (r) => r.sp)); near(cur.margin, refMargin(l)); near(cur.margin, (cur.profit / cur.knownRevenue) * 100);
    const pk = prevMonthKey(month), prev = totals(salesOfMonth(sales, pk).filter((s) => +s.date.slice(8) <= +day));
    const ref = sum(of(pk).filter((r) => r.date.slice(8) <= day), (r) => r.sp);
    near(prev.revenue, ref); if (ref) near(evolutionPct(cur.revenue, prev.revenue)!, (sum(l, (r) => r.sp) / ref - 1) * 100);
  });
  await test('Bilan du mois : meilleures et moins rentables recomptées, démo et vraie route', async () => {
    DB.sales = DEMO_SALES; DB.purchases = DEMO_PURCHASES;
    for (const k of [...new Set(raw.map((r) => r.date.slice(0, 7)))]) {
      const res = await call(analyst, { month: k }); assert.equal(res.status, 200);
      for (const rep of [await demoAi('/api/ai/analyst', { month: k }) as any, await res.json() as any]) {
        const l = of(k).filter((r) => r.known).sort((a, b) => b.profit - a.profit);
        const best = rep.best.map((x: any) => x.profit), worst = rep.worst.map((x: any) => x.profit);
        best.forEach((v: number, i: number) => near(v, l[i].profit, `${k} meilleure ${i}`));
        [...worst].sort((a, b) => a - b).forEach((v: number, i: number) => near(v, l[l.length - 1 - i].profit, `${k} pire ${i}`));
        for (const x of [...rep.best, ...rep.worst]) { const o = raw.find((r) => r.id === x.id)!; near(x.salePrice, o.sp); near(x.profit, o.profit); assert.ok(Math.abs(x.margin - (o.profit / o.sp) * 100) < 0.06); }
        assert.ok(l.length < 2 || best.length > 0);
        assert.equal(new Set([...rep.best, ...rep.worst].map((x: any) => x.id)).size, best.length + worst.length, 'jamais dans les deux listes');
      }
      const facts = JSON.parse(sent); assert.equal(facts.mois, k); assert.ok(!/@|dublin|\+353/i.test(sent));
      facts.meilleurs.forEach((x: any, i: number) => near(x.benefice, of(k).filter((r) => r.known).sort((a, b) => b.profit - a.profit)[i].profit));
    }
  });

  console.log(`\n${passed} tests OK, ${failed} en échec`);
  if (failed) process.exit(1);
})();
