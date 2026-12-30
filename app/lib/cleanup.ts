// T-078 : « Nettoyer les noms ». Propose, ne décide pas : rien n'est écrit sans la validation de Khaled.
import type { Purchase } from './stock';
import type { Sale } from './sales';
import { articleSaleId, articleTitle, type SellResult } from './sellArticle';
import { cleanArticle, cleanName, guessCategory, splitModel } from './articleName';

export interface CleanRow {
  key: string;
  kind: 'achat' | 'vente';
  id: string;
  before: { model: string; article: string; category?: string };
  after: { model: string; article: string; category?: string };
  /** true : correction sûre, cochée d'avance ; false : nom coupé, à compléter par Khaled. */
  ready: boolean;
  saleId?: string;       // vente liée à l'achat, corrigée en même temps
  saleArticle?: string;  // son nom enregistré aujourd'hui
  photoUrl?: string; link?: string; date: string; size: string; price: number;
}

/** Nom dont le début manque : commence par une minuscule ou une ponctuation, et ne nomme aucun vêtement en tête. */
export function looksTruncated(article: string): boolean {
  const a = article.trim();
  return !!a && /^[^\p{Lu}\d]/u.test(a) && guessCategory(a.split(/\s+/).slice(0, 2).join(' ')) === 'Autre';
}

/** Vente dont le nom affiché a perdu son début (« Aloruh — d'hiver ») ; un nom tapé en minuscules à la main n'est signalé que sans catégorie. */
export function nameToComplete(title: string, sale: { id: string; category?: string }): boolean {
  const dash = title.indexOf(' — ');
  return looksTruncated(dash > 0 ? title.slice(dash + 3) : title) && (!sale.category || sale.category === 'Autre' || sale.id.startsWith('achat-'));
}

/** Nom complet d'un autre achat qui se termine exactement par ce morceau (même article racheté depuis) ; un seul candidat. */
function fullNameFrom(fragment: string, purchases: Purchase[]): { model: string; article: string } | null {
  const f = fragment.trim().toLowerCase();
  if (f.length < 12) return null;
  const c = new Map<string, { model: string; article: string }>();
  for (const p of purchases) {
    const x = cleanArticle(p);
    if (!looksTruncated(x.article) && x.article.length > f.length && x.article.toLowerCase().endsWith(f)) c.set(articleTitle(x), x);
  }
  return c.size === 1 ? Array.from(c.values())[0] : null;
}

const known = (current: string | undefined, name: string) => {
  const g = guessCategory(name);
  return current && current !== 'Autre' ? current : g;
};

export function cleanupRows(purchases: Purchase[], sales: Sale[]): CleanRow[] {
  const rows: CleanRow[] = [];
  const byId = new Map(sales.map((s) => [s.id, s]));
  const linkedIds = new Set<string>();
  for (const p of purchases) {
    const sale = byId.get(articleSaleId(p.id));
    if (sale) linkedIds.add(sale.id);
    let after = cleanArticle(p);
    const cut = looksTruncated(after.article);
    if (cut) after = fullNameFrom(after.article, purchases) ?? after;
    const category = sale ? known(sale.category, after.article) : undefined;
    const changed = after.article !== p.article || after.model !== p.model || (sale && category !== sale.category);
    if (!changed && !cut) continue;
    rows.push({
      key: 'a-' + p.id, kind: 'achat', id: p.id, before: { model: p.model, article: p.article, category: sale?.category },
      after: { ...after, category }, ready: !!changed && !cut,
      saleId: sale?.id, saleArticle: sale?.article, photoUrl: p.photoUrl, link: p.sheinUrl, date: p.date, size: p.size, price: p.purchasePrice,
    });
  }
  for (const s of sales) {
    if (linkedIds.has(s.id)) continue;
    const dash = s.article.indexOf(' — ');
    const title = cleanName(s.article);
    // Ancienne vente : le nom reste d'un seul tenant (« Modèle — nom » ou nom saisi à la main).
    // Un nom en minuscules saisi à la main n'est signalé que si sa catégorie est inconnue.
    const cut = (!s.category || s.category === 'Autre') && looksTruncated(dash > 0 ? title.slice(title.indexOf(' — ') + 3) : title);
    const src = cut ? fullNameFrom(title, purchases) : null;
    const article = src ? articleTitle(src) : title;
    const category = known(s.category, article);
    const changed = article !== s.article || category !== s.category;
    if (!changed && !cut) continue;
    rows.push({ key: 'v-' + s.id, kind: 'vente', id: s.id, before: { model: '', article: s.article, category: s.category }, after: { model: '', article, category }, ready: changed && !cut, date: s.date, size: s.size, price: s.salePrice, link: s.productUrl });
  }
  // Noms coupés à compléter après les corrections sûres.
  return rows.sort((a, b) => Number(b.ready) - Number(a.ready) || b.date.localeCompare(a.date));
}

/** Nom retapé par Khaled : la marque est séparée si le champ marque est vide, la catégorie suit le nom. */
export function retype(row: CleanRow, patch: { model?: string; article?: string }): CleanRow {
  const after = { ...row.after, ...patch };
  if (row.before.category === 'Autre' && patch.article !== undefined) after.category = guessCategory(patch.article);
  return { ...row, after };
}
export const splitTyped = (row: CleanRow): CleanRow =>
  row.kind === 'achat' && !row.after.model.trim() ? { ...row, after: { ...row.after, ...splitModel(row.after.article.trim()) } } : row;

/** Le nom est déjà bon, seule la catégorie change : c'est un reclassement, pas une correction de nom. */
export const onlyCategory = (r: CleanRow) =>
  r.after.article.trim() === r.before.article && r.after.model.trim() === r.before.model && r.after.category !== r.before.category;

export const rowChanged = (r: CleanRow) =>
  r.after.article.trim() !== r.before.article || r.after.model.trim() !== r.before.model || r.after.category !== r.before.category;

type Db = { from: (t: string) => any };
type Written = { data: unknown[] | null; error: { message: string } | null };
const failure = (e: { message: string }) => `Non enregistré : ${/fetch|network/i.test(e.message) ? 'pas de réseau' : e.message}. Réessaie.`;

/**
 * Écrit une correction. L'ancien nom est dans le filtre : si l'article a changé entre-temps, rien n'est écrit.
 * Achat puis vente liée ; la vente affiche de toute façon le nom de l'achat, un échec sur elle est signalé sans tout annuler.
 */
export async function applyClean(db: Db, row: CleanRow): Promise<SellResult> {
  const article = row.after.article.trim(), model = row.after.model.trim();
  if (!article) return { ok: false, error: 'Le nom est vide.' };
  if (row.kind === 'vente') {
    const r: Written = await db.from('sales').update({ article, category: row.after.category }).eq('id', row.id).eq('article', row.before.article).select();
    if (r.error) return { ok: false, error: failure(r.error) };
    return r.data?.length ? { ok: true, already: false } : { ok: false, error: 'Cette vente a changé entre-temps : recharge la page.' };
  }
  const r: Written = await db.from('purchases').update({ article, model }).eq('id', row.id).eq('article', row.before.article).select();
  if (r.error) return { ok: false, error: failure(r.error) };
  if (!r.data?.length) return { ok: false, error: 'Cet article a changé entre-temps : recharge la page.' };
  if (!row.saleId) return { ok: true, already: false };
  const s: Written = await db.from('sales').update({ article: row.saleArticle !== undefined && row.after.article === row.before.article && model === row.before.model ? row.saleArticle : articleTitle({ model, article }), category: row.after.category }).eq('id', row.saleId).select();
  return s.error || !s.data?.length ? { ok: true, already: false, warning: 'Article corrigé, mais pas la catégorie de sa vente : relance le nettoyage.' } : { ok: true, already: false };
}

/** Ligne inverse, pour « Annuler ». Rend aussi à la vente liée son nom d'origine. */
export async function undoClean(db: Db, row: CleanRow): Promise<SellResult> {
  const back = await applyClean(db, { ...row, saleId: undefined, before: { ...row.after, article: row.after.article.trim() }, after: row.before });
  if (!back.ok || !row.saleId) return back;
  const s: Written = await db.from('sales').update({ article: row.saleArticle, category: row.before.category }).eq('id', row.saleId).select();
  return s.error || !s.data?.length ? { ok: false, error: 'Le nom de la vente liée n’a pas pu être remis.' } : back;
}
