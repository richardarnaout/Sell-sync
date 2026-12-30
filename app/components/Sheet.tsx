'use client';
import React, { useId } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowLeft } from 'lucide-react';
import { useDialog } from '../lib/useDialog';
import { useKeyboardFit } from '../lib/useKeyboardFit';

// Fenêtre unique des écrans T-078 : feuille qui monte du bas au téléphone, centrée au-dessus de 640 px.
export default function Sheet({ title, subtitle, onClose, onBack, footer, wide, fit, children }: {
  fit?: boolean;   // reste au-dessus du clavier du téléphone
  title: string; subtitle?: React.ReactNode; onClose: () => void; onBack?: () => void; footer?: React.ReactNode; wide?: boolean; children: React.ReactNode;
}) {
  const box = useDialog(onClose);
  const id = useId();
  const kb = useKeyboardFit(!!fit);
  const btn = 'w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-white/60 hover:text-white hover:bg-white/5 transition';
  // Portail : ouverte depuis une carte (backdrop-filter), une fenêtre « fixed » resterait enfermée dans la carte.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:px-4 animate-fade-in" style={kb ? { top: kb.top, height: kb.height, bottom: 'auto' } : undefined}>
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(4px)' }} onClick={onClose} aria-hidden="true" />
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={id}
        className={`animate-slide-up sm:animate-scale-in relative flex flex-col rounded-t-3xl sm:rounded-2xl w-full max-h-[92dvh] overflow-hidden ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
        style={{ background: '#0f1120', border: '1px solid rgba(255,255,255,0.1)', ...(kb ? { maxHeight: kb.height } : {}) }}>
        <div className="flex items-start gap-2 px-4 sm:px-6 pt-4 pb-3 shrink-0">
          {onBack && <button type="button" onClick={onBack} aria-label="Retour" title="Retour" className={`${btn} -ml-2`}><ArrowLeft className="w-5 h-5" /></button>}
          <div className="min-w-0 flex-1 pt-2.5">
            <h2 id={id} className="text-base font-bold text-white break-words">{title}</h2>
            {subtitle && <p className="text-xs text-white/60 mt-1">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" title="Fermer (Échap)" className={`${btn} -mr-2`}><X className="w-5 h-5" /></button>
        </div>
        <div className="px-4 sm:px-6 pb-5 overflow-y-auto overflow-x-hidden min-h-0 flex-1">{children}</div>
        {footer && (
          <div className="px-4 sm:px-6 pt-3 shrink-0" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))', borderTop: '1px solid rgba(255,255,255,0.08)' }}>{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
