'use client';
import { useEffect, useRef } from 'react';
import { X, ExternalLink } from 'lucide-react';
import { Sale, calcProfit, fmt, fmtPlain, parseDate } from '../lib/sales';
import { Purchase, sheinLink } from '../lib/stock';
import { saleTitle } from '../lib/sellArticle';
import { Thumb, Button } from './ui';

// T-039.3 — Fiche d'une vente (modale) : ouverte par un clic sur la vente dans l'onglet Ventes.
// Photo, couleur et prix d'achat viennent de l'achat lié (« achat-<id> ») ; une vente saisie à la main n'a que ses propres champs.
const longDate = (d: string) => parseDate(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const FOCUSABLE = 'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export default function SaleDetail({ sale, purchase, onClose }: { sale: Sale; purchase?: Purchase; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);   // l'effet ne dépend pas de onClose (nouvelle fonction à chaque rendu du parent)
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const items = Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE));   // le focus reste dans la fiche
      if (items.length === 0) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; opener?.focus?.(); };
  }, []);

  const title = saleTitle(sale, purchase);
  const profit = calcProfit(sale);
  const fees = sale.shippingCost + sale.boosterCost;
  const link = /^https?:\/\//i.test(sale.productUrl || '') ? { url: sale.productUrl!, kind: 'product' as const } : purchase ? sheinLink(purchase) : null;
  const size = sale.size || purchase?.size || '';
  const color = purchase?.color || '';

  const row = (label: string, value: React.ReactNode) => (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide text-white/55 font-semibold">{label}</dt>
      <dd className="text-sm text-white mt-0.5 break-words">{value}</dd>
    </div>
  );
  const fig = (label: string, value: string, color = '#fff') => (
    <div className="rounded-xl p-3 min-w-0" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
      <dt className="text-xs uppercase tracking-wide text-white/55 font-semibold">{label}</dt>
      <dd className="text-base font-bold mt-1 break-words" style={{ color }}>{value}</dd>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:px-4 animate-fade-in">
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(4px)' }} onClick={onClose} aria-hidden="true" />
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="sale-detail-title" data-sale-detail={sale.id}
        className="animate-slide-up sm:animate-scale-in relative rounded-t-3xl sm:rounded-2xl p-4 sm:p-6 w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto overflow-x-hidden"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))', background: '#0f1120', border: '1px solid rgba(255,255,255,0.1)' }}>

        <div className="flex items-start justify-between gap-3 mb-4">
          <h2 id="sale-detail-title" className="text-base font-bold text-white break-words min-w-0 pt-2.5">{title}</h2>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Fermer la fiche" title="Fermer (Échap)"
            className="w-11 h-11 -mr-2 shrink-0 flex items-center justify-center rounded-xl text-white/60 hover:text-white hover:bg-white/5 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-4 items-start mb-4">
          <Thumb src={purchase?.photoUrl} name={title} size="lg" />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 flex-1 min-w-0">
            {row('Modèle', purchase?.model || '—')}
            {row('Taille', size || '—')}
            {row('Couleur', color || '—')}
            {row('Vendu le', longDate(sale.date))}
            {row('Acheté le', purchase ? longDate(purchase.date) : '—')}
            {row('Catégorie', sale.category || '—')}
          </dl>
        </div>

        <dl className="grid grid-cols-2 gap-2.5 mb-4">
          {fig('Prix d’achat', sale.isPersonal ? 'Perso' : fmtPlain(sale.purchasePrice))}
          {fig('Prix de vente', fmtPlain(sale.salePrice))}
          {fig('Frais', fees > 0 ? `−${fmtPlain(fees)}` : fmtPlain(0))}
          {fig('Marge', sale.isPersonal ? 'CA seul' : fmt(profit), sale.isPersonal ? '#cbd5e1' : profit >= 0 ? '#6ee7b7' : '#fca5a5')}
        </dl>

        {fees > 0 && (
          <p className="text-xs text-white/55 mb-4">
            {sale.shippingCost > 0 && <>Port {fmtPlain(sale.shippingCost)}</>}{sale.shippingCost > 0 && sale.boosterCost > 0 && ' · '}{sale.boosterCost > 0 && <>Booster {fmtPlain(sale.boosterCost)}</>}
          </p>
        )}

        <div className="flex flex-wrap gap-2 items-center">
          {link && (
            <a href={link.url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-sm font-bold text-indigo-200"
              style={{ background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.3)' }}>
              <ExternalLink className="w-4 h-4" />{link.kind === 'order' ? 'Voir la commande Shein' : 'Voir sur Shein'}
            </a>
          )}
          <Button onClick={onClose} className="ml-auto">Fermer</Button>
        </div>
      </div>
    </div>
  );
}
