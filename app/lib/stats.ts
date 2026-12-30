// Calculs purs de l'onglet Analyse et des cartes (T-022.8 : sortis de page.tsx, logique inchangée).
// Vérifiés par `npm run verif:stats`.
import { Sale, calcProfit, knownProfit, parseDate, today } from './sales';
import { totals, missingPurchase } from './dashboard';
import { earners } from './insights';

export interface MonthBucket { label: string; labelShort: string; sales: Sale[]; profit: number; revenue: number; cost: number }
export type MonthEntry = [string, MonthBucket];
export type SugType = 'success'|'info'|'tip'|'warning';
export interface Suggestion { type: SugType; title: string; body: string }

/** Cartes du haut, filtrées par mois sélectionné (null = tout). */
export function headlineStats(sales: Sale[], selectedMonth: string | null) {
  const filtered = selectedMonth ? sales.filter(x => x.date.slice(0,7) === selectedMonth) : sales;
  const t = totals(filtered);
  const totalCost    = filtered.reduce((s,x) => s + x.purchasePrice + x.shippingCost + x.boosterCost, 0);
  const avgSalePrice = filtered.length ? t.revenue / filtered.length : 0;
  // Marge = bénéfice total ÷ CA total (T-022.4) ; ventes sans prix d'achat exclues du bénéfice.
  return { totalProfit: t.profit, totalRevenue: t.revenue, count: t.count, avgMargin: t.margin, totalCost, avgSalePrice, missing: t.missing, knownRevenue: t.knownRevenue, resale: t.resale, perso: t.perso };
}
export type HeadlineStats = ReturnType<typeof headlineStats>;

/** Ventes regroupées par mois (clé AAAA-MM), ordre chronologique. */
export function groupByMonth(sales: Sale[], profitOf: (s: Sale) => number = calcProfit): MonthEntry[] {
  const map: Record<string, MonthBucket> = {};
  for (const s of sales) {
    const key = s.date.slice(0,7);
    if (!map[key]) {
      const d = parseDate(s.date + '-01');
      const label = d.toLocaleDateString('fr-FR', { month:'long', year:'numeric' });
      const labelShort = d.toLocaleDateString('fr-FR', { month:'short', year:'2-digit' });
      map[key] = { label: label.charAt(0).toUpperCase() + label.slice(1), labelShort, sales:[], profit:0, revenue:0, cost:0 };
    }
    map[key].sales.push(s);
    map[key].profit  += profitOf(s);
    map[key].revenue += s.salePrice;
    map[key].cost    += s.purchasePrice + s.shippingCost + s.boosterCost;
  }
  return Object.entries(map).sort((a,b) => a[0].localeCompare(b[0]));
}

/** Par catégorie (camembert), CA décroissant. */
export function byCategory(sales: Sale[], profitOf: (s: Sale) => number = calcProfit) {
  const map: Record<string,{ count:number; profit:number; revenue:number }> = {};
  for (const s of sales) {
    if (!map[s.category]) map[s.category] = { count:0, profit:0, revenue:0 };
    map[s.category].count++;
    map[s.category].profit  += profitOf(s);
    map[s.category].revenue += s.salePrice;
  }
  return Object.entries(map).map(([name,v]) => ({ name, ...v })).sort((a,b) => b.revenue - a.revenue);
}

/** Bénéfice cumulé jour par jour des 8 derniers mois. */
export function compareMonths(byMonth: MonthEntry[], profitOf: (s: Sale) => number = calcProfit, day0 = today()) {
  if (byMonth.length < 2) return { data: [], months: [] as string[] };
  const recent = byMonth.slice(-8);
  const data = Array.from({ length: 31 }, (_, i) => {
    const day = i + 1;
    const row: Record<string, number | string> = { day };
    for (const [key, m] of recent) {
      // Une courbe s'arrête aujourd'hui, ou au dernier jour du mois : pas de ligne plate sur des jours qui n'existent pas.
      if (`${key}-${String(day).padStart(2, '0')}` > day0 || day > new Date(+key.slice(0, 4), +key.slice(5, 7), 0).getDate()) continue;
      row[m.labelShort] = parseFloat(
        m.sales.filter(s => parseInt(s.date.slice(8, 10)) <= day)
          .reduce((sum, s) => sum + profitOf(s), 0).toFixed(2)
      );
    }
    return row;
  });
  return { data, months: recent.map(([, m]) => m.labelShort) };
}

export function topArticles(sales: Sale[], profitOf: (s: Sale) => number = calcProfit) {
  const map: Record<string, { count: number; profit: number }> = {};
  for (const s of sales) {
    if (!map[s.article]) map[s.article] = { count: 0, profit: 0 };
    map[s.article].count++;
    map[s.article].profit += profitOf(s);
  }
  return Object.entries(map)
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.count - a.count).slice(0, 8);
}

/** Étiquette des ventes sans taille : comptées, jamais classées comme une taille. */
export const NO_SIZE = 'N/A';
export function topSizes(sales: Sale[]) {
  const map: Record<string, number> = {};
  for (const s of sales) { const sz = s.size || NO_SIZE; map[sz] = (map[sz] || 0) + 1; }
  return Object.entries(map).map(([size, count]) => ({ size, count })).sort((a, b) => b.count - a.count);
}

/** Article le plus vendu de chaque mois, le plus récent en premier. */
export function bestPerMonth(byMonth: MonthEntry[], profitOf: (s: Sale) => number = calcProfit) {
  return [...byMonth].reverse().map(([, month]) => {
    const map: Record<string, { count: number; profit: number }> = {};
    for (const s of month.sales) {
      if (!map[s.article]) map[s.article] = { count: 0, profit: 0 };
      map[s.article].count++;
      map[s.article].profit += profitOf(s);
    }
    const best = Object.entries(map).sort((a, b) => b[1].count - a[1].count)[0];
    return {
      month: month.labelShort,
      article: best ? best[0] : '—',
      count: best ? best[1].count : 0,
      profit: best ? best[1].profit : 0,
    };
  });
}

/** Ventes et bénéfice par jour de semaine (lundi en premier). */
export function byDayOfWeek(sales: Sale[], profitOf: (s: Sale) => number = calcProfit) {
  const DAYS = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
  const map = DAYS.map(d => ({ day: d, ventes: 0, profit: 0 }));
  for (const s of sales) {
    const dow = (parseDate(s.date).getDay() + 6) % 7;
    map[dow].ventes++;
    map[dow].profit += profitOf(s);
  }
  return map;
}

const eur = (n: number) => n.toFixed(2).replace('.', ',') + '\u00a0€';
const pct = (n: number, d = 0) => n.toFixed(d).replace('.', ',') + ' %';

export function buildSuggestions(
  sales: Sale[],
  arts: ReturnType<typeof topArticles>,
  days: ReturnType<typeof byDayOfWeek>,
  byMonth: MonthEntry[],
  sizes: ReturnType<typeof topSizes>,
  now: Date = new Date(),
  sure: Sale[] = sales, // T-078 : sans les ventes peut-être en double, pour les classements et records
): Suggestion[] {
  if (sales.length < 3) return [];
  const items: Suggestion[] = [];
  const DAYS_FULL = ['lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'];

  if (arts.length > 0 && arts[0].count >= 2) {
    const a = arts[0];
    items.push({ type:'success', title:'Article phare à relancer',
      body:`« ${a.name} » s'est vendu ${a.count} fois — c'est ton best-seller. Pense à en racheter pour continuer à le revendre.` });
  }

  const ratios = Object.entries(sure.reduce((m, s) => {
    if (s.isPersonal || missingPurchase(s)) return m;
    if (!m[s.article]) m[s.article] = { p:0, r:0, n:0 };
    m[s.article].n++; m[s.article].p += knownProfit(s); m[s.article].r += s.salePrice; return m;
  }, {} as Record<string,{p:number;r:number;n:number}>))
  .filter(([, v]) => v.n >= 3 && v.r > 0 && v.p > 0) // moins de 3 ventes : un coup de chance, pas un conseil
  .map(([name, v]) => ({ name, ...v, margin:(v.p/v.r)*100 }))
  .sort((a,b) => b.margin - a.margin || b.n - a.n);
  if (ratios.length > 0 && ratios[0].margin > 30) {
    items.push({ type:'success', title:'Meilleur ratio de revente',
      body:`« ${ratios[0].name} » : ${eur(ratios[0].p)} de bénéfice pour ${eur(ratios[0].r)} de vente, soit ${pct(ratios[0].margin)}. C'est ta marge la plus haute parmi les articles vendus au moins 3 fois (${ratios[0].n} ventes).` });
  }

  const maxV = Math.max(...days.map(d => d.ventes));
  if (maxV > 0) {
    // T-078 : un constat chiffré, pas une consigne. Sous 50 ventes, l'écart entre deux jours peut venir du hasard.
    const top = DAYS_FULL.filter((_, i) => days[i].ventes === maxV);
    const total = days.reduce((a, d) => a + d.ventes, 0);
    items.push({ type:'tip', title: top.length > 1 ? 'Tes jours les plus actifs' : 'Ton jour le plus actif',
      body:`${maxV} de tes ${total} ventes sont tombées un ${top.join(', ').replace(/, ([^,]*)$/, ' (autant un $1)')}.${total < 50 ? ' C’est trop peu de ventes pour en faire une règle : garde ton rythme et regarde si ça se confirme.' : ' Tu peux tester une publication la veille.'}` });
  }

  // Tour 5 : même critère et mêmes ventes que « Ce qui rapporte vraiment » (bénéfice moyen par vente), sinon les deux se contredisent.
  const c = earners(sales, [], 'categorie').rows[0];
  if (c && c.avg > 0 && c.key !== 'Autre') {
    items.push({ type:'info', title:'Catégorie à privilégier',
      body:`« ${c.key} » est la catégorie qui te rapporte le plus par vente : ${eur(c.avg)} de bénéfice en moyenne, sur ${c.count} ventes.` });
  }

  if (byMonth.length >= 2) {
    const last = byMonth[byMonth.length-1][1];
    const prev = byMonth[byMonth.length-2][1];
    // T-078 : mois en cours comparé au mois précédent À LA MÊME DATE (un mois entamé paraissait toujours en baisse).
    const curKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const upTo = byMonth[byMonth.length-1][0] === curKey ? now.getDate() : 31;
    const before = prev.sales.reduce((a, s) => a + (+s.date.slice(8, 10) <= upTo ? knownProfit(s) : 0), 0);
    const diff = last.profit - before;
    if (diff > 2) items.push({ type:'success', title:'Mois en progression',
      body:`${eur(last.profit)} de bénéfice en ${last.label.toLowerCase()} contre ${eur(before)} en ${prev.label.toLowerCase()}${upTo < 31 ? ' à la même date' : ''} : +${eur(diff)}.` });
    else if (diff < -2 && last.sales.length > 0) items.push({ type:'warning', title:'Mois en ralentissement',
      body:`${eur(last.profit)} de bénéfice en ${last.label.toLowerCase()} contre ${eur(before)} en ${prev.label.toLowerCase()}${upTo < 31 ? ' à la même date' : ''} : −${eur(Math.abs(diff))}. Relance ou renouvelle tes annonces.` });
  }

  const known = sizes.filter(s => s.size !== NO_SIZE);
  if (known.length > 0 && known[0].count >= 2) {
    const sz = known[0];
    items.push({ type:'tip', title:'Taille à cibler lors de tes achats',
      body:`La taille ${sz.size} est ta plus vendue (${sz.count} ventes). Priorise cette taille quand tu sources.` });
  }

  const t = totals(sales), mg = t.margin;
  const how = `${eur(t.profit)} de bénéfice sur ${eur(t.knownRevenue)} de ventes au prix d'achat connu`;
  if (sales.length >= 5) {
    if (mg >= 40) items.push({ type:'success', title:'Excellente marge globale',
      body:`${pct(mg, 1)} : ${how}.` });
    else if (mg > 0 && mg < 20) items.push({ type:'warning', title:'Marge à améliorer',
      body:`${pct(mg, 1)} : ${how}. Vise des articles plus rares ou des prix d'achat plus bas.` });
  }

  const best = [...sure].sort((a,b) => knownProfit(b)-knownProfit(a))[0];
  const bp = knownProfit(best);
  if (bp > 8) items.push({ type:'success', title:'Ta vente la plus rentable',
    body:`« ${best.article} » t'a rapporté ${eur(bp)} net. C'est ton record.` });

  return items;
}

const shortMonth = (key: string) => parseDate(key + '-01').toLocaleDateString('fr-FR', { month:'short', year:'2-digit' });

/** Données des graphiques : les mois sans vente entre le premier et le dernier sortent à zéro.
 *  groupByMonth ne change pas : moyennes, meilleur mois et totaux restent calculés sur les mois vendus. */
export function chartMonthly(byMonth: MonthEntry[]) {
  if (!byMonth.length) return [];
  const map = new Map(byMonth), last = byMonth[byMonth.length - 1][0];
  const keys: string[] = [];
  let [y, m] = byMonth[0][0].split('-').map(Number);
  for (let key = byMonth[0][0]; key <= last; key = `${y}-${String(m).padStart(2, '0')}`) {
    keys.push(key);
    if (++m > 12) { m = 1; y++; }
  }
  const round = (n: number) => parseFloat(n.toFixed(2));
  return keys.map((key) => {
    const b = map.get(key);
    return { name: b?.labelShort ?? shortMonth(key), 'CA': round(b?.revenue ?? 0), 'Bénéfice': round(b?.profit ?? 0), 'Coûts': round(b?.cost ?? 0) };
  });
}

export function bestMonth(byMonth: MonthEntry[]): MonthEntry | null {
  return byMonth.length ? byMonth.reduce((a,b) => b[1].profit > a[1].profit ? b : a) : null;
}

// ── Objectif de vente (coach) ──
// Quota = ta MOYENNE depuis le début (tous tes mois). C'est le minimum de
// régularité à tenir chaque mois. Aucune majoration : viser sa moyenne.
export function computeGoal(byMonth: MonthEntry[], sales: Sale[], now: Date = new Date()) {
  if (!byMonth.length) return null;
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const curKey = ymd(now).slice(0, 7);

  // Moyenne sur tout l'historique
  // T-078 : un mois sans vente (août) compte dans la moyenne ; dès 3 mois finis, le mois entamé n'y compte plus.
  const finished = byMonth.filter(([k]) => k < curKey);
  const base = finished.length >= 3 ? finished : byMonth;
  const nth = (k: string) => +k.slice(0, 4) * 12 + +k.slice(5, 7);
  const span = finished.length >= 3 ? nth(curKey) - nth(base[0][0]) : nth(base[base.length - 1][0]) - nth(base[0][0]) + 1;
  const avgCount = base.reduce((s, [, m]) => s + m.sales.length, 0) / span;
  const avgRev   = base.reduce((s, [, m]) => s + m.revenue, 0) / span;
  const targetCount = Math.max(1, Math.round(avgCount));
  const targetRev   = Math.max(5, Math.round(avgRev / 5) * 5);

  // Cible hebdo (le mois calendaire fait ~daysInMonth/7 semaines)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const weeksInMonth = daysInMonth / 7;
  const weekCountTarget = Math.max(1, Math.round(targetCount / weeksInMonth));
  const weekRevTarget   = Math.max(5, Math.round((targetRev / weeksInMonth) / 5) * 5);

  // Un objet par mois actif : résultat vs quota (le plus récent en premier)
  const months = [...byMonth].reverse().map(([key, m]) => ({
    key, label: m.label, labelShort: m.labelShort,
    count: m.sales.length, revenue: m.revenue,
    met: m.sales.length >= targetCount && m.revenue >= targetRev,
    isCurrent: key === curKey,
  }));

  // Rythme attendu sur le mois en cours = part du mois écoulée × quota
  const monthElapsed = now.getDate() / daysInMonth;

  // Réalisé sur la semaine en cours (lundi → dimanche, dates locales)
  const dow = (now.getDay() + 6) % 7; // 0 = lundi
  const weekStart = new Date(now); weekStart.setDate(now.getDate() - dow);
  const weekStartStr = ymd(weekStart);
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 7);
  const weekEndStr = ymd(weekEnd);
  let weekCount = 0, weekRev = 0;
  for (const s of sales) {
    if (s.date >= weekStartStr && s.date < weekEndStr) { weekCount++; weekRev += s.salePrice; }
  }
  const weekElapsed = (dow + 1) / 7;

  return {
    targetCount, targetRev, curKey, months,
    expCount: targetCount * monthElapsed, expRev: targetRev * monthElapsed,
    weekCountTarget, weekRevTarget, weekCount, weekRev,
    expWeekCount: weekCountTarget * weekElapsed, expWeekRev: weekRevTarget * weekElapsed,
    monthsCount: span, avgCount, avgRev, finishedOnly: finished.length >= 3, // T-078 : mois réellement comptés dans la moyenne
  };
}
export type Goal = NonNullable<ReturnType<typeof computeGoal>>;
