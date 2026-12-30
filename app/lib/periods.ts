// T-078 tour 4 : mois et années, seules périodes affichées dans SellSync. Fonctions pures, vérifiées par `npm run verif:periodes`.
// Aucun calcul d'argent ici : tout passe par totals() de dashboard.ts et earners/withoutDoubtful d'insights.ts.
import { totals, salesOfMonth, prevMonthKey, missingPurchase, saleProfit, type Totals } from './dashboard';
import type { Sale } from './sales';
import type { Purchase } from './stock';
import { effectiveCategory, identicalSales, surelyDistinct, withoutDoubtful, RELAUNCH_DAYS } from './insights';
import { cleanName } from './articleName';
import { looksTruncated } from './cleanup';
import { splitStock, purchaseOfSale, saleTitle } from './sellArticle';
import { ageDays, productKey, sheinLink } from './stock';
import { maxBuyPrice, leftAfter, quantile, MIN_PROFIT } from './price';

const p2 = (n: number) => String(n).padStart(2, '0');
export const yearOf = (key: string) => +key.slice(0, 4);
export const monthKey = (year: number, month: number) => `${year}-${p2(month)}`;
export const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
export const MONTHS_SHORT = ['Janv.', 'Févr.', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
export const monthName = (key: string) => MONTHS[+key.slice(5, 7) - 1];

/** Mois décalé de `n` : décembre + 1 = janvier de l'année suivante, janvier − 1 = décembre de l'année d'avant. */
export function shiftMonth(key: string, n: number): string {
  const i = yearOf(key) * 12 + (+key.slice(5, 7) - 1) + n;
  return monthKey(Math.floor(i / 12), (i % 12) + 1);
}

/** Années à proposer, sans trou, de la première vente à aujourd'hui (ou à la dernière vente si elle est plus loin). */
export function yearsOf(sales: { date: string }[], now: string): number[] {
  const ys = sales.map((s) => yearOf(s.date)).filter((y) => y > 1999);
  const from = Math.min(yearOf(now), ...ys), to = Math.max(yearOf(now), ...ys);
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export const salesOfYear = <T extends { date: string }>(sales: T[], year: number) => sales.filter((s) => yearOf(s.date) === year);

export type MonthRow = Totals & { key: string };
/** Les 12 mois d'une année, mois vides compris. */
export const yearMonths = (sales: Sale[], year: number): MonthRow[] =>
  MONTHS.map((_, i) => { const key = monthKey(year, i + 1); return { key, ...totals(salesOfMonth(sales, key)) }; });

/** Meilleur mois de l'année : seulement s'il y a au moins deux mois avec des ventes, et un vrai gain. */
export function bestOfYear(rows: MonthRow[]): MonthRow | null {
  if (rows.filter((r) => r.count > 0).length < 2) return null;
  const best = rows.reduce((a, b) => (b.profit > a.profit ? b : a));
  return best.profit > 0 ? best : null;
}

/** Meilleur mois depuis la première vente, toutes années confondues. Mêmes conditions que bestOfYear. */
export const bestMonth = (sales: Sale[]): MonthRow | null =>
  bestOfYear(Array.from(new Set(sales.map((s) => s.date.slice(0, 7))), (key) => ({ key, ...totals(salesOfMonth(sales, key)) })));

/** Les `n` derniers mois jusqu'au mois `now` compris, mois vides à 0. */
export const lastMonths = (sales: Sale[], now: string, n = 12): MonthRow[] =>
  Array.from({ length: n }, (_, i) => { const key = shiftMonth(now.slice(0, 7), i - n + 1); return { key, ...totals(salesOfMonth(sales, key)) }; });

/** Gain cumulé depuis janvier, une colonne par année. Une courbe s'arrête au mois en cours. */
export function cumulatedYears(sales: Sale[], now: string, max = 3) {
  const years = yearsOf(sales, now).filter((y) => salesOfYear(sales, y).length > 0).slice(-max);
  const data: Record<string, number | string>[] = MONTHS_SHORT.map((name) => ({ name }));
  for (const y of years) {
    let sum = 0;
    yearMonths(sales, y).forEach((r, i) => { sum += r.profit; if (r.key <= now.slice(0, 7) || r.count > 0) data[i][String(y)] = parseFloat(sum.toFixed(2)); });
  }
  return { data, years: years.map(String) };
}

/** Écart de gain avec le mois dernier arrêté à la même date. null sous 3 ventes d'un côté ou de l'autre : trop peu pour comparer. */
export function gapWithLastMonth(sales: Sale[], now: string, min = 3): { diff: number; month: string } | null {
  const prevKey = prevMonthKey(now.slice(0, 7));
  const cur = totals(salesOfMonth(sales, now.slice(0, 7)));
  const prev = totals(salesOfMonth(sales, prevKey).filter((s) => s.date.slice(8, 10) <= now.slice(8, 10)));
  if (cur.count < min || prev.count < min) return null;
  return { diff: cur.profit - prev.profit, month: monthName(prevKey).toLowerCase() };
}

// ── Quoi racheter (T-080, échantillon : pas encore à l'écran) ──
// Le signal principal est la RÉPÉTITION : ce qui s'est déjà vendu plusieurs fois, à quel prix, à quel rythme.
// Limite : l'intervalle entre deux ventes dépend aussi de ce qu'il y avait en stock. Un long trou peut vouloir dire
// « plus rien à vendre » et pas « ça ne se vend plus » : aucune « demande en baisse » n'est donc déduite des dates.
export const ADVICE_MIN = 3;   // sous 3, ni conseil, ni délai
export type Trend = 'hausse' | 'stable' | 'baisse';
export interface RebuyRow {
  level: 'article' | 'categorie';
  label: string; category: string; size: string;
  sold: number;
  price: { median: number; min: number; max: number } | null;   // dès 2 ventes
  profit: number | null; profitN: number;                       // sur les ventes au prix d'achat connu
  interval: number | null;                                      // jours médians entre deux ventes ; 0 = le même jour
  last: string | null;
  trend: Trend | null;                                          // prix, à partir de 4 ventes
  /** Secondaire : « acheté puis vendu en N jours », seulement pour les ventes nées d'un achat du stock (pas le temps en ligne sur Vinted). */
  days: number | null; daysN: number;
  inStock: number; stale: number;                               // stale : en stock depuis plus de 30 jours
  sizes: { size: string; sold: number; inStock: number }[];     // détail par taille d'un même article
  maxBuy: number | null;
  leftAtMax: number | null;                                     // ce qui reste par vente si payé maxBuy
  paid: number | null;                                          // prix d'achat médian des ventes au prix connu
  total: number;                                                // bénéfice gagné en tout (ventes au prix d'achat connu)
  url: string;                                                  // fiche produit à rouvrir ; '' si on n'en a pas
  score: number;
  verdict: 'racheter' | 'eviter' | 'revendu' | 'attendre';
  reason: string;
}

const nameKey = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Un nom assez précis pour désigner un article : entier, au moins 3 mots. « Robe noire » peut être deux robes différentes. */
function preciseName(title: string): string {
  const full = cleanName(title), dash = full.indexOf(' — '), article = dash > 0 ? full.slice(dash + 3) : full;
  return !looksTruncated(article) && nameKey(article).split(' ').length >= 3 ? nameKey(full) : '';
}

export function rebuyAdvice(sales: Sale[], purchases: Purchase[], now: string): { articles: RebuyRow[]; categories: RebuyRow[] } {
  type Item = { title: string; sku: string; link: string; category: string; size: string };
  type G = { label: string; category: string; size: string; list: Sale[]; inStock: Purchase[]; sizes: Map<string, { size: string; sold: number; inStock: number }> };
  const saleItem = (s: Sale): Item => {
    const bought = purchaseOfSale(s.id, purchases), title = saleTitle(s, bought);
    return { title, sku: bought?.sku ?? '', link: productKey(s.productUrl) || productKey(bought?.sheinUrl), category: effectiveCategory(s), size: s.size.trim() };
  };
  const stockItem = (p: Purchase): Item => ({ title: saleTitle({ article: '' }, p), sku: p.sku, link: productKey(p.sheinUrl), category: effectiveCategory({ category: 'Autre', article: p.article }), size: p.size.trim() });

  // Deux lignes identiques le même jour, non confirmées, ne comptent qu'une fois (même règle que les records).
  const counted = withoutDoubtful(sales, identicalSales(sales, purchases).filter((g) => !surelyDistinct(g))).filter((s) => !s.isPersonal && s.salePrice > 0);
  const sold = counted.map((s) => ({ s, item: saleItem(s) }));
  const unsold = splitStock(purchases, sales).inStock.map((p) => ({ p, item: stockItem(p) }));

  // Reconnaître un même article, dans l'ordre : SKU de l'achat, lien produit, nom précis. Un lien ou un nom qui
  // désigne plusieurs références est un doute : on ne regroupe pas. Les tailles sont réunies et détaillées.
  const all = [...purchases.map(stockItem), ...sold.map((x) => x.item)];
  const add = (m: Map<string, Set<string>>, k: string, v: string) => m.set(k, (m.get(k) ?? new Set<string>()).add(v));
  const only = (s: Set<string>) => (s.size === 1 ? Array.from(s)[0] : '');
  const linkSkus = new Map<string, Set<string>>(), names = new Map<string, Set<string>>();
  for (const i of all) if (i.sku && i.link) add(linkSkus, i.link, i.sku);
  const strong = (i: Item) => {
    if (i.sku) return `sku ${i.sku}`;
    if (!i.link) return null;
    const s = linkSkus.get(i.link);
    return !s ? `lien ${i.link}` : only(s) && `sku ${only(s)}`;
  };
  for (const i of all) { const id = strong(i), n = preciseName(i.title); if (id && n) add(names, n, id); }
  const articleKey = (i: Item) => {
    const id = strong(i);
    if (id !== null) return id;
    const n = preciseName(i.title), ids = names.get(n);
    return !n ? '' : ids ? only(ids) : `nom ${n}`;
  };
  const categoryKey = ({ category, size }: Item) => (category === 'Autre' || !size ? '' : `${category}|${size.toUpperCase()}`);

  const build = (level: RebuyRow['level'], keyOf: (i: Item) => string) => {
    const groups = new Map<string, G>();
    const at = (item: Item) => {
      const k = keyOf(item); if (!k) return null;
      const g: G = groups.get(k) ?? { label: level === 'article' ? cleanName(item.title) : item.category, category: item.category, size: item.size, list: [], inStock: [], sizes: new Map() };
      groups.set(k, g); return g;
    };
    const bySize = (g: G, size: string) => {
      const e = g.sizes.get(size.toUpperCase()) ?? { size, sold: 0, inStock: 0 };
      g.sizes.set(size.toUpperCase(), e); return e;
    };
    for (const { s, item } of sold) { const g = at(item); if (g) { g.list.push(s); bySize(g, item.size).sold++; } }
    for (const { p, item } of unsold) { const g = at(item); if (g) { g.inStock.push(p); bySize(g, item.size).inStock++; } }
    return Array.from(groups.values(), (g) => rebuyRow(level, g, purchases, now))
      .sort((a, b) => b.score - a.score || (a.interval ?? Infinity) - (b.interval ?? Infinity) || b.sold - a.sold);
  };
  return {
    articles: build('article', articleKey).filter((r) => r.sold >= 2 || r.verdict === 'eviter'),
    categories: build('categorie', categoryKey),
  };
}

function rebuyRow(level: RebuyRow['level'], g: { label: string; category: string; size: string; list: Sale[]; inStock: Purchase[]; sizes: Map<string, RebuyRow['sizes'][number]> }, purchases: Purchase[], now: string): RebuyRow {
  const mid = (xs: number[]) => (xs.length ? Math.round(quantile(xs, 0.5) * 100) / 100 : null);
  const list = [...g.list].sort((a, b) => a.date.localeCompare(b.date)), n = list.length, prices = list.map((s) => s.salePrice);
  const known = list.filter((s) => !missingPurchase(s));
  const delays = list.flatMap((s) => { const p = purchaseOfSale(s.id, purchases); return p ? [Math.max(0, ageDays(p.date, s.date))] : []; });
  const stale = g.inStock.filter((p) => ageDays(p.date, now) > RELAUNCH_DAYS).length;
  const profit = known.length >= ADVICE_MIN ? mid(known.map(saleProfit)) : null;
  const days = delays.length >= ADVICE_MIN ? mid(delays) : null;
  let trend: Trend | null = null;
  const h = Math.floor(n / 2);
  if (n >= 4 && list[h - 1].date < list[n - h].date) {
    const before = mid(prices.slice(0, h))!, after = mid(prices.slice(n - h))!;
    trend = after >= before * 1.1 ? 'hausse' : after <= before * 0.9 ? 'baisse' : 'stable';
  }
  const s = (x: number) => (x > 1 ? 's' : '');
  let verdict: RebuyRow['verdict'] = 'attendre', reason = '';
  if (stale >= ADVICE_MIN && stale >= n) { verdict = 'eviter'; reason = `${stale} en stock depuis plus de ${RELAUNCH_DAYS} jours, pour ${n} vente${s(n)}`; }
  else if (n === 2) { verdict = 'revendu'; reason = 'déjà revendu 2 fois'; }
  else if (n < ADVICE_MIN) reason = `${n} vente${s(n)} : il en faut ${ADVICE_MIN}`;
  else if (profit === null) reason = 'prix d’achat manquants';
  else if (profit < MIN_PROFIT) { verdict = 'eviter'; reason = 'rapporte peu'; }
  else if (days !== null && days > 2 * RELAUNCH_DAYS) { verdict = 'eviter'; reason = 'part lentement'; }
  else verdict = 'racheter';
  const maxBuy = verdict === 'racheter' ? maxBuyPrice(list) : null;
  const total = Math.round(known.reduce((a, x) => a + saleProfit(x), 0) * 100) / 100;
  // Lien : la vente la plus récente d'abord, puis le stock ; une page de commande n'est pas une fiche produit.
  const fromPurchase = (p: Purchase | undefined) => { const l = p ? sheinLink(p, purchases) : null; return l?.kind === 'product' ? l.url : ''; };
  const links = level === 'article' ? [...[...list].reverse().flatMap((x) => [x.productUrl ?? '', fromPurchase(purchaseOfSale(x.id, purchases))]), ...g.inStock.map(fromPurchase)] : [];
  return {
    level, label: g.label, category: g.category, size: Array.from(g.sizes.values(), (x) => x.size).filter(Boolean).join(', '), sizes: Array.from(g.sizes.values()), sold: n,
    price: n >= 2 ? { median: mid(prices)!, min: Math.min(...prices), max: Math.max(...prices) } : null,
    profit, profitN: known.length,
    interval: n >= 2 ? mid(list.slice(1).map((x, k) => Math.max(0, ageDays(list[k].date, x.date)))) : null,
    last: n ? list[n - 1].date : null, trend, days, daysN: delays.length, inStock: g.inStock.length, stale,
    maxBuy, leftAtMax: maxBuy === null ? null : leftAfter(list, maxBuy),
    paid: known.length >= ADVICE_MIN ? mid(known.map((x) => x.purchasePrice)) : null,
    total, url: links.find((u) => productKey(u)) ?? '',
    // Classement : bénéfice gagné en tout, réduit quand des exemplaires traînent en stock.
    score: profit !== null && n ? (total * n) / (n + stale) : 0, verdict, reason,
  };
}
