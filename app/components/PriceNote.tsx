import { type PriceAdvice, PRICE_RULE, weakText } from '../lib/price';

const eur = (n: number) => n.toFixed(2).replace('.', ',') + '\u00a0€';

/** T-078 : ce qui accompagne un prix conseillé (ou l'explique quand il n'y en a pas), identique partout : bénéfice ou alerte, prix minimum, règle. */
export default function PriceNote({ a }: { a: PriceAdvice }) {
  if (a.min === null) return <p className="text-xs text-white/60">Prix d’achat inconnu : ni bénéfice ni prix minimum calculés.</p>;
  const weak = weakText(a);
  return (
    <div className="text-xs space-y-1" data-price-note={a.weak ? 'faible' : 'ok'}>
      {weak ? (
        <p role="alert" className="rounded-lg px-3 py-2 text-[13px] text-amber-100" style={{ background: 'rgba(245,158,11,0.14)', border: '1px solid rgba(245,158,11,0.45)' }}>{weak}</p>
      ) : (
        <p className="text-white/80">
          {a.profit !== null && <>Bénéfice estimé <b className="text-emerald-300">{eur(a.profit)}</b> si tu vends à {eur(a.median)}. </>}Prix minimum <b className="text-white">{eur(a.min)}</b>.
        </p>
      )}
      <p className="text-white/60">{PRICE_RULE}</p>
    </div>
  );
}
