'use client';

import { Sparkles } from 'lucide-react';
import Earners from './Earners';
import AiTools from './AiTools';
import SalesPace from './SalesPace';
import AnalyseCharts from './AnalyseCharts';
import { EmptyState, Card, Badge } from './ui';
import Dashboard from './Dashboard';
import MonthPills from './MonthPills';
import { Sale, fmt } from '../lib/sales';
import type { Purchase } from '../lib/stock';
import type { SalesStats } from '../lib/useSalesStats';

// Onglet Analyse : meilleur mois, rythme, suggestions, outils IA, graphiques.
export default function Analyse({ sales, purchases, st, onEmptyAdd, selectedMonth, setSelectedMonth }: {
  sales: Sale[]; purchases: Purchase[]; st: SalesStats; selectedMonth: string | null; setSelectedMonth: (k: string | null) => void; onEmptyAdd: () => void;
}) {
  const { bestMonth, goal } = st;
  // T-078 tour 4 : Khaled raisonne au mois, la suggestion sur les jours de la semaine n'est plus affichée.
  const suggestions = st.suggestions.filter((s) => !/jours? les? plus actifs?/i.test(s.title));
  return (
    <div className="animate-fade-in">
      {/* Chiffres clés (ex-tableau de bord du haut), filtrés par le mois choisi */}
      <MonthPills byMonthDesc={st.byMonthDesc} selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth} />
      <Dashboard st={st} />
      {sales.length === 0 ? (
        <EmptyState onAdd={onEmptyAdd} label="Ajoute des ventes pour voir les graphiques" />
      ) : (
        <div className="space-y-4 sm:space-y-6">
          {/* Best month highlight */}
          {bestMonth && (
            <Card className="px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
              style={{ background:'linear-gradient(135deg,rgba(99,102,241,0.12),rgba(139,92,246,0.08))', border:'1px solid rgba(99,102,241,0.2)' }}>
              <div>
                <p className="text-xs text-white/60 font-semibold uppercase tracking-wide mb-1">Meilleur mois (bénéfice)</p>
                <p className="text-white font-bold text-lg">{bestMonth[1].label}</p>
                <p className="text-xs text-white/60 mt-0.5">{bestMonth[1].sales.length} vente{bestMonth[1].sales.length > 1 ? 's' : ''}</p>
              </div>
              <div className="sm:text-right">
                <p className="text-2xl sm:text-3xl font-bold text-emerald-300">{(bestMonth[1].profit >= 0 ? '+' : '') + bestMonth[1].profit.toFixed(2).replace('.', ',')} €</p>
                <p className="text-xs text-white/55 mt-1">CA <span className="text-emerald-300">{fmt(bestMonth[1].revenue)}</span></p>
              </div>
            </Card>
          )}

          {/* ── Rythme passé ── */}
          {goal && <SalesPace goal={goal} />}

          {/* ── T-078 : ce qui rapporte ── */}
          <Earners sales={sales} purchases={purchases} />

          {/* ── Suggestions intelligentes ── */}
          {suggestions.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                <p className="text-sm font-bold text-white">Suggestions</p>
                <Badge color="#a5b4fc">basées sur tes données</Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3" data-suggestions>
                {suggestions.map((s, i) => {
                  const c = {
                    success:{ bg:'rgba(16,185,129,0.08)',  border:'rgba(16,185,129,0.25)', label:'#34d399', dot:'#10b981' },
                    info:   { bg:'rgba(99,102,241,0.08)',  border:'rgba(99,102,241,0.25)', label:'#a5b4fc', dot:'#6366f1' },
                    tip:    { bg:'rgba(6,182,212,0.08)',   border:'rgba(6,182,212,0.25)',  label:'#67e8f9', dot:'#06b6d4' },
                    warning:{ bg:'rgba(245,158,11,0.08)',  border:'rgba(245,158,11,0.25)', label:'#fcd34d', dot:'#f59e0b' },
                  }[s.type];
                  return (
                    <Card key={i} className="p-4"
                      style={{ background:c.bg, border:`1px solid ${c.border}` }}>
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background:c.dot }} />
                        <p className="text-xs font-bold leading-tight" style={{ color:c.label }}>{s.title}</p>
                      </div>
                      <p className="text-xs text-white/75 leading-relaxed">{s.body}</p>
                    </Card>
                  );
                })}
              </div>
              {st.doubtfulCount > 0 && <p className="text-xs text-white/60 mt-3">{st.doubtfulCount} vente{st.doubtfulCount > 1 ? 's' : ''} peut-être en double : comptée{st.doubtfulCount > 1 ? 's' : ''} dans les totaux, pas dans les classements (à confirmer dans Ventes, « à vérifier »).</p>}
            </div>
          )}

          {/* Outils IA */}
          <AiTools month={selectedMonth ?? st.byMonthDesc[0]?.[0] ?? null} hasSales={sales.length > 0} />

          <AnalyseCharts st={st} sales={sales} />

        </div>
      )}
    </div>
  );
}
