'use client';

import { CalendarDays } from 'lucide-react';
import { fmtPlain } from '../lib/sales';
import type { Goal } from '../lib/stats';
import { Card } from './ui';

// T-078 : rythme passé, mois par mois. Aucun objectif ici : le seul objectif du mois est celui que Khaled fixe dans « Pour toi ».
export default function SalesPace({ goal }: { goal: Goal }) {
  const n = goal.monthsCount, avg = goal.avgCount.toFixed(1).replace('.', ',');
  const inAvg = goal.months.filter((m) => !goal.finishedOnly || !m.isCurrent);
  const count = inAvg.reduce((a, m) => a + m.count, 0), revenue = inAvg.reduce((a, m) => a + m.revenue, 0);
  const max = Math.max(1, ...goal.months.map((m) => m.revenue));
  return (
    <Card className="p-4 sm:p-6" data-pace>
      <h2 className="text-sm font-bold text-white flex items-center gap-2"><CalendarDays className="w-4 h-4 text-emerald-400" />Ton rythme de vente</h2>
      <p className="text-sm text-white/80 mt-1">En moyenne <b className="text-white">{avg} ventes</b> et <b className="text-white">{fmtPlain(goal.avgRev)}</b> par mois.</p>
      <p className="text-xs text-white/60 mt-0.5 mb-4">
        {count} ventes et {fmtPlain(revenue)} sur {n} mois{goal.finishedOnly ? (n > 1 ? ' terminés' : ' terminé') : ''}{goal.finishedOnly && goal.months.some((m) => m.isCurrent) ? ' ; le mois en cours n’y compte pas encore' : ''}.
      </p>
      <ul className="space-y-3">
        {goal.months.slice(0, 6).map((m) => (
          <li key={m.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-white/80">{m.label}{m.isCurrent && <span className="text-white/60"> (en cours)</span>}</span>
              <span className="font-semibold text-white shrink-0">{m.count} vente{m.count > 1 ? 's' : ''} · {fmtPlain(m.revenue)}</span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden mt-1.5" style={{ background: 'rgba(255,255,255,0.07)' }}>
              <div className="h-full rounded-full" style={{ width: `${(m.revenue / max) * 100}%`, background: m.isCurrent ? '#6366f1' : '#10b981' }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
