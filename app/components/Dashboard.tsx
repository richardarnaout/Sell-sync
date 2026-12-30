'use client';

import { TrendingUp, Package, Euro, Percent, Tag } from 'lucide-react';
import { THRESHOLD_SALES, THRESHOLD_REVENUE } from '../lib/dashboard';
import type { SalesStats } from '../lib/useSalesStats';
import { fmt, fmtPlain } from '../lib/sales';
import { pctFr, monthFr } from '../lib/fmtFr';
import { StatCard, Card } from './ui';

// Cartes du haut, stock immobilisé, seuils annuels et récap par mois.
export default function Dashboard({ st }: { st: SalesStats }) {
  const { stats, stockImmo, yearCnt, monthRows } = st;
  const { profit: animProfit, revenue: animRevenue, count: animCount, margin: animMargin, avgSale: animAvgSale } = st.anim;
  const partial = stats.knownRevenue !== stats.totalRevenue; // ventes perso ou sans prix d'achat : hors marge
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mb-6 sm:mb-8 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
        <StatCard label="Bénéfice net" value={(animProfit >= 0 ? '+' : '') + animProfit.toFixed(2).replace('.',',') + ' €'}
          delta={stats.totalProfit} accent="#6ee7b7" icon={<Euro className="w-4 h-4" />} />
        <StatCard label="Chiffre d'affaires" value={(animRevenue > 0 ? '+' : '') + animRevenue.toFixed(2).replace('.',',') + ' €'}
          accent="#6ee7b7" icon={<TrendingUp className="w-4 h-4" />} />
        <StatCard label="Articles vendus" value={Math.round(animCount).toString()}
          accent="#c4b5fd" icon={<Package className="w-4 h-4" />} />
        <StatCard label="Marge" value={pctFr(animMargin)}
          sub={`${fmtPlain(stats.totalProfit)} ÷ ${fmtPlain(stats.knownRevenue)}${partial ? ' (ventes au prix d’achat connu)' : ' de CA'}`}
          accent="#67e8f9" icon={<Percent className="w-4 h-4" />} />
        <StatCard label="Moyenne de vente" value={animAvgSale.toFixed(2).replace('.',',') + ' €'}
          sub={stats.count > 0 ? `${fmtPlain(stats.totalRevenue)} ÷ ${stats.count} vente${stats.count > 1 ? 's' : ''}` : undefined}
          accent="#fcd34d" icon={<Tag className="w-4 h-4" />} />
      </div>

      {/* ── T-022.4 : stock immobilisé, compteur annuel, récap par mois ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 mb-6 sm:mb-8">
        <Card className="p-4">
          <p className="text-xs uppercase tracking-wide text-white/55 font-semibold">Stock immobilisé</p>
          <p className="text-2xl font-bold text-white mt-1">{stockImmo.total.toFixed(2).replace('.',',')} €</p>
          <p className="text-xs text-white/60 mt-1">{stockImmo.count} article{stockImmo.count > 1 ? 's' : ''} en stock, non vendu{stockImmo.count > 1 ? 's' : ''} (prix d'achat)</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase tracking-wide text-white/55 font-semibold">Seuils de déclaration {yearCnt.year} (indicateur)</p>
          {[
            { label:`${yearCnt.count} / ${THRESHOLD_SALES} ventes`, pct: yearCnt.salesPct },
            { label:`${fmtPlain(yearCnt.revenue)} / ${THRESHOLD_REVENUE.toLocaleString('fr-FR')} € de CA`, pct: yearCnt.revenuePct },
          ].map(b => (
            <div key={b.label} className="mt-2">
              <p className="text-xs text-white/60 mb-1">{b.label}</p>
              <div className="h-2 rounded-full overflow-hidden" style={{ background:'rgba(255,255,255,0.08)' }}>
                <div className="h-full rounded-full" style={{ width:`${b.pct}%`, background: b.pct >= 100 ? '#f59e0b' : '#6366f1' }} />
              </div>
            </div>
          ))}
          <p className="text-xs text-white/55 mt-2">Repère par année civile, sans valeur de conseil fiscal.</p>
        </Card>
      </div>
      {stats.perso.count > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-6 sm:mb-8">
          <Card className="p-4">
            <p className="text-xs uppercase tracking-wide text-white/55 font-semibold">Revente (achats Shein)</p>
            <p className="text-sm text-white/80 mt-1">CA {stats.resale.revenue.toFixed(2).replace('.',',')} € · bénéfice <span className="font-bold">{stats.resale.profit.toFixed(2).replace('.',',')} €</span></p>
            <p className="text-xs text-white/60 mt-1">{stats.resale.count} vente{stats.resale.count > 1 ? 's' : ''} · marge {pctFr(stats.resale.margin)}{stats.missing > 0 && ` sur les ${fmtPlain(stats.knownRevenue)} de ventes au prix d’achat connu`}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs uppercase tracking-wide text-white/55 font-semibold">Ventes perso</p>
            <p className="text-sm text-white/80 mt-1">CA {stats.perso.revenue.toFixed(2).replace('.',',')} €</p>
            <p className="text-xs text-white/60 mt-1">{stats.perso.count} vente{stats.perso.count > 1 ? 's' : ''}, sans marge</p>
          </Card>
        </div>
      )}
      {stats.missing > 0 && (
        <p className="text-xs text-amber-300/90 mb-4">
          {stats.missing} vente{stats.missing > 1 ? 's' : ''} : prix d'achat manquant — exclue{stats.missing > 1 ? 's' : ''} du bénéfice et de la marge ({fmtPlain(stats.resale.revenue - stats.knownRevenue)} de ventes).
        </p>
      )}
      {monthRows.length > 0 && (
        <Card className="mb-6 sm:mb-8 overflow-hidden" data-months>
          <div className="px-3 sm:px-4 pt-4 pb-3">
            <h2 className="text-sm font-bold text-white">Mois par mois</h2>
            <p className="text-xs text-white/60 mt-0.5">Marge = bénéfice ÷ ventes au prix d’achat connu (ni perso, ni prix manquant).</p>
          </div>
          <div className="hidden sm:grid grid-cols-[1.4fr_0.7fr_1fr_1fr_1.6fr] gap-2 px-4 py-2 text-xs text-white/60 font-semibold">
            <span>Mois</span><span className="text-right">Ventes</span><span className="text-right">CA</span><span className="text-right">Bénéfice</span><span className="text-right">Marge</span>
          </div>
          {monthRows.map(m => {
            const profit = <span className={`font-semibold ${m.profit >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{fmt(m.profit)}</span>;
            const margin = m.knownRevenue > 0 ? <>{pctFr(m.margin)} <span className="text-white/60 text-xs whitespace-nowrap">sur {fmtPlain(m.knownRevenue)}</span></> : <span className="text-white/60">sans marge</span>;
            return (
              <div key={m.key} className="px-3 sm:px-4 py-3 sm:py-2.5 text-sm text-white/80 border-t tabular-nums" style={{ borderColor:'rgba(255,255,255,0.05)' }}>
                <div className="hidden sm:grid grid-cols-[1.4fr_0.7fr_1fr_1fr_1.6fr] gap-2 items-baseline">
                  <span className="whitespace-nowrap">{monthFr(m.key)}</span><span className="text-right">{m.count}</span><span className="text-right text-emerald-300">{fmt(m.revenue)}</span><span className="text-right">{profit}</span><span className="text-right">{margin}</span>
                </div>
                <div className="sm:hidden">
                  <p className="flex justify-between gap-3"><b className="text-white font-semibold">{monthFr(m.key)}</b>{profit}</p>
                  <p className="flex justify-between gap-3 mt-0.5 text-xs text-white/70"><span>{m.count} vente{m.count > 1 ? 's' : ''} · CA <span className="text-emerald-300">{fmt(m.revenue)}</span></span><span className="text-right">marge {margin}</span></p>
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </>
  );
}
