// T-034.1 — Outils IA en mode démo : aucun appel au serveur ni à Gemini.
// T-078 : mêmes calculs que les vraies routes /api/ai/* (prix, listes, filtre d'annonce) ; seul le texte de l'IA est remplacé.
import { demoSnapshot } from './client';
import { dbToSale } from '../sales';
import { dbToPurchase } from '../stock';
import { monthReport, dormantStock, suggestPrice, today } from '../aiStats';
import { effectiveCategory, itemPrice } from '../insights';
import { listingInput, plainAd } from '../listing';

if (process.env.NODE_ENV === 'production') throw new Error('Mode démo interdit en production.');

export async function demoAi(url: string, body: any): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 400));
  const sales = demoSnapshot('sales').map(dbToSale).map((s) => ({ ...s, category: effectiveCategory(s) }));
  const purchases = demoSnapshot('purchases').map(dbToPurchase);
  if (url.endsWith('/listing')) {
    const p = purchases.find((x) => x.id === body?.purchase_id);
    if (!p) throw new Error('Article introuvable (mode démo).');
    return { ...plainAd(listingInput(p)), price: itemPrice(sales, purchases, p) };
  }
  if (url.endsWith('/price')) return suggestPrice(sales, String(body?.category ?? ''), String(body?.size ?? ''), Number(body?.purchase_price) || null);
  if (url.endsWith('/analyst')) {
    return { ...monthReport(sales, String(body?.month ?? ''), purchases), dormant: dormantStock(purchases, today()),
      comment: 'Mode démo : les chiffres et les listes sont calculés sur les ventes d’exemple, mais le commentaire de l’IA n’est pas demandé.' };
  }
  throw new Error('Outil IA inconnu (mode démo).');
}
