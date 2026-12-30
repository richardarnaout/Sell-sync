'use client';
// Accueil « Pour toi » : une page de widgets (demande de Khaled du 23/12). Gain du mois, totaux, à faire, stock, mois, seuil.
// Aucun calcul ici : mêmes fonctions que le reste de l'appli. Les détails comptables s'ouvrent en touchant le gain.
import { useEffect, useMemo, useState } from 'react';
import { Tag, ChevronRight, TrendingUp, TrendingDown, Check, Loader2, MailWarning, Clock, Megaphone } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { ageDays, type Purchase } from '../lib/stock';
import { today, type Sale } from '../lib/sales';
import { itemPrice, relaunch, RELAUNCH_DAYS } from '../lib/insights';
import { cleanArticle } from '../lib/articleName';
import { splitStock, articleTitle } from '../lib/sellArticle';
import { totals, salesOfMonth, prevMonthKey, evolutionPct } from '../lib/dashboard';
import { bestMonth, gapWithLastMonth, lastMonths, monthName, MONTHS_SHORT, salesOfYear, yearOf } from '../lib/periods';
import { pctFr } from '../lib/fmtFr';
import { dropDecision } from '../lib/price';
import { parseListed, readListed, saveListed } from '../lib/listedPrice';
import type { SalesStats } from '../lib/useSalesStats';
import { Button, Card, Thumb } from './ui';
import Sheet from './Sheet';
import GoalCard from './GoalCard';
import MailsAVerifier from './MailsAVerifier';
import { ListingButton, CopyBtn } from './AiTools';

const eur = (n: number) => n.toFixed(2).replace('.', ',') + '\u00a0€';
/** Argent gagné : « + » devant une somme positive, vert ; rouge si c'est une perte (demande de Khaled, 23/12). */
const plus = (n: number) => (n > 0 ? '+' : '') + eur(n);
const GREEN = '#6ee7b7', RED = '#fca5a5';
const money = (n: number) => (n > 0 ? GREEN : n < 0 ? RED : undefined);
const pl = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

// ── Gestes déjà faits ── SellSync ne voit pas les annonces Vinted : c'est l'utilisateur qui dit « c'est fait ». Gardé sur l'appareil.
const KEY = 'sellsync.gestes';
type Done = Record<string, string>;   // « annonce:id » ou « prix:id » → jour
function useDone() {
  const [done, setDone] = useState<Done>({});
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) setDone(v); } catch { /* rien de gardé */ } }, []);
  const mark = (keys: string[]) => {
    const next = { ...done };
    keys.forEach((k) => { next[k] = today(); });
    setDone(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* gardé pour cette visite */ }
  };
  return { done, mark };
}

interface Item { p: Purchase; name: string; days: number }
type Panel = 'mois' | 'mails' | 'baisser' | 'annonces' | null;

const listTrigger = (run: () => void, loading: boolean) => (
  <Button onClick={run} disabled={loading} className="flex-1 sm:flex-none sm:!w-24 !px-2" style={{ background: 'rgba(6,182,212,0.14)', color: '#a5f3fc', border: '1px solid rgba(6,182,212,0.35)' }}>
    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Annonce'}
  </Button>
);

export default function MonthHome({ userId, sales, purchases, st, notify, onSell, onAddPurchase, onStock, onMonth, onRebuy }: {
  userId: string; sales: Sale[]; purchases: Purchase[]; st: SalesStats; notify: (t: string, bad?: boolean) => void; onSell: () => void; onAddPurchase: () => void; onStock: () => void; onMonth: (key: string) => void; onRebuy: () => void;
}) {
  const now = today(), key = now.slice(0, 7);
  const { done, mark } = useDone();
  const [panel, setPanel] = useState<Panel>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [mails, setMails] = useState(0);

  const { drops, adds, stock } = useMemo(() => {
    const { inStock } = splitStock(purchases, sales);
    const old = new Set(relaunch(inStock, now).items.map((x) => x.p.id));
    const items: Item[] = inStock.map((p) => ({ p, name: cleanArticle(p).article || articleTitle(cleanArticle(p)), days: ageDays(p.date, now) })).sort((a, b) => b.days - a.days);
    const dropped = (id: string) => !!done[`prix:${id}`] && ageDays(done[`prix:${id}`], now) <= RELAUNCH_DAYS;
    return { stock: { count: inStock.length, cost: inStock.reduce((a, p) => a + p.purchasePrice, 0) }, drops: items.filter((x) => old.has(x.p.id) && !dropped(x.p.id)), adds: items.filter((x) => !old.has(x.p.id) && !done[`annonce:${x.p.id}`]) };
  }, [purchases, sales, now, done]);
  const drop = drops.find((x) => x.p.id === dropId);

  // Mails Shein illisibles : comptés ici, lus et marqués « Vu » dans MailsAVerifier. Table absente : rien.
  useEffect(() => {
    let alive = true;
    supabase.from('mail_rejects').select('id, subject, source_account, received_date, reason, missing')
      .eq('user_id', userId).eq('status', 'a_verifier').order('last_seen_at', { ascending: false }).limit(50)
      .then(({ data, error }) => { if (alive) setMails(error ? 0 : ((data ?? []) as { reason: string | null }[]).filter((m) => /shein/i.test(m.reason || '')).length); });
    return () => { alive = false; };
  }, [userId, panel]);

  const { profit, missing: monthMissing } = totals(salesOfMonth(sales, key));
  const all = totals(sales), year = yearOf(now), ofYear = totals(salesOfYear(sales, year)), known = all.resale.count - all.missing;
  const first = sales.reduce((a, s) => (s.date < a ? s.date : a), now), best = bestMonth(sales), months = lastMonths(sales, now, 6);
  const top = Math.max(1, ...months.map((m) => Math.abs(m.profit)));
  const gap = gapWithLastMonth(sales, now);
  const todo = [
    { id: 'mails' as const, n: mails, text: pl(mails, 'mail à vérifier', 'mails à vérifier'), Icon: MailWarning, color: '#fcd34d' },
    { id: 'baisser' as const, n: drops.length, text: pl(drops.length, 'article à baisser', 'articles à baisser'), Icon: Clock, color: '#fcd34d' },
    { id: 'annonces' as const, n: adds.length, text: pl(adds.length, 'annonce à créer', 'annonces à créer'), Icon: Megaphone, color: '#a5f3fc' },
  ].filter((t) => t.n > 0);
  const published = (ids: string[]) => { mark(ids.map((id) => `annonce:${id}`)); if (ids.length === adds.length) setPanel(null); notify(ids.length > 1 ? `${ids.length} annonces notées en ligne.` : 'Annonce notée en ligne.'); };
  const sellBtn = (cls: string) => <Button variant="success" onClick={onSell} className={`${cls} w-full !min-h-[64px] !text-xl !rounded-2xl`} data-main><Tag className="w-6 h-6" />J’ai vendu</Button>;

  return (
    <div className="animate-fade-in grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3" data-home>
      <h2 className="sr-only">Pour toi</h2>
      <div className="px-1 pb-2 col-span-2 flex flex-col justify-between gap-3">
        <div>
          <button type="button" onClick={() => setPanel('mois')} data-gain className="w-full text-left rounded-xl">
            <span className="flex items-center gap-1 text-sm text-white/70">Gagné en {monthName(key).toLowerCase()}<ChevronRight className="w-4 h-4" /></span>
            <span className="block text-[2.5rem] leading-tight font-bold tracking-tight" style={{ color: profit >= 0 ? '#6ee7b7' : '#fca5a5' }}>{(profit > 0 ? '+' : '') + eur(profit)}</span>
          </button>
          {gap && <p className="text-sm text-white/75" data-gap>{Math.abs(gap.diff) < 0.005 ? `Autant qu’en ${gap.month} à la même date.` : `${eur(Math.abs(gap.diff))} de ${gap.diff > 0 ? 'plus' : 'moins'} qu’en ${gap.month} à la même date.`}</p>}
          {monthMissing > 0 && <p className="text-xs text-amber-200 mt-0.5" data-uncounted>{pl(monthMissing, 'vente de ce mois n’est pas comptée', 'ventes de ce mois ne sont pas comptées')} : prix d’achat manquant.</p>}
        </div>
        {sellBtn('hidden md:inline-flex')}
      </div>

      <Widget id="benefice" label="Bénéfice total" value={plus(all.profit)} color={money(all.profit)} big
        note={`${year} : ${plus(ofYear.profit)}`} extra={all.missing > 0 ? `${pl(all.missing, 'vente pas comptée', 'ventes pas comptées')} : prix d’achat manquant` : undefined} />
      <Widget id="ca" label="Chiffre d’affaires" value={plus(all.revenue)} color={money(all.revenue)} big note={`${year} : ${plus(ofYear.revenue)}`} />

      <section className="col-span-2" aria-labelledby="a-faire">
        <div className="px-3.5 py-2.5 h-full rounded-2xl" style={SOFT}>
          <h2 id="a-faire" className="text-xs text-white/60">À faire</h2>
          {todo.length === 0 && <p className="text-base font-semibold text-white py-3">Rien à faire.</p>}
          <ul className="divide-y divide-white/10">
            {todo.map(({ id, text, Icon, color }) => (
              <li key={id} className="flex items-center gap-3 min-w-0" data-todo={id}>
                <Icon className="w-4 h-4 shrink-0" style={{ color }} />
                <span className="min-w-0 flex-1 text-sm font-medium text-white/90">{text}</span>
                <Button onClick={() => setPanel(id)} aria-label={`Voir : ${text}`} className="shrink-0 !w-14 !px-0 !font-semibold" style={{ background: 'none', border: 0, color: '#a5b4fc' }}>Voir</Button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Widget id="stock" label="En stock" color="#a5f3fc" value={pl(stock.count, 'pièce', 'pièces')} note={`${eur(stock.cost)} dépensés`} onClick={onStock} />
      <Widget id="ventes" label="Ventes en tout" color="#c4b5fd" value={String(all.count)} note={all.count ? `Depuis ${monthName(first).toLowerCase()} ${yearOf(first)}` : 'Aucune vente'} extra="Quoi racheter" onClick={onRebuy} />

      <div className="px-3.5 py-3 col-span-2 rounded-2xl" style={SOFT} data-widget="mois">
        <p className="text-xs text-white/60">6 derniers mois</p>
        <div className="grid grid-cols-6 gap-1.5 mt-2">
          {months.map((m) => (
            <button key={m.key} type="button" onClick={() => onMonth(m.key)} aria-label={`${monthName(m.key)} ${yearOf(m.key)} : ${m.count ? eur(m.profit) : 'aucune vente'}`} className="min-w-0 rounded-lg text-center">
              <span className="h-14 flex flex-col justify-end items-center">
                <span className="text-xs whitespace-nowrap" style={{ color: (m.count && money(m.profit)) || 'rgba(255,255,255,0.7)' }}>{m.count ? `${m.profit > 0 ? '+' : ''}${Math.round(m.profit)} €` : '–'}</span>
                <span className="block w-full max-w-[40px] rounded-t-md mt-1" style={{ height: m.count ? Math.max(3, Math.round((Math.abs(m.profit) / top) * 30)) : 2, background: !m.count ? 'rgba(255,255,255,0.15)' : m.profit < 0 ? '#f87171' : m.key === key ? '#34d399' : 'rgba(110,231,183,0.38)' }} />
              </span>
              <span className={`block text-xs py-1 ${m.key === key ? 'text-white font-semibold' : 'text-white/65'}`}>{MONTHS_SHORT[+m.key.slice(5, 7) - 1]}</span>
            </button>
          ))}
        </div>
      </div>

      {known >= 3 && <Widget id="moyenne" label="Gain moyen par vente" color={money(all.profit)} value={plus(all.profit / known)} note={`Sur ${pl(known, 'vente', 'ventes')}`} />}
      {best && <Widget id="meilleur" label="Meilleur mois" color="#fcd34d" value={`${monthName(best.key)}`} note={`${plus(best.profit)}, ${yearOf(best.key)}`} onClick={() => onMonth(best.key)} />}

      <div className="px-3.5 py-3 col-span-2 lg:col-span-4 lg:grid lg:grid-cols-2 lg:gap-x-6 rounded-2xl" style={SOFT} data-widget="seuil">
        <p className="text-xs text-white/60 lg:col-span-2">Seuils de déclaration {st.yearCnt.year}</p>
        {[{ t: `${st.yearCnt.count} / 30 ventes`, p: st.yearCnt.salesPct }, { t: `${eur(st.yearCnt.revenue)} / 2 000 €`, p: st.yearCnt.revenuePct }].map((x) => (
          <div key={x.t} className="mt-1.5">
            <p className="text-xs text-white/80">{x.t}</p>
            <div className="h-1 rounded-full overflow-hidden mt-1" style={{ background: 'rgba(255,255,255,0.08)' }}><div className="h-full rounded-full" style={{ width: `${x.p}%`, background: x.p >= 100 ? '#f59e0b' : 'rgba(165,180,252,0.55)' }} /></div>
          </div>
        ))}
      </div>

      {/* Téléphone : le geste principal est sous le pouce, posé sur la barre d'onglets, zone sûre comprise. */}
      <div className="md:hidden fixed inset-x-0 z-20 pt-3 pb-2" data-main-bar
        style={{ bottom: 'calc(54px + max(0.5rem, env(safe-area-inset-bottom)))', paddingLeft: 'max(1rem, env(safe-area-inset-left))', paddingRight: 'max(1rem, env(safe-area-inset-right))', background: '#0b0c14' }}>
        {sellBtn('')}
      </div>

      {panel === 'mois' && <Sheet fit title={`${monthName(key)} en détail`} onClose={() => setPanel(null)}><MonthDetails sales={sales} st={st} now={now} /></Sheet>}
      {panel === 'mails' && (
        <Sheet title="Mails à vérifier" onClose={() => setPanel(null)}>
          <MailsAVerifier userId={userId} empty="Plus rien à vérifier." onAdd={onAddPurchase} />
        </Sheet>
      )}
      {panel === 'baisser' && !drop && (
        <Sheet title="Articles à baisser" subtitle={`En stock depuis plus de ${RELAUNCH_DAYS} jours`} onClose={() => setPanel(null)}>
          {drops.length === 0 && <p className="text-sm text-white/70 py-6 text-center">Plus rien à baisser.</p>}
          <ul className="divide-y divide-white/10">
            {drops.map((x) => <Row key={x.p.id} x={x} note={`${x.days} jours en stock`}><Button variant="warn" onClick={() => setDropId(x.p.id)} className="shrink-0 !w-24 !px-2">Baisser</Button></Row>)}
          </ul>
        </Sheet>
      )}
      {drop && <DropSheet x={drop} advice={itemPrice(sales, purchases, drop.p)} onClose={() => { setDropId(null); setPanel(null); }} onBack={() => setDropId(null)}
        onDone={() => { mark([`prix:${drop.p.id}`]); setDropId(null); if (drops.length === 1) setPanel(null); notify('Noté. Je t’en reparle dans un mois.'); }} />}
      {panel === 'annonces' && (
        <Sheet title="Annonces à créer" subtitle="SellSync ne voit pas Vinted : dis-lui quelles pièces sont déjà en ligne." onClose={() => setPanel(null)}
          footer={<Button onClick={() => { if (confirm(`Noter ${adds.length > 1 ? `les ${adds.length} pièces` : 'cette pièce'} comme déjà en ligne sur Vinted ?`)) published(adds.map((x) => x.p.id)); }} className="w-full"><Check className="w-4 h-4" />Tout est déjà en ligne</Button>}>
          <ul className="divide-y divide-white/10">
            {adds.map((x) => (
              <Row key={x.p.id} x={x} below note={x.p.size ? `Taille ${x.p.size}` : ''}>
                <Button onClick={() => published([x.p.id])} aria-label={`Déjà en ligne : ${x.name}`} className="flex-1 sm:flex-none !px-3 whitespace-nowrap"><Check className="w-4 h-4" />Déjà en ligne</Button>
                <ListingButton purchaseId={x.p.id} name={articleTitle(cleanArticle(x.p))} brand={cleanArticle(x.p).model} onDone={() => published([x.p.id])} trigger={listTrigger} />
              </Row>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

/** Une case de l'accueil, volontairement discrète : fond à peine marqué, sans cadre ni couleur. Touchable seulement si elle mène quelque part. */
const SOFT = { background: 'rgba(255,255,255,0.035)' };
function Widget({ id, label, value, note, extra, color, big, onClick }: { id: string; label: string; value: string; note: string; extra?: string; color?: string; big?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-1 text-xs text-white/60">{label}{onClick && <ChevronRight className="w-3.5 h-3.5 shrink-0" />}</span>
      <span className={`block font-semibold mt-0.5 whitespace-nowrap text-white/90 ${big ? 'text-lg lg:text-2xl lg:mt-1.5 font-bold' : 'text-base lg:text-xl'}`} style={{ color }} data-value>{value}</span>
      <span className="block text-xs text-white/55 mt-0.5">{note}</span>
      {extra && <span className="block text-xs text-white/55">{extra}</span>}
    </>
  );
  return <div className="min-w-0 rounded-2xl" style={SOFT} data-widget={id}>{onClick ? <button type="button" onClick={onClick} className="flex flex-col justify-start w-full h-full px-3.5 py-3 text-left rounded-2xl">{body}</button> : <div className="px-3.5 py-3">{body}</div>}</div>;
}

/** `below` : les boutons passent sous le nom sur téléphone (deux boutons avec leur texte ne tiennent pas à côté). */
function Row({ x, note, below, children }: { x: Item; note: string; below?: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-2 min-w-0 ${below ? 'flex-wrap sm:flex-nowrap py-3' : 'py-2'}`} data-row={x.p.id}>
      <Thumb src={x.p.photoUrl} name="" className="!w-11 !h-14" />
      <span className="min-w-0 flex-1 px-1">
        <span className="block text-sm font-semibold text-white line-clamp-2 break-words">{x.name}</span>
        {note && <span className="block text-xs text-white/65 mt-0.5 truncate">{note}</span>}
      </span>
      {below ? <span className="flex gap-2 basis-full sm:basis-auto">{children}</span> : children}
    </li>
  );
}

/** La décision chiffrée et le geste : le changement de prix se fait dans Vinted, on note ici qu'il est fait. */
function DropSheet({ x, advice, onClose, onBack, onDone }: { x: Item; advice: ReturnType<typeof itemPrice>; onClose: () => void; onBack: () => void; onDone: () => void }) {
  const [listed, setListed] = useState(() => readListed()[x.p.id]?.toFixed(2).replace('.', ',') ?? '');
  const d = dropDecision(advice, x.p.purchasePrice, x.days, parseListed(listed));
  const done = () => { saveListed(x.p.id, d.price ?? parseListed(listed)); onDone(); };
  return (
    <Sheet title="Baisser le prix" subtitle={x.name} onClose={onClose} onBack={onBack}
      footer={<Button variant="success" onClick={done} className="w-full !min-h-[52px]"><Check className="w-4 h-4" />C’est fait sur Vinted</Button>}>
      <div data-drop>
        <div className="flex items-start gap-4">
          <Thumb src={x.p.photoUrl} name="" size="lg" />
          <div className="min-w-0">
            <p className="text-xl font-bold leading-snug text-white" data-decision>{d.text}</p>
            {d.price !== null && <CopyBtn text={d.price.toFixed(2).replace('.', ',')} id="prix" />}
          </div>
        </div>
        {d.why && <p className="text-sm text-white/70 mt-3">{d.why}</p>}
        <p className="text-sm text-amber-200 mt-2">{x.days} jours en stock. {x.days > 90 ? 'Tu peux aussi le vendre en lot.' : 'En plus du prix, remonte l’annonce avec une nouvelle photo.'}</p>
        <label className="block text-xs text-white/70 mt-4">Prix actuel de ton annonce (facultatif, gardé sur cet appareil)
          <input value={listed} onChange={(e) => setListed(e.target.value)} onBlur={() => saveListed(x.p.id, parseListed(listed))} inputMode="decimal" enterKeyHint="done" autoComplete="off"
            placeholder="€" className="field-input w-full rounded-xl px-3 min-h-[44px] mt-1 text-base sm:text-sm" />
        </label>
      </div>
    </Sheet>
  );
}

/** Marge, chiffre d'affaires, objectif et seuil de l'année : les mêmes chiffres qu'avant, derrière un toucher. */
function MonthDetails({ sales, st, now }: { sales: Sale[]; st: SalesStats; now: string }) {
  const key = now.slice(0, 7), month = salesOfMonth(sales, key), cur = totals(month), y = st.yearCnt;
  // Mois dernier arrêté au même jour : un mois entamé n'est pas comparé à un mois entier.
  const prev = totals(salesOfMonth(sales, prevMonthKey(key)).filter((s) => +s.date.slice(8, 10) <= +now.slice(8, 10)));
  const evo = evolutionPct(cur.revenue, prev.revenue);
  return (
    <div className="flex flex-col gap-3" data-details>
      <Card className="p-4">
        <p className="text-sm text-white/70">Bénéfice net</p>
        <p className="text-3xl font-bold mt-0.5" style={{ color: cur.profit >= 0 ? '#6ee7b7' : '#fca5a5' }}>{(cur.profit > 0 ? '+' : '') + eur(cur.profit)}</p>
        {cur.knownRevenue > 0 && <p className="text-sm text-white/75 mt-2">Marge {pctFr(cur.margin)}, sur {eur(cur.knownRevenue)} de ventes au prix d’achat connu.</p>}
        {cur.missing > 0 && <p className="text-xs text-amber-300/90 mt-2">{cur.missing} vente{cur.missing > 1 ? 's' : ''} sans prix d’achat, pas comptée{cur.missing > 1 ? 's' : ''} dans le bénéfice ({eur(cur.resale.revenue - cur.knownRevenue)}).</p>}
      </Card>
      <Card className="p-4">
        <p className="text-sm text-white/70">Chiffre d’affaires, {pl(cur.count, 'vente', 'ventes')}</p>
        <p className="text-xl font-bold mt-0.5" style={{ color: money(cur.revenue) ?? '#fff' }}>{plus(cur.revenue)}</p>
        {evo !== null && (
          <p className={`text-xs mt-1 flex items-start gap-1 ${evo >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
            {evo >= 0 ? <TrendingUp className="w-3 h-3 mt-0.5 shrink-0" /> : <TrendingDown className="w-3 h-3 mt-0.5 shrink-0" />}{evo >= 0 ? '+' : ''}{pctFr(evo)} par rapport au mois dernier à la même date ({eur(prev.revenue)})
          </p>
        )}
        {cur.perso.count > 0 && <p className="text-xs text-white/60 mt-2">Revente {eur(cur.resale.revenue)}, perso {eur(cur.perso.revenue)} ({pl(cur.perso.count, 'vente', 'ventes')}, sans marge).</p>}
      </Card>
      <GoalCard monthSales={month} suggested={st.goal?.targetCount} />
      <Card className="p-4">
        <p className="text-sm text-white/70">Seuils de déclaration {y.year} (indicateur)</p>
        <p className="text-sm font-bold text-white mt-1">{y.count} / 30 ventes</p>
        <div className="h-1.5 rounded-full overflow-hidden mt-1.5" style={{ background: 'rgba(255,255,255,0.08)' }}>
          <div className="h-full rounded-full" style={{ width: `${y.salesPct}%`, background: y.salesPct >= 100 ? '#f59e0b' : '#6366f1' }} />
        </div>
        <p className="text-xs text-white/60 mt-1.5">{eur(y.revenue)} / 2 000 € de CA</p>
      </Card>
    </div>
  );
}
