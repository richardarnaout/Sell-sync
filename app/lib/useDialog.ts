import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([type=hidden]):not([type=file]), select, textarea, [tabindex]:not([tabindex="-1"])';
const stack: symbol[] = [];   // plusieurs fenêtres empilées : seule celle du dessus répond au clavier

/** Comportement commun des fenêtres : Échap ferme, le focus reste dedans puis revient, la page derrière ne défile pas. */
export function useDialog(onClose: () => void) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef(typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null));
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = Symbol('dialog'), from = opener.current;
    stack.push(me);
    const items = () => Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((e) => e.offsetParent !== null);
    if (box.current && !box.current.contains(document.activeElement)) items()[0]?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab') return;
      const l = items(); if (!l.length) return;
      const a = document.activeElement, inside = box.current?.contains(a);
      if (e.shiftKey && (a === l[0] || !inside)) { e.preventDefault(); l[l.length - 1].focus(); }
      else if (!e.shiftKey && (a === l[l.length - 1] || !inside)) { e.preventDefault(); l[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(me), 1);
      document.body.style.overflow = overflow;
      // Une autre fenêtre a déjà pris la main (choix de l'article → prix) : ne pas lui voler son champ, le clavier se fermerait.
      if (!document.activeElement?.closest('[role=dialog]')) from?.focus?.({ preventScroll: true });
    };
  }, []);
  return box;
}
