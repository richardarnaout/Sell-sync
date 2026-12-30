// ── Stock (achats Shein) : types, mapping DB, lien Shein, ancienneté ──
// PendingSale / dbToPending / sameSizeStock : ancienne liaison (T-021 à T-031), plus utilisés par l'interface depuis T-034.3.

export interface Purchase {
  id: string;
  date: string; // YYYY-MM-DD (date d'achat)
  article: string;
  model: string; // marque/série Shein (Rafferiza, SHEIN Petite, Unadoll...) — utile pour le titre Vinted
  color: string;
  size: string;
  purchasePrice: number;
  sku: string;
  orderNumber: string;
  status: 'en_stock' | 'vendu' | 'ignore';
  photoUrl?: string; // photo du mail Shein (T-021)
  sheinUrl?: string; // lien Shein, saisi à la main (facultatif)
}

export interface PendingSale {
  id: string;
  date: string; // YYYY-MM-DD (date du mail « s'est vendu », sinon du « finalisée »)
  article: string;
  color: string;
  size: string;
  salePrice: number;
  transactionNumber: string;
  status: 'en_attente' | 'traite' | 'ignore';
  rejectedPurchaseIds?: string[]; // achats écartés par la croix ✕ (T-027)
  dateApprox?: boolean; // true = pas de mail « s'est vendu » rapproché : date du « finalisée »
}

// ── Mapping DB (snake_case) ──
export function purchaseToDb(p: Purchase, userId: string) {
  return {
    id: p.id, user_id: userId, date: p.date, article: p.article, model: p.model,
    color: p.color, size: p.size, purchase_price: p.purchasePrice, sku: p.sku,
    order_number: p.orderNumber, status: p.status,
    // Colonnes T-021 envoyées seulement si remplies : l'app marche encore avant la migration SQL.
    ...(p.photoUrl ? { photo_url: p.photoUrl } : {}),
    ...(p.sheinUrl ? { shein_url: p.sheinUrl } : {}),
  };
}
/**
 * Copie d'un article recommandé : achetée le jour de la copie, de nouveau en stock.
 * Le numéro de commande n'est pas repris (autre commande, et la base refuse deux fois commande + SKU) ; le SKU l'est,
 * pour que « Quoi racheter » reconnaisse le même article.
 */
export function duplicatePurchase(p: Purchase, id: string, today: string): Purchase {
  return { ...p, id, date: today, orderNumber: '', status: 'en_stock' };
}
export function dbToPurchase(r: any): Purchase {
  return {
    id: r.id, date: r.date, article: r.article, model: r.model || '',
    color: r.color || '', size: r.size || '',
    purchasePrice: Number(r.purchase_price) || 0, sku: r.sku || '',
    orderNumber: r.order_number || '', status: r.status || 'en_stock',
    photoUrl: r.photo_url || '', sheinUrl: r.shein_url || '',
  };
}
export function pendingToDb(s: PendingSale, userId: string) {
  return {
    id: s.id, user_id: userId, date: s.date, article: s.article, color: s.color,
    size: s.size, sale_price: s.salePrice, transaction_number: s.transactionNumber,
    status: s.status,
  };
}
export function dbToPending(r: any): PendingSale {
  return {
    id: r.id, date: r.date, article: r.article, color: r.color || '', size: r.size || '',
    salePrice: Number(r.sale_price) || 0, transactionNumber: r.transaction_number || '',
    status: r.status || 'en_attente', dateApprox: !!r.date_approx,
    rejectedPurchaseIds: Array.isArray(r.rejected_purchase_ids) ? r.rejected_purchase_ids : [],
  };
}

// T-034.3 : validerVente (RPC valider_vente) retirée de l'app avec la liaison ; la fonction SQL reste en base.
// La vente d'un article par saisie du prix est dans sellArticle.ts.

// ── Appariement vente → achat ──
/** « M / 38 / 10 », « taille M », « m » → « M » : on compare la première taille écrite. */
export function sizeKey(s: string): string {
  return s.replace(/^\s*taille\s+/i, '').split(/[\/(]/)[0].trim().toUpperCase();
}
const sizeEq = (a: string, b: string) =>
  !!a && !!b && sizeKey(a) === sizeKey(b);

/** Articles en stock de la même taille que la vente (plus récents d'abord). */
export function sameSizeStock(sale: PendingSale, stock: Purchase[]): Purchase[] {
  return stock
    .filter((p) => p.status === 'en_stock' && sizeEq(p.size, sale.size))
    .sort((a, b) => b.date.localeCompare(a.date));
}

// ── Lien Shein d'un article (T-024) ──
// Le mail Shein ne contient pas de lien produit, seulement un lien vers la commande (paramètre billno).
export const SHEIN_ORDER_BASE = 'https://shein.com/onelink/0/order-detail-fr?billno=';

const isUrl = (u?: string) => /^https?:\/\//i.test((u || '').trim());

/** Clé d'un lien produit, sans paramètres de suivi. '' si ce n'est pas un lien qui désigne un article (commande, accueil). */
export function productKey(url?: string): string {
  if (!isUrl(url)) return '';
  try {
    const u = new URL(url!.trim());
    if (u.searchParams.has('billno')) return ''; // page d'une commande : plusieurs articles
    const host = u.hostname.toLowerCase().replace(/^(www|m|fr|us)\./, '');
    const id = (host === 'shein.com' || host.endsWith('.shein.com')) && u.pathname.match(/-p-(\d+)/);
    if (id) return `shein p${id[1]}`;
    for (const k of Array.from(u.searchParams.keys())) if (/^(utm_|src_|ref|rep$|pageListType|mallCode|imgRatio|fbclid|gclid|share)/i.test(k)) u.searchParams.delete(k);
    const path = u.pathname.replace(/\/+$/, '');
    return path || u.search ? `${host}${path}${u.search}` : '';
  } catch { return ''; }
}

/**
 * Lien à ouvrir pour reconnaître l'article : 1) son propre lien produit, 2) celui d'un autre achat du même SKU
 * (lien collé une fois = valable pour tous, à la lecture seulement, rien n'est écrit), 3) la page de la commande.
 */
export function sheinLink(p: Pick<Purchase, 'sheinUrl' | 'orderNumber'> & { sku?: string }, all: Purchase[] = []): { url: string; kind: 'product' | 'order' } | null {
  if (isUrl(p.sheinUrl)) return { url: p.sheinUrl!.trim(), kind: 'product' };
  if (p.sku) {
    const same = all.filter((q) => q.sku === p.sku && isUrl(q.sheinUrl)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))[0];
    if (same) return { url: same.sheinUrl!.trim(), kind: 'product' };
  }
  const order = (p.orderNumber || '').trim();
  if (order) return { url: SHEIN_ORDER_BASE + encodeURIComponent(order), kind: 'order' };
  return null;
}

// ── Ancienneté du stock ──
export const STALE_DAYS = 60;
/** Nombre de jours entiers depuis `date` (YYYY-MM-DD) jusqu'à `now` (YYYY-MM-DD). */
export function ageDays(date: string, now: string): number {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.max(0, Math.round((d(now) - d(date)) / 86400000));
}
export const isStale = (p: Pick<Purchase, 'status' | 'date'>, now: string) =>
  p.status === 'en_stock' && ageDays(p.date, now) > STALE_DAYS;
