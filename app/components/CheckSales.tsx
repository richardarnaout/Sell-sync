'use client';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { type Sale, SIZES, parseDate, fmtPlain } from '../lib/sales';
import type { Purchase } from '../lib/stock';
import { purchaseOfSale, saleTitle } from '../lib/sellArticle';
import { withoutSize } from '../lib/insights';
import { Button } from './ui';
import Sheet from './Sheet';

const PAGE = 15;
export const groupKey = (g: Sale[]) => g.map((s) => s.id).sort().join('|');
const day = (d: string) => parseDate(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// T-078 : ventes à vérifier. L'appli montre, Khaled tranche : aucune suppression automatique.
export default function CheckSales({ sales, purchases, groups, onKeep, onDelete, onChange, onClose }: {
  sales: Sale[]; purchases: Purchase[]; groups: Sale[][]; onKeep: (key: string) => void; onDelete: (id: string) => void;
  onChange: () => Promise<unknown> | void; onClose: () => void;
}) {
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; msg: string } | null>(null);
  const noSize = withoutSize(sales).sort((a, b) => b.date.localeCompare(a.date));

  async function setSize(s: Sale, size: string) {
    if (!size || busy) return;
    setBusy(s.id); setErr(null);
    const { data, error } = await supabase.from('sales').update({ size }).eq('id', s.id).select();
    if (error || !data?.length) setErr({ id: s.id, msg: 'Taille non enregistrée. Vérifie ta connexion puis réessaie.' });
    else await onChange();
    setBusy(null);
  }
  return (
    <Sheet wide title="Ventes à vérifier" onClose={onClose}>
      {!groups.length && !noSize.length && <p className="text-sm text-white/70 text-center py-10">Rien à vérifier.</p>}
      {groups.length > 0 && (
        <section className="mb-6">
          <h3 className="text-sm font-bold text-white">Ventes identiques ({groups.length})</h3>
          <p className="text-xs text-white/60 mt-0.5 mb-3">Même nom, même jour, même prix : un lot, ou une vente notée deux fois ? Compare avec Vinted.</p>
          <ul className="space-y-2">
            {groups.map((g) => (
              <li key={groupKey(g)} data-group className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <p className="text-sm font-semibold text-white break-words">{saleTitle(g[0], purchaseOfSale(g[0].id, purchases))}</p>
                <p className="text-xs text-white/60 mt-0.5">{g.length} fois {fmtPlain(g[0].salePrice)} le {day(g[0].date)}</p>
                <ul className="mt-2">
                  {g.map((s, i) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 text-xs text-white/70">
                      <span className="min-w-0">Vente {i + 1}{s.size && ` · taille ${s.size}`}{s.purchasePrice > 0 && ` · achat ${fmtPlain(s.purchasePrice)}`}{s.id.startsWith('achat-') && ' · article du stock'}</span>
                      <Button variant="danger" className="!text-xs !px-3 shrink-0 my-0.5" onClick={() => onDelete(s.id)}><Trash2 className="w-3.5 h-3.5" />Supprimer</Button>
                    </li>
                  ))}
                </ul>
                <Button className="w-full mt-2" onClick={() => onKeep(groupKey(g))}>Ce sont bien {g.length} ventes</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {noSize.length > 0 && (
        <section>
          <h3 className="text-sm font-bold text-white">Taille non notée ({noSize.length})</h3>
          <p className="text-xs text-white/60 mt-0.5 mb-3">Utile pour le prix conseillé et pour savoir quelles tailles rapportent.</p>
          <ul className="space-y-2">
            {noSize.slice(0, shown).map((s) => {
              const p = purchaseOfSale(s.id, purchases), t = saleTitle(s, p);
              const sizes = p?.size && !SIZES.includes(p.size) ? [p.size, ...SIZES] : SIZES;
              return (
                <li key={s.id} className="p-3 rounded-xl flex items-center gap-3 flex-wrap" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <span className="min-w-0 flex-1 basis-40"><span className="block text-sm text-white line-clamp-2 break-words">{t}</span><span className="block text-xs text-white/60 mt-0.5">{day(s.date)} · {fmtPlain(s.salePrice)}</span></span>
                  {p?.size && <Button disabled={busy === s.id} onClick={() => setSize(s, p.size)}>Taille {p.size}</Button>}
                  <select value="" disabled={busy === s.id} onChange={(e) => setSize(s, e.target.value)} aria-label={`Taille de ${t}`}
                    className="field-input rounded-xl px-3 min-h-[44px] w-32 text-base sm:text-sm">
                    <option value="">{busy === s.id ? 'Un instant…' : 'Taille'}</option>{sizes.map((x) => <option key={x}>{x}</option>)}
                  </select>
                  {err?.id === s.id && <p className="text-xs text-red-300 basis-full" role="alert">{err.msg}</p>}
                </li>
              );
            })}
          </ul>
          {noSize.length > shown && <Button className="w-full mt-3" onClick={() => setShown((n) => n + PAGE)}>Voir la suite ({noSize.length - shown})</Button>}
        </section>
      )}
    </Sheet>
  );
}
