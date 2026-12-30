'use client';

import { effectiveCategory } from '../lib/insights';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Trash2, Pencil, ListChecks, ArrowUpRight, ArrowDownRight, ArrowLeft, ExternalLink } from 'lucide-react';
import { Sale, today, CAT_COLORS, calcProfit, knownProfit, fmt, fmtPlain, parseDate } from '../lib/sales';
import { EmptyState, Button, Card, Badge } from './ui';
import SalesPeriod, { type Period } from './SalesPeriod';
import { monthName, yearMonths } from '../lib/periods';
import RebuyCard from './RebuyCard';
import { missingPurchase, salesOfMonth } from '../lib/dashboard';
import type { Purchase } from '../lib/stock';
import { nameToComplete } from '../lib/cleanup';
import { purchaseOfSale, saleTitle } from '../lib/sellArticle';
import { sheinLink } from '../lib/stock';
import SaleDetail from './SaleDetail';

// Onglet Mes ventes : un mois ou une année, et les cartes de vente.
/** Question posée avant de passer des articles en perso : combien sont touchés, et ce qui est effacé. */
function persoQuestion(n: number, lost: number[]) {
  const first = n > 1 ? `${n} articles vont être marqués comme articles perso.` : '1 article va être marqué comme article perso.';
  const erased = !lost.length ? '' : n === 1 ? ` Son prix d'achat noté (${fmtPlain(lost[0])}) sera effacé.`
    : ` Le prix d'achat noté sera effacé pour ${lost.length} d'entre eux.`;
  return `${first}${erased} Continuer ?`;
}

export default function SalesList({ sales, purchases, groups, period, setPeriod, openForm, openEdit, setDeleteId, setSales, onlyMissing, setOnlyMissing, notify, toCheck, onCheck }: {
  sales: Sale[]; purchases: Purchase[]; groups: Sale[][];
  period: Period; setPeriod: (p: Period) => void;
  openForm: () => void; openEdit: (s: Sale) => void; setDeleteId: (id: string) => void;
  setSales: Dispatch<SetStateAction<Sale[]>>;
  notify: (text: string, bad?: boolean) => void; toCheck: number; onCheck: () => void;
  onlyMissing: boolean; setOnlyMissing: (v: boolean) => void;
}) {
  const now = today();
  const [persoErr, setPersoErr] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);   // T-039.3 : fiche de la vente ouverte
  const detail = detailId ? sales.find((x) => x.id === detailId) : undefined;

  // Marque (ou démarque) des ventes comme perso : mise à jour locale, retour arrière si la base refuse.
  async function setPersonal(ids: string[], value: boolean) {
    if (ids.length === 0) return;
    setPersoErr('');
    const touched = sales.filter(s => ids.includes(s.id));
    // T-078 : « Perso » efface le prix d'achat, donc on prévient ; au retour, l'article du stock redonne son prix.
    const lost = touched.filter(s => s.purchasePrice > 0);
    if (value && !confirm(persoQuestion(touched.length, lost.map((s) => s.purchasePrice)))) return;
    const back = !value && ids.length === 1 ? purchaseOfSale(ids[0], purchases)?.purchasePrice : undefined;
    const cost = value ? 0 : back;
    const patch = (s: Sale): Sale => ({ ...s, isPersonal: value, ...(cost !== undefined ? { purchasePrice: cost } : {}) });
    setSales(prev => prev.map(s => ids.includes(s.id) ? patch(s) : s));
    const { error } = await supabase.from('sales').update({ is_personal: value, ...(cost !== undefined ? { purchase_price: cost } : {}) }).in('id', ids);
    if (!error && !value && !cost) notify("Pense à noter le prix d'achat de cette vente.");
    if (error) {
      setSales(prev => prev.map(s => touched.find(t => t.id === s.id) ?? s));
      setPersoErr(/is_personal/.test(error.message) ? "Lance d'abord supabase/articles-perso.sql dans Supabase." : error.message);
    }
  }
  const missingIds = sales.filter(missingPurchase).map(s => s.id);
  // Un mois, une année entière, ou (« Prix d'achat manquant ») toutes les années : toujours rangé par mois, du plus récent au plus ancien.
  const years = Array.from(new Set(sales.map((s) => +s.date.slice(0, 4)))).sort((a, b) => b - a);
  const lists = (onlyMissing ? years.flatMap((y) => yearMonths(sales, y).reverse()) : period.month ? [{ key: period.month }] : yearMonths(sales, period.year).reverse())
    .map(({ key }) => [key, salesOfMonth(sales, key).filter((s) => !onlyMissing || missingPurchase(s))] as const)
    .filter(([, list]) => list.length > 0);
  const rebuyCard = <RebuyCard sales={sales} purchases={purchases} now={now} year={period.year} />;
  return (
    <div>
      {!onlyMissing && sales.length > 0 && <SalesPeriod sales={sales} now={now} period={period} setPeriod={setPeriod} rebuy={rebuyCard} />}
      {(missingIds.length > 0 || onlyMissing || toCheck > 0) && (
        <div className="flex gap-2 flex-wrap my-4">
          {(missingIds.length > 0 || onlyMissing) && (
            <Button variant={onlyMissing ? 'primary' : 'ghost'} aria-pressed={onlyMissing} onClick={() => setOnlyMissing(!onlyMissing)} className="shrink-0 !rounded-full !text-xs">
              {onlyMissing ? <><ArrowLeft className="w-3.5 h-3.5" />Revenir aux mois</> : `Prix d’achat manquant (${missingIds.length})`}
            </Button>
          )}
          {toCheck > 0 && <Button onClick={onCheck} className="shrink-0 !rounded-full !text-xs"><ListChecks className="w-3.5 h-3.5" />À vérifier ({toCheck})</Button>}
        </div>
      )}

      {persoErr && <p className="text-xs text-red-300 mb-3">{persoErr}</p>}
      {onlyMissing && missingIds.length > 0 && (
        <Button variant="ghost" className="mb-4" onClick={() => setPersonal(missingIds, true)}>
          {missingIds.length > 1 ? `Marquer les ${missingIds.length} comme articles perso` : 'Marquer comme article perso'}
        </Button>
      )}
      {sales.length === 0 ? (
        <><EmptyState onAdd={openForm} />{rebuyCard}</>
      ) : (
        <div className="space-y-10">
          {lists.length === 0 && (
            <p className="text-sm text-white/70 text-center py-10">
              {onlyMissing ? 'Toutes tes ventes ont leur prix d’achat.' : `Aucune vente en ${period.month ? `${monthName(period.month).toLowerCase()} ` : ''}${period.year}.`}
            </p>
          )}
          {lists
            .map(([monthKey, list]) => [monthKey, list,
              list.reduce((a, s) => a + s.salePrice, 0), list.reduce((a, s) => a + knownProfit(s), 0), list.filter(missingPurchase).length] as const)
            .map(([monthKey, list, revenue, profit, missing], gi) => (
              <div key={monthKey} className="animate-fade-slide-up" style={{ animationDelay:`${gi*60}ms`, animationFillMode:'both' }}>
                {/* Month header */}
                <div className="flex items-center justify-between mb-4 px-1">
                  <div>
                    <p className="text-xs font-bold text-white/60 uppercase tracking-widest">{monthName(monthKey)} {monthKey.slice(0, 4)}</p>
                    <p className="text-xs text-white/55 mt-0.5">{list.length} vente{list.length > 1 ? 's' : ''} · CA <span className="text-emerald-300 font-semibold">{fmt(revenue)}</span>{missing > 0 && ` · ${missing} sans prix d’achat, hors bénéfice`}</p>
                  </div>
                  {missing > 0 && list.every((s) => missingPurchase(s) || s.isPersonal) ? (
                    <div className="shrink-0 text-base font-bold text-white/55" aria-label="bénéfice inconnu" data-month-profit="inconnu">–</div>
                  ) : (
                    <div className={`whitespace-nowrap shrink-0 text-base font-bold flex items-center gap-1 ${profit >= 0 ? 'text-emerald-300' : 'text-red-400'}`} data-month-profit>
                      {profit >= 0 ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                      {fmt(profit)}
                    </div>
                  )}
                </div>

                {/* Sales grid — 1 colonne jusqu à 1279 px (sidebar), 2 dès 1280, 3 dès 1536 */}
                <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-3">
                  {list.map((s, i) => {
                    const p = calcProfit(s);
                    const isPos = p >= 0;
                    const bought = purchaseOfSale(s.id, purchases);
                    const title = saleTitle(s, bought);
                    const shein = bought ? sheinLink(bought, purchases) : null;
                    const link = s.productUrl || (shein?.kind === 'product' ? shein.url : '');
                    const margin = s.salePrice > 0 ? Math.min(Math.max((p / s.salePrice) * 100, 0), 100) : 0;
                    return (
                      <Card key={s.id}
                        className="overflow-hidden animate-fade-slide-up cursor-pointer"
                        style={{ animationDelay:`${i * 40}ms`, animationFillMode:'both' }}
                        onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a')) setDetailId(s.id); }}>
                        <div className="flex min-w-0">
                          <div className="w-[3px] shrink-0"
                            style={{ background: missingPurchase(s) ? 'rgba(255,255,255,0.12)' : isPos
                              ? `linear-gradient(180deg, ${CAT_COLORS[effectiveCategory(s)] ?? '#6366f1'}, ${CAT_COLORS[effectiveCategory(s)] ?? '#6366f1'}88)`
                              : 'linear-gradient(180deg,#f87171,#ef4444)' }} />
                          <div className="flex-1 min-w-0 px-3 sm:px-4 py-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap min-w-0">
                                  <button type="button" onClick={() => setDetailId(s.id)} aria-haspopup="dialog" title="Voir la fiche de la vente"
                                    className="font-semibold text-white text-sm text-left line-clamp-2 break-words min-w-0 min-h-[44px] w-full basis-full hover:underline">{title}</button>
                                  {link && (
                                    <a href={link} target="_blank" rel="noopener noreferrer"
                                      onClick={e => e.stopPropagation()}
                                      title="Ouvrir le lien du produit"
                                      className="shrink-0 text-indigo-300/70 hover:text-indigo-300 transition p-0.5 rounded">
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                  <Badge color={CAT_COLORS[effectiveCategory(s)] ?? '#818cf8'}>{effectiveCategory(s)}</Badge>
                                  {nameToComplete(title, s) && <Badge color="#fcd34d" title="Le début du nom manque : « Nettoyer noms et catégories » dans les Réglages">nom à compléter</Badge>}
                                  {s.isPersonal && (
                                    <Badge color="#cbd5e1">Perso</Badge>
                                  )}
                                  {s.size && (
                                    <Badge color="#94a3b8">{s.size}</Badge>
                                  )}
                                </div>
                                <p className="text-xs text-white/55 mt-0.5">
                                  {parseDate(s.date).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'})}
                                </p>
                                <div className="flex flex-wrap gap-x-3 mt-2 text-xs text-white/55">
                                  {s.purchasePrice > 0 && <span>Achat <span className="text-white/55">{fmtPlain(s.purchasePrice)}</span></span>}
                                  <span>Vendu <span className="text-white/70 font-semibold">{fmtPlain(s.salePrice)}</span></span>
                                  {s.shippingCost > 0 && <span>Port <span className="text-white/55">−{fmtPlain(s.shippingCost)}</span></span>}
                                  {s.boosterCost  > 0 && <span>Boost <span className="text-white/55">−{fmtPlain(s.boosterCost)}</span></span>}
                                </div>
                                {(s.isPersonal || missingPurchase(s)) ? (
                                  !s.isPersonal && <p className="text-xs text-amber-200 mt-2" data-uncounted>Pas comptée dans le bénéfice : prix d’achat manquant.</p>
                                ) : s.salePrice > 0 && (
                                  <div data-bar className="mt-3 h-1 rounded-full overflow-hidden" style={{ background:'rgba(255,255,255,0.06)' }}>
                                    <div className="h-full rounded-full bar-animate"
                                      style={{ '--bar-width':`${margin}%`, background: isPos ? `linear-gradient(90deg,${CAT_COLORS[effectiveCategory(s)] ?? '#6366f1'},${CAT_COLORS[effectiveCategory(s)] ?? '#6366f1'}99)` : 'linear-gradient(90deg,#f87171,#ef4444)' } as React.CSSProperties} />
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-col items-end gap-2 shrink-0">
                                {s.isPersonal ? (
                                  <span className="text-xs font-semibold text-white/60">CA seul</span>
                                ) : missingPurchase(s) ? (
                                  onlyMissing
                                    ? <Button variant="primary" className="!px-3 !text-xs text-center leading-tight" onClick={() => openEdit(s)}>Ajouter le prix d’achat</Button>
                                    : <button type="button" onClick={() => openEdit(s)} className="text-xs font-semibold text-amber-200 text-right">Ajouter le<br />prix d’achat</button>
                                ) : (
                                  <span className="text-base font-bold" style={{ color: isPos ? '#6ee7b7' : '#f87171' }}>
                                    {fmt(p)}
                                  </span>
                                )}
                                {s.purchasePrice > 0 && s.salePrice > 0 && (
                                  <span className="text-xs font-bold px-2 py-0.5 rounded-full"
                                    style={{ background: isPos ? 'rgba(16,185,129,0.12)' : 'rgba(248,113,113,0.12)',
                                             color: isPos ? '#6ee7b7' : '#fca5a5',
                                             border:`1px solid ${isPos ? 'rgba(16,185,129,0.28)' : 'rgba(248,113,113,0.25)'}` }}>
                                    ×{(s.salePrice / (s.purchasePrice || 1)).toFixed(1).replace('.', ',')}
                                  </span>
                                )}
                                <div className="flex gap-1 flex-wrap justify-end">
                                  <Button variant={s.isPersonal ? 'primary' : 'ghost'} className="!px-3 !text-xs" onClick={() => setPersonal([s.id], !s.isPersonal)}
                                    title={s.isPersonal ? "Ce n'est plus un article perso" : "Marquer comme article perso (pas d'achat)"}>
                                    Perso
                                  </Button>
                                  <Button icon variant="ghost" onClick={() => openEdit(s)} title="Modifier la vente" aria-label="Modifier la vente">
                                    <Pencil className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button icon variant="danger" onClick={() => setDeleteId(s.id)} title="Supprimer la vente" aria-label="Supprimer la vente">
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      )}
      {detail && <SaleDetail sale={detail} purchase={purchaseOfSale(detail.id, purchases)} purchases={purchases} onClose={() => setDetailId(null)} />}
    </div>
  );
}
