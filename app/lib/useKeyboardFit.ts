import { useEffect, useState } from 'react';

/**
 * T-078 tour 4 — Zone réellement visible quand le clavier du téléphone est ouvert.
 * Sur iPhone le clavier passe par-dessus la page sans la réduire : un bouton collé en bas disparaît derrière.
 * Rend null clavier fermé (ou si le navigateur ne donne pas l'information) : rien ne change alors.
 */
export function useKeyboardFit(on: boolean): { top: number; height: number } | null {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!on || !v) return;
    const read = () => setBox(v.scale < 1.05 && window.innerHeight - v.height > 120 ? { top: v.offsetTop, height: v.height } : null);
    read();
    v.addEventListener('resize', read); v.addEventListener('scroll', read);
    return () => { v.removeEventListener('resize', read); v.removeEventListener('scroll', read); };
  }, [on]);
  return box;
}
