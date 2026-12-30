// Calculs de l'IA « sans IA » (T-031.2) : prix conseillé, stock dormant, bilan du mois.
// Fonctions pures, vérifiées par `npm run verif:ia`. L'IA ne fait JAMAIS de calcul.
import type { Sale } from './sales';
import { totals, missingPurchase, saleProfit, type Totals } from './dashboard';
import { ageDays, type Purchase } from './stock';
import { categoryText, cleanArticle, cleanName } from './articleName';
import { priceAdvice, type PriceAdvice } from './price';
import { looksTruncated, nameToComplete } from './cleanup';
import { articleTitle, purchaseOfSale, saleTitle } from './sellArticle';

export const DORMANT_DAYS = 45;
export const MIN_SIZE_COMPARABLES = 3; // en dessous, on élargit à la catégorie seule

const r2 = (x: number) => Math.round(x * 100) / 100;

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Prix conseillé = médiane des ventes comparables (catégorie + taille ; sinon catégorie seule
 * quand il y a moins de 3 comparables avec la taille). Fourchette = 25e et 75e percentile.
 * Bénéfice attendu = médiane − prix d'achat − frais médians des comparables (null sans prix d'achat).
 * Articles perso et ventes à 0 € exclus.
 */
export function suggestPrice(sales: Sale[], category: string, size: string, purchasePrice?: number | null): PriceAdvice {
  const pool = sales.filter(s => !s.isPersonal && s.salePrice > 0 && norm(s.category) === norm(category));
  const sameSize = size ? pool.filter(s => norm(s.size) === norm(size)) : [];
  const bySize = sameSize.length >= MIN_SIZE_COMPARABLES;
  return priceAdvice(bySize ? sameSize : pool, `${categoryText(category)}${bySize ? ` en ${size}` : ''}`, purchasePrice);
}

export interface DormantItem {
  id: string; article: string; color: string; size: string;
  days: number; purchasePrice: number; action: string; incomplete: boolean;
}

/** Stock en_stock acheté il y a plus de `minDays` jours, du plus ancien au plus récent. */
export function dormantStock(purchases: Purchase[], now: string, minDays = DORMANT_DAYS): DormantItem[] {
  return purchases
    .filter(p => p.status === 'en_stock')
    .map(p => ({ p, days: ageDays(p.date, now) }))
    .filter(x => x.days > minDays)
    .sort((a, b) => b.days - a.days)
    .map(({ p, days }) => ({
      id: p.id, article: articleTitle(cleanArticle(p)), color: p.color, size: p.size, days, purchasePrice: p.purchasePrice, incomplete: looksTruncated(cleanArticle(p).article),
      action: days > 90 ? 'Baisser le prix de 20 % ou le mettre dans un lot'
        : days > 60 ? 'Baisser le prix de 10 % et remonter l\'annonce'
        : 'Remonter l\'annonce (renouveler photos et titre)',
    }));
}

export interface RankedSale { id: string; article: string; category: string; size: string; date: string; salePrice: number; profit: number; margin: number; incomplete: boolean }

/** Ventes de revente au prix d'achat connu, de la plus rentable (en euros) à la moins rentable. */
export function rankSales(sales: Sale[], purchases: Purchase[] = []): RankedSale[] {
  return sales.filter(s => !s.isPersonal && !missingPurchase(s)).map(s => ({
    id: s.id, article: cleanName(saleTitle(s, purchaseOfSale(s.id, purchases))), category: s.category, size: s.size, date: s.date,
    salePrice: r2(s.salePrice), profit: r2(saleProfit(s)), margin: s.salePrice ? Math.round((saleProfit(s) / s.salePrice) * 1000) / 10 : 0,
    incomplete: nameToComplete(cleanName(saleTitle(s, purchaseOfSale(s.id, purchases))), s),
  })).sort((a, b) => b.profit - a.profit || b.margin - a.margin || a.article.localeCompare(b.article));
}

export interface MonthReport { totals: Totals; best: RankedSale[]; worst: RankedSale[] }

/**
 * Bilan d'un mois AAAA-MM : totaux (mêmes formules que le tableau de bord), 3 ventes les plus rentables, 3 les moins rentables.
 * T-078 : de vraies ventes, une ligne chacune (avant : des regroupements catégorie + taille, invérifiables à l'écran).
 */
export function monthReport(sales: Sale[], month: string, purchases: Purchase[] = []): MonthReport {
  const ms = sales.filter(s => s.date.slice(0, 7) === month);
  const c = rankSales(ms, purchases);
  const best = c.slice(0, 3);
  const worst = c.slice(best.length).reverse().slice(0, 3); // jamais la même vente des deux côtés
  return { totals: totals(ms), best, worst };
}

// Catégorie probable d'un achat : une seule règle pour toute l'appli (T-078).
export { guessCategory } from './articleName';

/** Date du jour AAAA-MM-JJ (heure locale) ; injectable pour les tests. */
export const today = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
