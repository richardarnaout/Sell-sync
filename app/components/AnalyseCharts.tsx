'use client';

import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, AreaChart, PieChart, Pie, Cell, Legend } from 'recharts';
import { CAT_COLORS, MONTH_COLORS, fmtPlain, today, type Sale } from '../lib/sales';
import { cumulatedYears, lastMonths, MONTHS_SHORT } from '../lib/periods';
import type { SalesStats } from '../lib/useSalesStats';
import { NO_SIZE } from '../lib/stats';
import { pctFr } from '../lib/fmtFr';
import { ChartTooltip } from './ui';

// Graphiques de l'onglet Analyse.
export default function AnalyseCharts({ st, sales }: { st: SalesStats; sales: Sale[] }) {
  const { chartMonthly, byCat, topArticles, topSizes, bestPerMonth } = st;
  // T-078 tour 4 : plus de vue par jour, les deux graphiques concernés passent par mois.
  const now = today();
  const cumul = cumulatedYears(sales, now);
  const perMonth = lastMonths(sales, now).map((m) => ({ name: MONTHS_SHORT[+m.key.slice(5) - 1], ventes: m.count }));
  const maxMonth = Math.max(...perMonth.map((m) => m.ventes));
  // T-078 : un article vendu une seule fois n'est pas un « plus vendu » ; une vente sans taille n'est pas une taille.
  const repeat = topArticles.filter((a) => a.count > 1);
  const sizes = topSizes.filter((s) => s.size !== NO_SIZE);
  const noSize = topSizes.find((s) => s.size === NO_SIZE)?.count ?? 0;
  const stars = bestPerMonth.filter((r) => r.count > 1);
  const catTotal = byCat.reduce((a, c) => a + c.revenue, 0);
  const pl = (n: number) => `${n} vente${n > 1 ? 's' : ''}`;
  return (
    <>
      {/* Ligne 1 : CA vs Bénéfice + Tendance bénéfice */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <div className="card rounded-2xl p-4 sm:p-5">
          <p className="text-sm font-bold text-white mb-1">Revenus mensuels</p>
          <p className="text-xs text-white/55 mb-5">Chiffre d'affaires vs bénéfice</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartMonthly} barCategoryGap="30%" barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} width={45} tickFormatter={v => v + '\u00a0€'} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill:'rgba(255,255,255,0.03)' }} />
              <Legend itemSorter={null} wrapperStyle={{ fontSize:12, color:'rgba(255,255,255,0.6)', paddingTop:12 }} />
              <Bar dataKey="CA" name="Chiffre d’affaires" fill="#6366f1" radius={[6,6,0,0]} opacity={0.7} />
              <Bar dataKey="Bénéfice" fill="#a78bfa" radius={[6,6,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {chartMonthly.length > 1 ? (
          <div className="card rounded-2xl p-4 sm:p-5">
            <p className="text-sm font-bold text-white mb-1">Tendance bénéfice</p>
            <p className="text-xs text-white/55 mb-5">Évolution mois par mois</p>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={chartMonthly}>
                <defs>
                  <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} width={45} tickFormatter={v => v + '\u00a0€'} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="Bénéfice" stroke="#6366f1" strokeWidth={2.5} fill="url(#profitGrad)" dot={{ fill:'#6366f1', strokeWidth:0, r:4 }} activeDot={{ r:6, fill:'#a78bfa' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="card rounded-2xl p-5 flex items-center justify-center">
            <p className="text-white/55 text-sm">Ajoute des ventes sur plusieurs mois pour voir la tendance</p>
          </div>
        )}
      </div>

      {/* Ligne 2 : Coûts vs CA + Pie catégories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <div className="card rounded-2xl p-4 sm:p-5">
          <p className="text-sm font-bold text-white mb-1">Coûts vs Revenus</p>
          <p className="text-xs text-white/55 mb-5">Achats + port + booster{st.stats.missing > 0 && ' ; les prix d’achat manquants comptent pour 0 €'}</p>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartMonthly}>
              <defs>
                <linearGradient id="caGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f87171" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#f87171" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} width={45} tickFormatter={v => v + '\u00a0€'} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize:12, color:'rgba(255,255,255,0.6)', paddingTop:12 }} />
              <Area type="monotone" dataKey="CA" name="Chiffre d’affaires" stroke="#06b6d4" strokeWidth={2} fill="url(#caGrad)" dot={false} />
              <Area type="monotone" dataKey="Coûts" stroke="#f87171" strokeWidth={2} fill="url(#costGrad)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {byCat.length > 0 && (
          <div className="card rounded-2xl p-4 sm:p-5">
            <p className="text-sm font-bold text-white mb-1">Par catégorie</p>
            <p className="text-xs text-white/55 mb-4">Répartition du chiffre d'affaires ({fmtPlain(catTotal)})</p>
            <div className="flex flex-col sm:flex-row gap-6 md:gap-3 lg:gap-6 items-center">
              <div className="w-full sm:w-[45%] md:w-[38%] lg:w-[45%] shrink-0">
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie data={byCat} dataKey="revenue" nameKey="name" cx="50%" cy="50%" outerRadius={80} paddingAngle={3} innerRadius={40}>
                      {byCat.map((entry) => (
                        <Cell key={entry.name} fill={CAT_COLORS[entry.name] ?? '#6366f1'} opacity={0.85} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => fmtPlain(Number(v))} contentStyle={{ background:'#12141f', border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, color:'white', fontSize:12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full sm:flex-1 space-y-2">
                {byCat.map(c => (
                  <div key={c.name} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <div className="w-2 h-2 rounded-full shrink-0" style={{ background: CAT_COLORS[c.name] ?? '#6366f1' }} />
                      <span className="text-white/55 font-medium">{c.name}</span>
                      <span className="text-white/60">{pl(c.count)}</span>
                    </div>
                    <span className="font-semibold text-white text-right whitespace-nowrap">{fmtPlain(c.revenue)} <span className="text-white/60 font-medium">{pctFr(catTotal > 0 ? (c.revenue / catTotal) * 100 : 0)}</span></span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Courbes mensuelles comparées ── */}
      {chartMonthly.length >= 2 && (
        <div className="card rounded-2xl p-4 sm:p-5">
          <p className="text-sm font-bold text-white mb-1">Comparaison mensuelle</p>
          <p className="text-xs text-white/55 mb-5">Bénéfice cumulé mois par mois depuis janvier, une courbe par année</p>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={cumul.data} margin={{ right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} width={45} tickFormatter={v => v + '\u00a0€'} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize:12, color:'rgba(255,255,255,0.6)', paddingTop:12 }} />
              {cumul.years.map((m, i) => (
                <Line key={m} type="monotone" dataKey={m} stroke={MONTH_COLORS[i % MONTH_COLORS.length]}
                  strokeWidth={2} dot={{ r:3 }} activeDot={{ r:5 }} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* ── Top articles + Top tailles ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        {topArticles.length > 0 && (
          <div className="card rounded-2xl p-4 sm:p-5">
            <p className="text-sm font-bold text-white mb-1">Articles les plus vendus</p>
            <p className="text-xs text-white/55 mb-4">Vendus au moins deux fois, en nombre de ventes{st.doubtfulCount > 0 && ` (sans ${pl(st.doubtfulCount)} peut-être en double)`}</p>
            {repeat.length === 0 ? <p className="text-sm text-white/70">Aucun article vendu deux fois pour l’instant.</p> : (
              <ul className="space-y-3" data-top-articles>
                {repeat.map((a) => (
                  <li key={a.name}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-white/85 min-w-0 break-words">{a.name}</span>
                      <span className="shrink-0 font-semibold text-white">{pl(a.count)}</span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden mt-1.5" style={{ background:'rgba(255,255,255,0.07)' }}>
                      <div className="h-full rounded-full" style={{ width:`${(a.count / repeat[0].count) * 100}%`, background:'#6366f1' }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {sizes.length > 0 && (
          <div className="card rounded-2xl p-4 sm:p-5">
            <p className="text-sm font-bold text-white mb-1">Tailles les plus vendues</p>
            <p className="text-xs text-white/55 mb-4">Nombre de ventes par taille{noSize > 0 && ` ; ${pl(noSize)} sans taille notée, hors graphique`}</p>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={sizes} barCategoryGap="25%">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="size" tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} width={25} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill:'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="count" name="Ventes" radius={[6,6,0,0]}>
                  {sizes.map((_, i) => (
                    <Cell key={i} fill={MONTH_COLORS[i % MONTH_COLORS.length]} opacity={0.85} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* ── Article phare par mois + Ventes par mois ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {bestPerMonth.length > 0 && (
          <div className="card rounded-2xl p-4 sm:p-5">
            <p className="text-sm font-bold text-white mb-1">Article phare par mois</p>
            <p className="text-xs text-white/55 mb-4">Un article vendu au moins deux fois dans le mois</p>
            <div className="space-y-2">
              {stars.length === 0 && <p className="text-sm text-white/70">Aucun article vendu deux fois dans le même mois pour l’instant.</p>}
              {stars.slice(0, 8).map(row => (
                <div key={row.month} className="flex items-center justify-between px-3 py-2.5 rounded-xl"
                  style={{ background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.06)' }}>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-bold text-white/60 w-16 shrink-0">{row.month}</span>
                    <span className="text-xs font-semibold text-white/80 break-words min-w-0">{row.article}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-2">
                    <span className="text-xs text-white/55">{row.count}×</span>
                    <span className="text-xs font-bold" style={{ color: row.profit >= 0 ? '#a5b4fc' : '#f87171' }}>
                      {(row.profit >= 0 ? '+' : '') + row.profit.toFixed(2).replace('.', ',') + ' €'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {sales.length >= 5 && (
          <div className="card rounded-2xl p-4 sm:p-5">
            <p className="text-sm font-bold text-white mb-1">Ventes par mois</p>
            <p className="text-xs text-white/55 mb-4">Nombre de ventes, sur les 12 derniers mois</p>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={perMonth} barCategoryGap="25%">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill:'rgba(255,255,255,0.6)', fontSize:12 }} axisLine={false} tickLine={false} width={25} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill:'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="ventes" name="Ventes" radius={[6,6,0,0]}>
                  {perMonth.map((entry, i) => <Cell key={i} fill={entry.ventes === maxMonth && maxMonth > 0 ? '#6366f1' : 'rgba(99,102,241,0.3)'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </>
  );
}
