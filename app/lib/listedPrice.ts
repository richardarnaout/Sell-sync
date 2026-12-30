// Prix de l'annonce Vinted, saisi par l'utilisateur et gardé sur l'appareil (T-080) : la base n'a pas encore de colonne.
const KEY = 'sellsync.prixAnnonce';

export function readListed(): Record<string, number> {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  catch { return {}; }
}

export const parseListed = (s: string): number | null => { const n = Number(s.trim().replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };

/** Champ vidé ou illisible : le prix gardé est oublié. */
export function saveListed(id: string, price: number | null) {
  const next = readListed();
  if (price === null) delete next[id]; else next[id] = price;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* stockage bloqué */ }
}
