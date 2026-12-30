'use client';
// T-080.1 : « Quoi racheter », sur toutes les ventes. Trois articles ici, le détail et « À éviter » dans « Voir tout ».
import { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { type Sale, fmtPlain, parseDate } from '../lib/sales';
import type { Purchase } from '../lib/stock';
import { ADVICE_MIN, rebuyAdvice, type RebuyRow } from '../lib/periods';
import { MIN_PROFIT } from '../lib/price';
import { RELAUNCH_DAYS } from '../lib/insights';
import { Button, Card } from './ui';
import Sheet from './Sheet';

const euro = (n: number) => (Number.isInteger(n) ? `${n}\u00a0€` : fmtPlain(n));
const s = (n: number) => (n > 1 ? 's' : '');
const day = (d: string, now: string) => parseDate(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(d.slice(0, 4) !== now.slice(0, 4) ? { year: 'numeric' as const } : {}) });
const pace = (n: number) => (n === 0 ? 'plusieurs le même jour' : Math.round(n) <= 1 ? 'environ une vente par jour' : `1 vente tous les ${Math.round(n)} jours environ`);
const rank = { racheter: 0, revendu: 1, attendre: 2, eviter: 3 };
const name = (r: RebuyRow) => (r.level === 'article' ? r.label : `${r.category} ${r.size}`);

function why(r: RebuyRow): string {
  if (r.stale >= ADVICE_MIN && r.stale >= r.sold) return r.sold
    ? `${r.stale} en stock depuis plus de ${RELAUNCH_DAYS} jours, pour ${r.sold} vente${s(r.sold)}.`
    : `Tu en as ${r.stale} depuis plus de ${RELAUNCH_DAYS} jours, aucune vente.`;
  if (r.profit !== null && r.profit < MIN_PROFIT) return `${r.sold} ventes, mais seulement ${euro(r.profit)} de bénéfice d’habitude.`;
  return `${r.sold} ventes, mais lentes.`;
}

function Row({ r, now, full }: { r: RebuyRow; now: string; full?: boolean }) {
  const ok = r.verdict === 'racheter', bad = r.verdict === 'eviter';
  const pill = ok ? 'Rachète' : bad ? 'Évite' : r.sold < ADVICE_MIN ? `${r.sold} sur ${ADVICE_MIN}` : 'À compléter';
  const tone = ok ? 'bg-emerald-400/15 text-emerald-300' : bad ? 'bg-rose-400/15 text-rose-300' : 'bg-white/10 text-white/70';
  const sold = r.sizes.filter((x) => x.sold);
  return (
    <li className="py-3" data-rebuy-row={r.verdict}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-white line-clamp-2 break-words min-w-0">{name(r)}</p>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${tone}`}>{pill}</span>
      </div>
      {bad ? <p className="text-xs text-white/70 mt-1">{why(r)}</p> : (
        <>
          <p className="text-xs text-white/65 mt-0.5">
            {r.verdict === 'revendu' ? 'déjà revendu 2 fois' : `${r.sold} vente${s(r.sold)}`}
            {r.price && <>, vendu environ {euro(r.price.median)}</>}
            {r.level === 'article' && <> · {r.inStock ? `${r.inStock} en stock` : 'plus rien en stock'}</>}
          </p>
          {ok && r.maxBuy !== null && r.leftAtMax !== null && <p className="text-sm font-bold text-emerald-300 mt-1.5" data-max>À {euro(r.maxBuy)} maximum, il te reste {euro(r.leftAtMax)}</p>}
          {ok && r.paid !== null && r.profit !== null && <p className="text-xs text-white/65 mt-0.5">Jusqu’ici : acheté environ {euro(r.paid)}, {euro(r.profit)} de bénéfice</p>}
          {r.verdict === 'attendre' && r.sold >= ADVICE_MIN && <p className="text-xs text-amber-200 mt-0.5">Pas de conseil : {r.reason}.</p>}
        </>
      )}
      {full && !bad && r.last && (
        <div className="text-xs text-white/55 mt-1 space-y-0.5">
          <p>Dernière le {day(r.last, now)}{r.interval === null ? '' : ` · ${pace(r.interval)}`}{r.trend === 'hausse' ? ' · prix en hausse' : r.trend === 'baisse' ? ' · prix en baisse' : ''}</p>
          {sold.length > 0 && sold.some((x) => x.size) && <p>Tailles vendues : {sold.map((x) => `${x.size || '?'} (${x.sold})`).join(' · ')}</p>}
          {r.daysN > 0 && <p>{r.days !== null ? `Acheté puis vendu en ${Math.round(r.days)} jour${s(Math.round(r.days))} (sur ${r.daysN} ventes)` : `Pas encore assez de ventes pour le délai (${r.daysN} sur ${ADVICE_MIN})`}</p>}
        </div>
      )}
      {!bad && (ok || r.url) && (
        <div className="flex items-center justify-between gap-3 mt-0.5">
          <p className="text-xs text-white/65 min-w-0" data-total>{ok ? `${euro(r.total)} gagnés en tout${r.profitN < r.sold ? ` (sur ${r.profitN} ventes au prix d’achat connu)` : ''}` : ''}</p>
          {r.url && (
            <a href={r.url} target="_blank" rel="noopener noreferrer" data-rebuy-link
              className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl text-sm font-bold text-indigo-200 border border-indigo-400/40">
              {/shein\./i.test(r.url) ? 'Voir sur Shein' : 'Voir la fiche'}<ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}
    </li>
  );
}

const List = ({ rows, now, full }: { rows: RebuyRow[]; now: string; full?: boolean }) => <ul className="divide-y divide-white/10">{rows.map((r) => <Row key={r.level + name(r) + r.sold + r.score} r={r} now={now} full={full} />)}</ul>;
const Head = ({ children }: { children: string }) => <h3 className="text-xs font-bold uppercase tracking-wider text-white/55 mt-5">{children}</h3>;

export default function RebuyCard({ sales, purchases, now, year }: { sales: Sale[]; purchases: Purchase[]; now: string; year: number }) {
  const [all, setAll] = useState(false);
  const { articles, categories } = useMemo(() => rebuyAdvice(sales, purchases, now), [sales, purchases, now]);
  const good = articles.filter((r) => r.verdict !== 'eviter').sort((a, b) => rank[a.verdict] - rank[b.verdict] || b.score - a.score);
  const advised = good.some((r) => r.verdict === 'racheter');
  // Une catégorie qui ne contient que les ventes d’un article déjà conseillé répéterait la même ligne.
  const cats = categories.filter((c) => c.verdict === 'racheter' && !good.some((r) => r.verdict === 'racheter' && r.category === c.category && r.size.toUpperCase() === c.size.toUpperCase() && r.sold === c.sold));
  const bad = [...articles.filter((r) => r.verdict === 'eviter'),
    ...categories.filter((c) => c.verdict === 'eviter' && !articles.some((a) => a.verdict === 'eviter' && a.category === c.category && a.size === c.size))];
  const best = good.reduce((m, r) => Math.max(m, r.sold), 0);
  const scope = `Sur toutes tes ventes, pas seulement ${year}.`;
  return (
    <Card className="p-4 mt-4 max-w-3xl" data-rebuy="">
      <h2 className="text-base font-bold text-white">Quoi racheter</h2>
      <p className="text-xs text-white/65">{scope}</p>
      {!advised && (
        <div className="mt-3" data-rebuy-empty>
          <p className="text-sm font-semibold text-white">Il faut {ADVICE_MIN} ventes du même article pour un conseil.</p>
          <p className="text-xs text-white/65 mt-0.5">
            {best >= ADVICE_MIN ? 'Des articles en ont assez, il manque leur prix d’achat.'
              : best === 2 ? `Tu en es à 2 sur ${ADVICE_MIN} : encore 1 vente.`
              : sales.length ? 'Pour l’instant, aucun article n’a été vendu 2 fois.' : 'Aucune vente notée pour l’instant.'}
          </p>
        </div>
      )}
      {good.length > 0 && <div className="mt-1"><List now={now} rows={good.slice(0, 3)} /></div>}
      {(good.length > 0 || cats.length > 0 || bad.length > 0) && (
        <Button onClick={() => setAll(true)} className="w-full mt-2" data-rebuy-all>Voir tout{bad.length > 0 ? ` · ${bad.length} à éviter` : ''}</Button>
      )}
      {all && (
        <Sheet title="Quoi racheter" subtitle={scope} onClose={() => setAll(false)}>
          {good.length > 0 && <List now={now} rows={good} full />}
          {cats.length > 0 && <><Head>Par catégorie et taille</Head><List now={now} rows={cats} /></>}
          {bad.length > 0 && <><Head>À éviter</Head><List now={now} rows={bad} /></>}
          <p className="text-xs leading-relaxed text-white/55 mt-4">Classé par bénéfice gagné en tout, moins s’il t’en reste d’invendus. Un long trou entre deux ventes peut juste vouloir dire que tu n’en avais plus.</p>
        </Sheet>
      )}
    </Card>
  );
}
