// T-078 : conseils tirés des ventes de Khaled (fonctions pures, sans base ni réseau, vérifiées par `npm run verif:t078`).
// Règle commune : trop peu de ventes comparables → rien, plutôt qu'un chiffre fragile.
import type { Sale } from './sales';
import { missingPurchase, saleProfit } from './dashboard';
import { ageDays, type Purchase } from './stock';
import { purchaseOfSale, saleTitle } from './sellArticle';
import { categoryText, cleanArticle, guessCategory, sheinLine, splitModel } from './articleName';
import { priceAdvice, quantile, type PriceAdvice } from './price';

const r2 = (x: number) => Math.round(x * 100) / 100;
const norm = (s: string) => s.trim().toLowerCase();
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Modèle d'une vente : celui de l'achat lié, sinon le début du titre (« NOVVYNE — Robe… », « NOVVYNE Robe… »), sinon ''. */
export function saleModel(s: Sale, p?: Purchase): string {
  if (p?.model) return p.model;
  const t = saleTitle(s, p);
  const dash = t.indexOf(' — ');
  return dash > 0 ? t.slice(0, dash).trim() : splitModel(t).model;
}
/** Catégorie enregistrée, ou déduite du nom quand la vente est restée en « Autre ». */
export const effectiveCategory = (s: Pick<Sale, 'category' | 'article'>) =>
  (!s.category || s.category === 'Autre' ? guessCategory(s.article) : s.category);

// ── Prix conseillé ──
export const MIN_COMPARABLES = 3;
export interface PriceHint { price: number; low: number; high: number; n: number; basis: string }

/**
 * Médiane des ventes passées comparables, du plus proche au plus large : même modèle, puis même catégorie et même taille,
 * puis même catégorie. Moins de 3 ventes à tous les niveaux → null (rien n'est affiché).
 * Une catégorie inconnue (« Autre ») ne sert jamais de comparaison : elle mélange tout.
 */
export function priceHint(sales: Sale[], purchases: Purchase[], item: Pick<Purchase, 'model' | 'article' | 'size'>): PriceHint | null {
  const c = comparables(sales, purchases, item);
  if (!c) return null;
  const p = c.list.map((s) => s.salePrice);
  return { price: r2(median(p)), low: r2(quantile(p, 0.25)), high: r2(quantile(p, 0.75)), n: c.list.length, basis: c.basis };
}

/** T-078 : le conseil complet d'un article (prix du marché, bénéfice, prix minimum), affiché partout où un prix est conseillé. */
export function itemPrice(sales: Sale[], purchases: Purchase[], item: Pick<Purchase, 'model' | 'article' | 'size' | 'purchasePrice'>): PriceAdvice {
  const c = comparables(sales, purchases, { ...cleanArticle(item), size: item.size });
  return priceAdvice(c?.list ?? [], c?.basis ?? '', item.purchasePrice);
}

function comparables(sales: Sale[], purchases: Purchase[], item: Pick<Purchase, 'model' | 'article' | 'size'>): { list: Sale[]; basis: string } | null {
  const pool = sales.filter((s) => !s.isPersonal && s.salePrice > 0);
  const byId = new Map(purchases.map((p) => [p.id, p]));
  const linked = (s: Sale) => (s.id.startsWith('achat-') ? byId.get(s.id.slice(6)) : undefined);
  const cat = guessCategory(item.article);
  const sameCat = cat === 'Autre' ? [] : pool.filter((s) => effectiveCategory(s) === cat);
  const model = item.model && norm(item.model) !== 'shein' ? norm(item.model) : '';
  const tiers: [string, Sale[]][] = [
    [`même ${sheinLine(item.model) ? 'ligne Shein' : 'marque'} (${item.model})`, model ? pool.filter((s) => norm(saleModel(s, linked(s))) === model && (cat === 'Autre' || effectiveCategory(s) === cat)) : []],
    [`${categoryText(cat)} en ${item.size}`, item.size ? sameCat.filter((s) => norm(s.size) === norm(item.size)) : []],
    [categoryText(cat), sameCat],
  ];
  for (const [basis, list] of tiers) {
    if (list.length >= MIN_COMPARABLES) return { list, basis };
  }
  return null;
}

// ── À relancer ──
export const RELAUNCH_DAYS = 30;
export interface RelaunchItem { p: Purchase; days: number; action: string }
/** Articles en stock depuis plus de 30 jours, les plus anciens d'abord, et l'argent qu'ils immobilisent. */
export function relaunch(inStock: Purchase[], now: string, minDays = RELAUNCH_DAYS) {
  const items: RelaunchItem[] = inStock
    .map((p) => ({ p, days: ageDays(p.date, now) }))
    .filter((x) => x.days > minDays)
    .sort((a, b) => b.days - a.days || b.p.purchasePrice - a.p.purchasePrice)
    .map((x) => ({ ...x, action: x.days > 90 ? 'Baisser nettement ou vendre en lot' : x.days > 60 ? 'Baisser un peu et refaire la photo' : "Remonter l'annonce" }));
  return { items, money: r2(items.reduce((a, x) => a + x.p.purchasePrice, 0)) };
}

// ── Ce qui rapporte ──
export type EarnBy = 'marque' | 'taille' | 'achat' | 'categorie';
export interface EarnRow { key: string; count: number; profit: number; revenue: number; avg: number; margin: number; days: number | null; daysN: number }
const BRACKETS: [number, string][] = [[10, 'Moins de 10 €'], [15, '10 à 15 €'], [20, '15 à 20 €'], [30, '20 à 30 €'], [Infinity, '30 € et plus']];

/**
 * Bénéfice moyen par vente, par marque, taille, prix d'achat ou catégorie. Ventes perso et sans prix d'achat exclues.
 * `rows` : groupes d'au moins `min` ventes, classés par bénéfice moyen ; `small` : ventes laissées de côté.
 * Délai = date de vente − date d'achat, seulement pour les ventes liées à un achat (médiane, `daysN` ventes).
 */
export function earners(sales: Sale[], purchases: Purchase[], by: EarnBy, min = MIN_COMPARABLES) {
  const g = new Map<string, { list: Sale[]; days: number[] }>();
  let excluded = 0;
  for (const s of sales) {
    if (s.isPersonal) continue;
    if (missingPurchase(s)) { excluded++; continue; }
    const p = purchaseOfSale(s.id, purchases);
    const key = by === 'marque' ? saleModel(s, p) || 'Sans marque'
      : by === 'taille' ? s.size.trim() || 'Taille non notée'
      : by === 'categorie' ? effectiveCategory(s)
      : BRACKETS.find(([max]) => s.purchasePrice < max)![1];
    const e = g.get(key) ?? { list: [], days: [] };
    e.list.push(s);
    if (p) e.days.push(Math.max(0, ageDays(p.date, s.date)));
    g.set(key, e);
  }
  const all: EarnRow[] = Array.from(g, ([key, { list, days }]) => {
    const profit = list.reduce((a, s) => a + saleProfit(s), 0), rev = list.reduce((a, s) => a + s.salePrice, 0);
    return { key, count: list.length, profit: r2(profit), revenue: r2(rev), avg: r2(profit / list.length), margin: rev ? Math.round((profit / rev) * 100) : 0, days: days.length ? Math.round(median(days)) : null, daysN: days.length };
  });
  const rows = all.filter((r) => r.count >= min).sort((a, b) => b.avg - a.avg || b.count - a.count);
  return { rows, small: all.filter((r) => r.count < min).reduce((a, r) => a + r.count, 0), excluded };
}

// ── À vérifier ──
/** Groupes de ventes identiques (nom, date, prix, taille). Un lot de deux robes pareilles y figure aussi : Khaled tranche. */
export function identicalSales(sales: Sale[], purchases: Purchase[] = []): Sale[][] {
  const g = new Map<string, Sale[]>();
  for (const s of sales) {
    const k = [norm(saleTitle(s, purchaseOfSale(s.id, purchases))), s.date, s.salePrice.toFixed(2)].join('|');
    g.set(k, [...(g.get(k) ?? []), s]);
  }
  return Array.from(g.values()).filter((l) => l.length > 1).sort((a, b) => b[0].date.localeCompare(a[0].date));
}
/** Deux articles de stock distincts vendus au même prix le même jour : ce sont deux vraies ventes, pas un doublon. */
export const surelyDistinct = (group: Sale[]) => group.every((s) => s.id.startsWith('achat-'));
/** Ventes sans taille ; un accessoire (sac, ceinture…) n'en a pas : il n'est pas signalé. */
export const withoutSize = (sales: Sale[]) => sales.filter((s) => !s.size.trim() && effectiveCategory(s) !== 'Accessoires');
/** Ventes comptées une fois par groupe de doublons non confirmés : la 2e ligne d'une même vente ne crée ni « best-seller » ni record. */
export function withoutDoubtful(sales: Sale[], groups: Sale[][]): Sale[] {
  const extra = new Set(groups.flatMap((g) => g.slice(1).map((s) => s.id)));
  return sales.filter((s) => !extra.has(s.id));
}

// ── Objectif du mois ──
export interface MonthGoal { kind: 'benefice' | 'ventes'; value: number }
export function parseGoal(raw: string | null): MonthGoal | null {
  try {
    const g = JSON.parse(raw ?? 'null');
    return g && (g.kind === 'benefice' || g.kind === 'ventes') && Number.isFinite(g.value) && g.value > 0 ? { kind: g.kind, value: g.value } : null;
  } catch { return null; }
}
/** Avancement du mois : fait, reste, et ce qu'il faut par semaine jusqu'à la fin du mois (jour présent compris). */
export function goalProgress(goal: MonthGoal, monthSales: Sale[], now: Date) {
  const done = goal.kind === 'ventes' ? monthSales.length
    : r2(monthSales.reduce((a, s) => a + (s.isPersonal || missingPurchase(s) ? 0 : saleProfit(s)), 0));
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = last - now.getDate() + 1;
  const left = Math.max(0, r2(goal.value - done));
  return { done, left, daysLeft, pct: Math.max(0, Math.min(100, (done / goal.value) * 100)), perWeek: left / Math.max(1, daysLeft / 7) };
}
