'use client';
import { useMemo, useState } from 'react';
import type { Sale } from '../lib/sales';
import { fmt, fmtPlain } from '../lib/sales';
import type { Purchase } from '../lib/stock';
import { earners, MIN_COMPARABLES, type EarnBy } from '../lib/insights';
import { Card, Pill } from './ui';

const BY: [EarnBy, string][] = [['categorie', 'Catégorie'], ['taille', 'Taille'], ['achat', 'Prix d’achat'], ['marque', 'Marque']];

// T-078 : ce qui rapporte vraiment, par vente. Sous 3 ventes, un groupe n'est pas classé.
export default function Earners({ sales, purchases }: { sales: Sale[]; purchases: Purchase[] }) {
  const [by, setBy] = useState<EarnBy>('categorie');
  const [all, setAll] = useState(false);
  const { rows, small, excluded } = useMemo(() => earners(sales, purchases, by), [sales, purchases, by]);
  const list = all ? rows : rows.slice(0, 6);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.avg)));
  const pl = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
  return (
    <Card className="p-4 sm:p-6">
      <h2 className="text-sm font-bold text-white">Ce qui rapporte vraiment</h2>
      <p className="text-xs text-white/60 mt-0.5 mb-3">Bénéfice moyen par vente, sur toutes tes ventes. Le délai va de l’achat à la vente.</p>
      <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1 mb-3">{BY.map(([k, l]) => <Pill key={k} active={by === k} onClick={() => { setBy(k); setAll(false); }}>{l}</Pill>)}</div>
      {rows.length === 0 ? <p className="text-sm text-white/60 py-4">Il faut au moins {MIN_COMPARABLES} ventes avec un prix d’achat dans un même groupe.</p> : (
        <ul className="space-y-3" data-earners={by}>
          {list.map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold text-white min-w-0 break-words">{r.key}</span>
                <span className="text-sm font-bold shrink-0" style={{ color: r.avg >= 0 ? '#a5b4fc' : '#fca5a5' }}>{fmt(r.avg)} <span className="text-xs font-medium text-white/60">par vente</span></span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden my-1.5" style={{ background: 'rgba(255,255,255,0.07)' }}>
                <div className="h-full rounded-full" style={{ width: `${(Math.abs(r.avg) / max) * 100}%`, background: r.avg >= 0 ? 'linear-gradient(90deg,#6366f1,#a78bfa)' : '#f87171' }} />
              </div>
              <p className="text-xs text-white/60">{pl(r.count, 'vente')} · {fmt(r.profit)} de bénéfice pour {fmtPlain(r.revenue)} de ventes · marge {String(r.margin).replace('.', ',')} %{r.days !== null && ` · vendu en ${pl(r.days, 'jour')} (${pl(r.daysN, 'vente')} suivie${r.daysN > 1 ? 's' : ''})`}</p>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 6 && <button onClick={() => setAll(!all)} className="min-h-[44px] mt-2 text-sm font-semibold text-indigo-300">{all ? 'Réduire' : `Voir les ${rows.length}`}</button>}
      {(small > 0 || excluded > 0) && <p className="text-xs text-white/55 mt-3">Non classées : {[small > 0 && `${pl(small, 'vente')} dans des groupes de moins de ${MIN_COMPARABLES}`, excluded > 0 && `${pl(excluded, 'vente')} sans prix d’achat`].filter(Boolean).join(', ')}.</p>}
    </Card>
  );
}
