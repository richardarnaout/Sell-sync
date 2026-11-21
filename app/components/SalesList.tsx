'use client';

import { useState, type Dispatch, type SetStateAction } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Trash2, Pencil, ArrowUpRight, ArrowDownRight, ExternalLink } from 'lucide-react';
import { Sale, today, CAT_COLORS, calcProfit, fmt, fmtPlain, parseDate } from '../lib/sales';
import type { MonthEntry } from '../lib/stats';
import { Pill, EmptyState, Button, Card, Badge } from './ui';
import MonthPills from './MonthPills';
import { missingPurchase } from '../lib/dashboard';
import type { Purchase } from '../lib/stock';
import { purchaseOfSale, saleTitle } from '../lib/sellArticle';
import SaleDetail from './SaleDetail';

export type SalesFilter = 'tout'|'jour'|'semaine'|'manquant';

// Filtre de la liste : jour = aujourd'hui, semaine = 7 derniers jours (aujourd'hui compris).
export function matchesFilter(s: Sale, f: SalesFilter, now: string): boolean {
  if (f === 'jour') return s.date === now;
  if (f === 'semaine') { const d = new Date(now + 'T00:00:00'); d.setDate(d.getDate() - 6); const from = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; return s.date >= from && s.date <= now; }
  if (f === 'manquant') return missingPurchase(s);
  return true;
}

// Onglet Mes ventes : filtre par mois et cartes de vente.
export default function SalesList({ sales, purchases, byMonthDesc, selectedMonth, setSelectedMonth, openForm, openEdit, setDeleteId, setSales, filter, setFilter }: {
  sales: Sale[]; purchases: Purchase[]; byMonthDesc: MonthEntry[];
  selectedMonth: string | null; setSelectedMonth: (k: string | null) => void;
  openForm: () => void; openEdit: (s: Sale) => void; setDeleteId: (id: string) => void;
  setSales: Dispatch<SetStateAction<Sale[]>>;
  filter: SalesFilter; setFilter: (f: SalesFilter) => void;
}) {
  const now = today();
  const [persoErr, setPersoErr] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);   // T-039.3 : fiche de la vente ouverte
  const detail = detailId ? sales.find((x) => x.id === detailId) : undefined;

  // Marque (ou démarque) des ventes comme perso : mise à jour locale, retour arrière si la base refuse.
  async function setPersonal(ids: string[], value: boolean) {
    if (ids.length === 0) return;
    setPersoErr('');
    const before = sales;
    setSales(prev => prev.map(s => ids.includes(s.id) ? { ...s, isPersonal: value, ...(value ? { purchasePrice: 0 } : {}) } : s));
    const { error } = await supabase.from('sales').update({ is_personal: value, ...(value ? { purchase_price: 0 } : {}) }).in('id', ids);
    if (error) {
      setSales(before);
      setPersoErr(/is_personal/.test(error.message) ? "Lance d'abord supabase/articles-perso.sql dans Supabase." : error.message);
    }
  }
  const missingIds = sales.filter(missingPurchase).map(s => s.id);
  return (
    <div>
      <MonthPills byMonthDesc={byMonthDesc} selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth} />
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide mb-4">
        {([['tout','Tout'],['jour',"Aujourd'hui"],['semaine','Cette semaine'],['manquant',"Prix d'achat manquant"]] as const).map(([k, l]) => (
          <Pill key={k} active={filter === k} onClick={() => setFilter(k)}>{l}</Pill>
        ))}
      </div>

      {persoErr && <p className="text-xs text-red-300 mb-3">{persoErr}</p>}
      {filter === 'manquant' && missingIds.length > 0 && (
        <Button variant="primary" className="mb-4" onClick={() => { if (confirm(`Marquer ${missingIds.length} vente${missingIds.length > 1 ? 's' : ''} sans prix d'achat comme articles perso ?`)) setPersonal(missingIds, true); }}>
          Marquer les {missingIds.length} comme articles perso
        </Button>
      )}
      {sales.length === 0 ? (
        <EmptyState onAdd={openForm} />
      ) : (
        <div className="space-y-10">
          {filter !== 'tout' && !byMonthDesc.some(([k, m]) => (!selectedMonth || k === selectedMonth) && m.sales.some((x) => matchesFilter(x, filter, now))) && (
            <p className="text-sm text-white/60 text-center py-10">Aucune vente ne correspond à ce filtre.</p>
          )}
          {byMonthDesc
            .filter(([k]) => !selectedMonth || k === selectedMonth)
            .map(([monthKey, month]) => [monthKey, month, month.sales.filter((x) => matchesFilter(x, filter, now))] as const)
            .filter(([, , list]) => list.length > 0)
            .map(([monthKey, month, list], gi) => (
              <div key={monthKey} className="animate-fade-slide-up" style={{ animationDelay:`${gi*60}ms`, animationFillMode:'both' }}>
                {/* Month header */}
                <div className="flex items-center justify-between mb-4 px-1">
                  <div>
                    <p className="text-xs font-bold text-white/60 uppercase tracking-widest">{month.label}</p>
                    <p className="text-xs text-white/55 mt-0.5">{list.length} vente{list.length > 1 ? 's' : ''} · CA {fmtPlain(month.revenue)}</p>
                  </div>
                  <div className={`text-base font-bold flex items-center gap-1 ${month.profit >= 0 ? 'text-indigo-400' : 'text-red-400'}`}>
                    {month.profit >= 0 ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                    {(month.profit >= 0 ? '+' : '') + month.profit.toFixed(2).replace('.',',') + ' €'}
                  </div>
                </div>

                {/* Sales grid — 1 colonne jusqu à 1279 px (sidebar), 2 dès 1280, 3 dès 1536 */}
                <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-3">
                  {list.map((s, i) => {
                    const p = calcProfit(s);
                    const isPos = p >= 0;
                    const title = saleTitle(s, purchaseOfSale(s.id, purchases));
                    const margin = s.salePrice > 0 ? Math.min(Math.max((p / s.salePrice) * 100, 0), 100) : 0;
                    return (
                      <Card key={s.id}
                        className="overflow-hidden animate-fade-slide-up cursor-pointer"
                        style={{ animationDelay:`${i * 40}ms`, animationFillMode:'both' }}
                        onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a')) setDetailId(s.id); }}>
                        <div className="flex min-w-0">
                          <div className="w-[3px] shrink-0"
                            style={{ background: isPos
                              ? `linear-gradient(180deg, ${CAT_COLORS[s.category] ?? '#6366f1'}, ${CAT_COLORS[s.category] ?? '#6366f1'}88)`
                              : 'linear-gradient(180deg,#f87171,#ef4444)' }} />
                          <div className="flex-1 min-w-0 px-3 sm:px-4 py-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap min-w-0">
                                  <button type="button" onClick={() => setDetailId(s.id)} aria-haspopup="dialog" title="Voir la fiche de la vente"
                                    className="font-semibold text-white text-sm text-left line-clamp-2 break-words min-w-0 min-h-[44px] w-full basis-full hover:underline">{title}</button>
                                  {s.productUrl && (
                                    <a href={s.productUrl} target="_blank" rel="noopener noreferrer"
                                      onClick={e => e.stopPropagation()}
                                      title="Ouvrir le lien du produit"
                                      className="shrink-0 text-indigo-300/70 hover:text-indigo-300 transition p-0.5 rounded">
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                  <Badge color={CAT_COLORS[s.category] ?? '#818cf8'}>{s.category}</Badge>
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
                                {s.salePrice > 0 && (
                                  <div className="mt-3 h-1 rounded-full overflow-hidden" style={{ background:'rgba(255,255,255,0.06)' }}>
                                    <div className="h-full rounded-full bar-animate"
                                      style={{ '--bar-width':`${margin}%`, background: isPos ? `linear-gradient(90deg,${CAT_COLORS[s.category] ?? '#6366f1'},${CAT_COLORS[s.category] ?? '#6366f1'}99)` : 'linear-gradient(90deg,#f87171,#ef4444)' } as React.CSSProperties} />
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-col items-end gap-2 shrink-0">
                                {s.isPersonal ? (
                                  <span className="text-xs font-semibold text-white/50">CA seul</span>
                                ) : (
                                  <span className="text-base font-bold" style={{ color: isPos ? '#818cf8' : '#f87171' }}>
                                    {fmt(p)}
                                  </span>
                                )}
                                {s.purchasePrice > 0 && s.salePrice > 0 && (
                                  <span className="text-xs font-bold px-2 py-0.5 rounded-full"
                                    style={{ background: isPos ? 'rgba(99,102,241,0.12)' : 'rgba(248,113,113,0.12)',
                                             color: isPos ? '#a5b4fc' : '#fca5a5',
                                             border:`1px solid ${isPos ? 'rgba(99,102,241,0.25)' : 'rgba(248,113,113,0.25)'}` }}>
                                    ×{(s.salePrice / (s.purchasePrice || 1)).toFixed(1)}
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
      {detail && <SaleDetail sale={detail} purchase={purchaseOfSale(detail.id, purchases)} onClose={() => setDetailId(null)} />}
    </div>
  );
}
