'use client';
import { useMemo, useRef, useState } from 'react';
import { Search, Check, Pencil, Undo2, Plus, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import type { Purchase } from '../lib/stock';
import { type Sale, saleToDb, fmt, fmtPlain, parseDate } from '../lib/sales';
import { splitStock, articleTitle, articleSaleId, articleMargin, parsePrice, validDate, localToday, sellArticle, updateArticleSale, cancelArticleSale } from '../lib/sellArticle';
import { cleanArticle } from '../lib/articleName';
import { itemPrice } from '../lib/insights';
import { Button, Thumb } from './ui';
import Sheet from './Sheet';
import PriceNote from './PriceNote';
import { PRICE_RULE, weakText } from '../lib/price';
import { useKeyboardFit } from '../lib/useKeyboardFit';

const dayBefore = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return localToday(d); };
const flat = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// T-078 : noter une vente en trois gestes, l'article, le prix, enregistrer. Tout reste modifiable après.
export default function QuickSale({ userId, sales, purchases, onChange, onManual, onEdit, onClose }: {
  userId: string; sales: Sale[]; purchases: Purchase[]; onChange: () => Promise<unknown> | void;
  onManual: () => void; onEdit: (s: Sale) => void; onClose: () => void;
}) {
  const [step, setStep] = useState<'pick' | 'price' | 'done'>('pick');
  const [p, setP] = useState<Purchase | null>(null);
  const [q, setQ] = useState('');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(localToday());
  const [otherDay, setOtherDay] = useState(false);
  const [saved, setSaved] = useState(false);   // la vente existe déjà : on la modifie
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const stock = useMemo(() => splitStock(purchases, sales).inStock.sort((a, b) => b.date.localeCompare(a.date)), [purchases, sales]);
  const words = flat(q).split(/\s+/).filter(Boolean);
  const list = stock.filter((x) => { const t = flat([articleTitle(cleanArticle(x)), x.size, x.color].join(' ')); return words.every((w) => t.includes(w)); });
  const hint = useMemo(() => (p ? itemPrice(sales, purchases, p) : null), [p, sales, purchases]);
  const value = parsePrice(price);
  const kb = useKeyboardFit(step === 'price');   // clavier ouvert : on resserre pour garder le prix minimum visible
  const title = p ? articleTitle(cleanArticle(p)) : '';
  const today = localToday(), yesterday = dayBefore(1);

  async function guard(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setErr('');
    try { await fn(); } catch { setErr('Pas de réponse du serveur. Vérifie ta connexion puis réessaie.'); }
    finally { lock.current = false; setBusy(false); }
  }
  const save = () => guard(async () => {
    if (!p) return;
    if (value === null) { setErr('Indique le prix de vente, par exemple 24,90.'); return; }
    if (!validDate(date) || date > localToday()) { setErr('La date de vente ne peut pas être dans le futur.'); return; }
    const r = saved ? await updateArticleSale(supabase, p.id, value, date) : await sellArticle(supabase, userId, p, value, date, saleToDb);
    if (!r.ok) { setErr(r.error); return; }
    // La vente existait déjà (autre appareil, réseau coupé après l'écriture) : son prix n'a pas été changé, on le dit.
    setNote(r.already ? 'Cette vente était déjà notée : son ancien prix est conservé. Touche Modifier pour le changer.' : r.warning ?? '');
    setSaved(true); setStep('done');
    await onChange();
  });
  const cancel = () => guard(async () => {
    if (!p) return;
    const r = await cancelArticleSale(supabase, p.id);
    if (!r.ok) { setErr(r.error); return; }
    await onChange(); restart();
  });
  function restart() { setP(null); setPrice(''); setDate(localToday()); setOtherDay(false); setSaved(false); setErr(''); setNote(''); setQ(''); setStep('pick'); }
  const pick = (x: Purchase) => { setP(x); setPrice(''); setErr(''); setStep('price'); };
  const error = err && <p className="text-sm text-red-300 mt-3" role="alert">{err}</p>;

  if (step === 'pick') return (
    <Sheet fit key="pick" title="Quel article est vendu ?" onClose={onClose}
      footer={<Button onClick={onManual} className="w-full"><Plus className="w-4 h-4" />Vente hors stock</Button>}>
      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/55 pointer-events-none" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Marque, couleur, taille" aria-label="Chercher dans le stock" type="search"
          className="field-input w-full rounded-xl !pl-9 pr-3 min-h-[44px] text-base sm:text-sm" />
      </div>
      {list.length === 0 && <p className="text-sm text-white/60 text-center py-8">{stock.length ? 'Aucun article du stock ne correspond.' : 'Ton stock est vide.'}</p>}
      <ul className="space-y-2">
        {list.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => pick(x)} data-pick={x.id}
              className="w-full text-left flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 active:bg-white/10 transition"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <Thumb src={x.photoUrl} name="" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-white line-clamp-2 break-words">{articleTitle(cleanArticle(x))}</span>
                <span className="block text-xs text-white/60 mt-0.5">{[x.size && `taille ${x.size}`, x.color].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="text-xs text-white/60 shrink-0 text-right">acheté<br />{fmtPlain(x.purchasePrice)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );

  if (step === 'done' && p) {
    const sale = sales.find((s) => s.id === articleSaleId(p.id));
    const shown = sale?.salePrice ?? value ?? 0, cost = sale?.purchasePrice ?? p.purchasePrice;
    return (
      <Sheet key="done" title="Vente enregistrée" onClose={onClose}
        footer={<div className="flex gap-2"><Button onClick={onClose} className="flex-1">Terminé</Button><Button variant="primary" onClick={restart} disabled={busy} className="flex-1"><Plus className="w-4 h-4" />Une autre vente</Button></div>}>
        <div className="flex items-center gap-4 mb-4">
          <Thumb src={p.photoUrl} name="" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white line-clamp-2 break-words">{title}</p>
            <p className="text-2xl font-bold text-white mt-1">{fmtPlain(shown)}</p>
            {cost > 0
              ? <p className="text-sm font-semibold" style={{ color: shown >= cost ? '#6ee7b7' : '#fca5a5' }}>marge {fmt(articleMargin(shown, cost))}</p>
              : <p className="text-sm text-amber-200">prix d’achat manquant, marge inconnue</p>}
            <p className="text-xs text-white/60 mt-0.5">{parseDate(sale?.date ?? date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          </div>
          <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: 'rgba(16,185,129,0.15)' }}><Check className="w-5 h-5 text-emerald-300" /></span>
        </div>
        {note && <p className="text-xs text-amber-200 mb-3" role="status">{note}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => { setPrice(String(shown).replace('.', ',')); setDate(sale?.date ?? date); setNote(''); setStep('price'); }} disabled={busy}><Pencil className="w-4 h-4" />Modifier</Button>
          <Button variant="warn" onClick={cancel} disabled={busy}><Undo2 className="w-4 h-4" />Annuler la vente</Button>
          {sale && <Button onClick={() => onEdit(sale)} disabled={busy} className="col-span-2">Ajouter des frais ou une taille</Button>}
        </div>
        {error}
      </Sheet>
    );
  }

  const under = value !== null && hint?.min != null && value < hint.min;

  return p && (
    <Sheet fit key="price" title={saved ? 'Modifier la vente' : 'Vendu combien ?'} onClose={onClose} onBack={() => { setErr(''); if (saved) setStep('done'); else restart(); }}
      footer={<Button variant="success" onClick={save} disabled={busy} className="w-full !min-h-[52px] !text-base">{busy ? 'Enregistrement…' : 'Enregistrer'}</Button>}>
      <div className={`flex items-center gap-3 ${kb ? 'mb-2' : 'mb-4'}`}>
        <Thumb src={p.photoUrl} name="" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white line-clamp-2 break-words">{title}</p>
          <p className="text-xs text-white/60 mt-0.5">{[p.size && `taille ${p.size}`, p.color, `acheté ${fmtPlain(p.purchasePrice)}`].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="relative">
        <input autoFocus value={price} onChange={(e) => { setPrice(e.target.value); setErr(''); }} inputMode="decimal" enterKeyHint="done" autoComplete="off"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} placeholder="0,00" aria-label="Prix de vente Vinted"
          className={`field-input w-full rounded-2xl ${kb ? 'py-1 text-3xl' : 'py-3 text-4xl'} !pr-14 text-center font-bold tracking-tight`} />
        <span className="absolute right-5 top-1/2 -translate-y-1/2 text-2xl text-white/55 pointer-events-none">€</span>
      </div>
      <p className="text-sm font-semibold text-center mt-2 min-h-[1.25rem]" aria-live="polite"
        style={{ color: value !== null && value < p.purchasePrice ? '#fca5a5' : value !== null && hint?.min != null && value < hint.min ? '#fcd34d' : '#6ee7b7' }}>
        {value !== null && p.purchasePrice > 0 ? `marge ${fmt(articleMargin(value, p.purchasePrice))}` : ''}
      </p>
      {/* Sous la marge, pour rester visible clavier ouvert. L'alerte ne sort que si le prix saisi est sous le minimum ; elle ne bloque jamais. */}
      {hint && hint.min !== null && (under
        ? <p role="alert" data-price-note="faible" className="text-xs font-semibold text-center text-amber-200">Sous le prix minimum de {fmtPlain(hint.min)}.</p>
        : <p data-price-note="ok" className="text-xs text-center text-white/70">Prix minimum <b className="text-white">{fmtPlain(hint.min)}</b>.</p>)}
      <div className={`flex gap-2 ${kb ? 'mt-2' : 'mt-4'}`} role="group" aria-label="Date de vente">
        {([['Aujourd’hui', today], ['Hier', yesterday]] as const).map(([l, d]) => (
          <Button key={l} variant={!otherDay && date === d ? 'primary' : 'ghost'} aria-pressed={!otherDay && date === d} onClick={() => { setDate(d); setOtherDay(false); }} className="flex-1 !px-2">{l}</Button>
        ))}
        <Button variant={otherDay || (date !== today && date !== yesterday) ? 'primary' : 'ghost'} aria-pressed={otherDay} onClick={() => setOtherDay(true)} className="flex-1 !px-2">Autre jour</Button>
      </div>
      {(otherDay || (date !== today && date !== yesterday)) && (
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} aria-label="Date de vente"
          className="field-input w-full rounded-xl px-4 min-h-[44px] mt-2 text-base sm:text-sm" />
      )}
      {error}
      {hint && hint.advised !== null && (
        <button type="button" onClick={() => setPrice(hint.median.toFixed(2).replace('.', ','))} data-hint
          className="w-full mt-4 p-3 rounded-xl text-left flex items-start gap-2.5" style={{ background: 'rgba(99,102,241,0.10)', border: '1px solid rgba(99,102,241,0.28)' }}>
          <Sparkles className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />
          <span className="min-w-0 text-sm text-white">Prix conseillé <b>{fmtPlain(hint.median)}</b>
            <span className="block text-xs text-white/60 mt-0.5">D’après tes {hint.n} ventes ({hint.basis}) · la moitié entre {fmtPlain(hint.low)} et {fmtPlain(hint.high)}</span></span>
        </button>
      )}
      {/* Le détail reste plus bas : pourquoi c'est trop bas, et la règle. */}
      {hint && <div className="mt-3 text-xs space-y-1" data-price-detail>
        {hint.min === null ? <PriceNote a={hint} /> : <>
          {under && hint.weak && <p className="text-amber-200">{weakText(hint)}</p>}
          {!hint.weak && hint.profit !== null && <p className="text-white/85">Bénéfice estimé <b>{fmtPlain(hint.profit)}</b> si tu vends à {fmtPlain(hint.median)}.</p>}
          <p className="text-white/60">{PRICE_RULE}</p>
        </>}
      </div>}
    </Sheet>
  );
}
