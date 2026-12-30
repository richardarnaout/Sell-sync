// T-078 : formats français de tout ce qui s'affiche (pourcentages, mois, dates). Fonctions pures.
import { parseDate } from './sales';

/** 50.632 → « 50,6 % » (espace insécable). */
export const pctFr = (n: number, digits = 1) => `${n.toFixed(digits).replace('.', ',').replace(/^-(?=0(,0+)?$)/, '')}\u00a0%`;
/** « 2026-12 » → « Décembre 2026 » ; `short` → « déc. 2026 ». */
export function monthFr(key: string, short = false) {
  const l = parseDate(key + '-01').toLocaleDateString('fr-FR', { month: short ? 'short' : 'long', year: 'numeric' });
  return short ? l : l.charAt(0).toUpperCase() + l.slice(1);
}
/** « 2026-12-22 » → « 22 décembre 2026 » ; toute autre valeur est rendue telle quelle. */
export const dateFr = (d: string) => /^\d{4}-\d{2}-\d{2}/.test(d)
  ? parseDate(d.slice(0, 10)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : d;
