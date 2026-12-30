import { useMemo } from 'react';
import { Sale, knownProfit } from './sales';
import { Purchase } from './stock';
import { withoutDoubtful } from './insights';
import { monthTable, immobilised, yearCounter } from './dashboard';
import {
  headlineStats, groupByMonth, byCategory, compareMonths, topArticles, topSizes,
  bestPerMonth, byDayOfWeek, buildSuggestions, chartMonthly, bestMonth, computeGoal,
} from './stats';
import { useCountUp } from './useCountUp';

// Toutes les données dérivées affichées (mémorisées) ; les calculs sont dans stats.ts / dashboard.ts.
export function useSalesStats(sales: Sale[], purchases: Purchase[], selectedMonth: string | null, doubtful: Sale[][] = []) {
  const stats     = useMemo(() => headlineStats(sales, selectedMonth), [sales, selectedMonth]);
  const stockImmo = useMemo(() => immobilised(purchases), [purchases]);
  const yearCnt   = useMemo(() => yearCounter(sales, new Date().getFullYear()), [sales]);
  const monthRows = useMemo(() => monthTable(sales), [sales]);

  const anim = {
    profit:  useCountUp(stats.totalProfit),
    revenue: useCountUp(stats.totalRevenue),
    count:   useCountUp(stats.count),
    margin:  useCountUp(stats.avgMargin),
    avgSale: useCountUp(stats.avgSalePrice),
  };

  // T-078 : conseils et classements comptent une seule fois une vente peut-être en double ; les totaux, eux, comptent tout.
  const sure            = useMemo(() => withoutDoubtful(sales, doubtful), [sales, doubtful]);
  const sureMonths      = useMemo(() => groupByMonth(sure, knownProfit), [sure]);
  const byMonth         = useMemo(() => groupByMonth(sales, knownProfit), [sales]);
  const byMonthDesc     = useMemo(() => [...byMonth].reverse(), [byMonth]);
  const byCat           = useMemo(() => byCategory(sales, knownProfit), [sales]);
  const monthComparison = useMemo(() => compareMonths(byMonth, knownProfit), [byMonth]);
  const topArts         = useMemo(() => topArticles(sure, knownProfit), [sure]);
  const sizes           = useMemo(() => topSizes(sales), [sales]);
  const bestPerMo       = useMemo(() => bestPerMonth(sureMonths, knownProfit), [sureMonths]);
  const byDow           = useMemo(() => byDayOfWeek(sales, knownProfit), [sales]);
  const suggestions     = useMemo(() => buildSuggestions(sales, topArts, byDow, byMonth, sizes, new Date(), sure),
    [sales, sure, topArts, byDow, byCat, byMonth, sizes]);
  const chart           = useMemo(() => chartMonthly(byMonth), [byMonth]);
  const best            = useMemo(() => bestMonth(byMonth), [byMonth]);
  const goal            = useMemo(() => computeGoal(byMonth, sales), [byMonth, sales]);

  return {
    stats, stockImmo, yearCnt, monthRows, anim,
    byMonthDesc, byCat, monthComparison, topArticles: topArts, topSizes: sizes,
    bestPerMonth: bestPerMo, byDayOfWeek: byDow, suggestions, chartMonthly: chart, bestMonth: best, goal,
    doubtfulCount: sales.length - sure.length,
  };
}
export type SalesStats = ReturnType<typeof useSalesStats>;
