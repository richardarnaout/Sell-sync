'use client';
// T-078 tour 4 : choix de la période dans Ventes, seulement des mois et des années.
import { ChevronLeft, ChevronRight, Trophy } from 'lucide-react';
import type { Sale } from '../lib/sales';
import { fmt } from '../lib/sales';
import { totals } from '../lib/dashboard';
import { bestOfYear, monthName, MONTHS_SHORT, salesOfYear, shiftMonth, yearMonths, yearOf, yearsOf } from '../lib/periods';
import { Button, Card } from './ui';

export interface Period { year: number; month: string | null }   // month null = toute l'année
const pl = (n: number) => `${n} vente${n > 1 ? 's' : ''}`;
const gain = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(2).replace('.', ',');

export default function SalesPeriod({ sales, now, period, setPeriod, rebuy }: { sales: Sale[]; now: string; period: Period; setPeriod: (p: Period) => void; rebuy: React.ReactNode }) {
  const { year, month } = period;
  const years = yearsOf(sales, now), rows = yearMonths(sales, year), tot = totals(salesOfYear(sales, year)), best = bestOfYear(rows);
  const lastSale = sales.reduce((a, s) => (s.date.slice(0, 7) > a ? s.date.slice(0, 7) : a), now.slice(0, 7));
  const step = (n: number) => { if (month) { const k = shiftMonth(month, n); setPeriod({ year: yearOf(k), month: k }); } };
  return (
    <div data-period>
      <Card className="p-3 sm:p-4 max-w-3xl">
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5" role="group" aria-label={`Mois de ${year}`}>
          {rows.map((r, i) => {
            const on = month === r.key, off = r.key > lastSale;
            return (
              <button key={r.key} type="button" disabled={off} aria-pressed={on} onClick={() => setPeriod({ year, month: r.key })} data-month={r.key}
                aria-label={`${monthName(r.key)} ${year}, ${r.count ? `${pl(r.count)}, ${gain(r.profit)} €` : 'aucune vente'}`}
                className="min-h-[48px] min-w-0 rounded-xl px-0.5 py-1 text-center disabled:opacity-30"
                style={on ? { background: '#4f46e5', color: '#fff' } : { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.85)' }}>
                <span className="block text-sm font-semibold">{MONTHS_SHORT[i]}</span>
                <span className="block text-xs whitespace-nowrap" style={{ color: on ? '#fff' : !r.count ? 'rgba(255,255,255,0.55)' : r.profit >= 0 ? '#6ee7b7' : '#fca5a5' }}>{r.count ? gain(r.profit) : '–'}</span>
              </button>
            );
          })}
        </div>
        {best && <p className="text-xs text-white/75 mt-2 px-1 flex items-center gap-1.5" data-best-year><Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />Meilleur mois : {monthName(best.key).toLowerCase()}, {fmt(best.profit)}</p>}
        {/* Années : volontairement discrètes, sous les mois. */}
        <div className="flex items-center gap-1 mt-2 pt-1 border-t border-white/10 text-white/60">
          <button type="button" onClick={() => setPeriod({ year: year - 1, month: null })} disabled={year <= years[0]} aria-label={`Année ${year - 1}`} className="shrink-0 w-11 h-11 flex items-center justify-center rounded-xl disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" onClick={() => setPeriod({ year, month: null })} aria-pressed={!month} data-year-total className={`flex-1 min-w-0 min-h-[44px] rounded-xl flex items-center justify-center gap-2 text-xs whitespace-nowrap ${!month ? 'text-white bg-white/10' : ''}`}>
            <span className="font-semibold" data-year aria-live="polite">{year}</span>
            <span>{pl(tot.count)}</span>
            <span>{fmt(tot.profit)}</span>
          </button>
          <button type="button" onClick={() => setPeriod({ year: year + 1, month: null })} disabled={year >= years[years.length - 1]} aria-label={`Année ${year + 1}`} className="shrink-0 w-11 h-11 flex items-center justify-center rounded-xl disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
        </div>
      </Card>

      {!month && <p className="text-sm text-white/75 mt-4 max-w-3xl" data-year-line>Toute l’année {year} : <span className="text-emerald-300 font-semibold">{fmt(tot.revenue)}</span> encaissés, <span className={`font-semibold ${tot.profit >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{fmt(tot.profit)}</span> de bénéfice.</p>}

      {!month && rebuy}

      {month && (
        <div className="flex items-center justify-between gap-2 mt-4 max-w-3xl" data-month-nav>
          <Button icon onClick={() => step(-1)} disabled={month <= `${years[0]}-01`} aria-label="Mois précédent" className="disabled:opacity-30"><ChevronLeft className="w-5 h-5" /></Button>
          <h2 className="text-base font-bold text-white" aria-live="polite">{monthName(month)} {year}</h2>
          <Button icon onClick={() => step(1)} disabled={month >= lastSale} aria-label="Mois suivant" className="disabled:opacity-30"><ChevronRight className="w-5 h-5" /></Button>
        </div>
      )}
    </div>
  );
}
