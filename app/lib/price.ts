/**
 * T-078 : LE prix conseillé, calculé ici et nulle part ailleurs (carte du Stock, annonce, vente rapide, « Conseiller un prix »).
 * Le conseil est le prix du marché : la médiane des ventes comparables. Il n'est jamais gonflé pour couvrir un achat cher.
 * Tour 5 : si ce prix est sous le minimum d'un bénéfice correct, il n'y a PAS de prix conseillé (`advised` null) :
 * l'écran donne le prix des ventes comparables, le minimum, et dit que l'article est difficile à rentabiliser.
 */
export const MIN_PROFIT = 5;        // euros
export const MIN_PROFIT_RATE = 0.3; // part du prix d'achat
export const PRICE_RULE = `Règle : un bénéfice correct, c’est au moins ${MIN_PROFIT} € et au moins ${MIN_PROFIT_RATE * 100} % du prix d’achat, frais habituels déduits.`;

export interface PriceAdvice {
  median: number; low: number; high: number; n: number; basis: string;
  /** Le seul prix à présenter comme conseillé ; null sans vente comparable, ou si la médiane est sous `min`. */
  advised: number | null;
  /** Bénéfice attendu à la médiane ; null sans prix d'achat ou sans vente comparable. */
  profit: number | null;
  /** Prix minimum pour un bénéfice correct, arrondi aux 50 centimes du dessus ; null sans prix d'achat. */
  min: number | null;
  /** Les ventes comparables sont sous le prix minimum. */
  weak: boolean;
  /** Ventes comparables parties au moins à `min`. */
  reached: number;
}
interface Comparable { salePrice: number; shippingCost: number; boosterCost: number }

const r2 = (x: number) => Math.round(x * 100) / 100;
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
/** Quantile par interpolation linéaire (q entre 0 et 1). */
export function quantile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const s = sorted(xs), p = (s.length - 1) * q, lo = Math.floor(p);
  return s[lo] + (s[Math.ceil(p)] - s[lo]) * (p - lo);
}

export function priceAdvice(comps: Comparable[], basis: string, purchasePrice?: number | null): PriceAdvice {
  const prices = comps.map((s) => s.salePrice);
  const buy = purchasePrice != null && purchasePrice > 0 ? purchasePrice : null;
  const fees = quantile(comps.map((s) => s.shippingCost + s.boosterCost), 0.5);
  const goal = buy === null ? 0 : Math.max(MIN_PROFIT, buy * MIN_PROFIT_RATE);
  const median = r2(quantile(prices, 0.5));
  const profit = buy !== null && comps.length ? r2(median - buy - fees) : null;
  const min = buy === null ? null : Math.ceil(r2(buy + fees + goal) * 2) / 2;
  const weak = min !== null && comps.length > 0 && median < min;
  return {
    advised: comps.length && !weak ? median : null,
    median, low: r2(quantile(prices, 0.25)), high: r2(quantile(prices, 0.75)), n: comps.length, basis, profit, min,
    weak, reached: min === null ? 0 : prices.filter((p) => p >= min).length,
  };
}

const eur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
/** La phrase d'alerte, la même partout ; '' quand la marge est correcte ou inconnue. */
export function weakText(a: PriceAdvice): string {
  if (!a.weak || a.profit === null || a.min === null) return '';
  const many = a.n > 1, basis = a.basis ? ` (${a.basis})` : '';
  const market = many ? `Tes ${a.n} ventes comparables${basis} tournent autour de ${eur(a.median)}` : `Ta seule vente comparable${basis} est à ${eur(a.median)}`;
  const gain = a.profit < 0 ? `une perte de ${eur(-a.profit)}` : `${eur(a.profit)} de bénéfice`;
  const seen = !many ? '' : a.reached === 0 ? ' Aucune n’est partie à ce prix.' : ` ${a.reached} sur ${a.n} ${a.reached > 1 ? 'sont parties' : 'est partie'} à ce prix ou plus.`;
  return `Article difficile à rentabiliser. ${market}, soit ${gain}. Il faudrait ${eur(a.min)} au minimum.${seen}`;
}

/** « Baisser le prix » (T-080) : un seul chiffre à mettre sur l'annonce, et ce qu'il rapporte. Il conseille, il ne bloque jamais. */
export interface DropDecision {
  price: number | null;
  /** Bénéfice à ce prix ; null sans prix d'achat. Négatif : vente à perte. */
  profit: number | null;
  text: string;
  why: string;
}
export function dropDecision(a: PriceAdvice, purchasePrice: number, days: number, listed: number | null = null): DropDecision {
  const buy = purchasePrice > 0 ? purchasePrice : null;
  const now = listed !== null && listed > 0 ? listed : null;
  const fees = buy !== null && a.profit !== null ? r2(a.median - buy - a.profit) : 0;
  const cut = days > 90 ? 0.2 : 0.1;
  const lower = now === null ? null : Math.max(1, Math.floor(r2(now * (1 - cut)) * 2) / 2);
  const market = a.n >= 3; // sous 3 ventes, pas de « prix de tes ventes »
  let price: number | null, why: string;
  if (market && (now === null || a.median < now)) {
    price = a.median;
    why = `D’après tes ${a.n} ventes${a.basis ? ` (${a.basis})` : ''}, parties autour de ${eur(a.median)}.`;
  } else if (lower !== null) {
    // Sans ventes comparables, la baisse s'arrête au prix minimum tant que l'annonce est au-dessus.
    price = !market && a.min !== null && a.min < now! ? Math.max(lower, a.min) : lower;
    why = `Ton annonce est à ${eur(now!)} depuis longtemps : ${Math.round(cut * 100)} % de moins${price > lower ? ', sans passer sous ton prix minimum' : ''}.`;
  } else {
    price = a.min;
    why = price === null ? '' : 'Pas encore 3 ventes comparables : c’est le prix le plus bas qui respecte ta règle. Si ton annonce est déjà en dessous, indique son prix.';
  }
  if (price === null) return { price, profit: null, why, text: 'Indique le prix de ton annonce : je te dirai à combien la mettre.' };
  const profit = buy === null ? null : r2(price - buy - fees);
  const goal = buy === null ? 0 : Math.max(MIN_PROFIT, r2(buy * MIN_PROFIT_RATE));
  const gain = profit === null ? 'bénéfice inconnu, son prix d’achat manque'
    : profit < 0 ? `tu perds ${eur(-profit)}`
    : `${eur(profit)} de bénéfice${profit < goal ? `, sous ta règle de ${eur(goal).replace(',00', '')}` : ''}`;
  return { price, profit, why, text: `Mets l’annonce à ${eur(price)} : ${gain}.` };
}

/** Ce qui reste d'une vente au prix habituel (médiane), frais habituels déduits, pour un article payé `paid`. */
export function leftAfter(comps: Comparable[], paid: number): number {
  return r2(quantile(comps.map((s) => s.salePrice), 0.5) - quantile(comps.map((s) => s.shippingCost + s.boosterCost), 0.5) - paid);
}

/** Prix d'achat maximum pour qu'un article revendu à la médiane garde un bénéfice correct : la règle de priceAdvice lue à l'envers, arrondie aux 50 centimes du dessous. */
export function maxBuyPrice(comps: Comparable[]): number | null {
  if (!comps.length) return null;
  const net = quantile(comps.map((s) => s.salePrice), 0.5) - quantile(comps.map((s) => s.shippingCost + s.boosterCost), 0.5);
  const max = Math.floor(r2(Math.min(net - MIN_PROFIT, net / (1 + MIN_PROFIT_RATE))) * 2) / 2;
  return max > 0 ? max : null;
}
