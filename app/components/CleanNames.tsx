'use client';
import { useRef, useState } from 'react';
import { ArrowDown, ExternalLink, Undo2, Check } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { parseDate, fmtPlain } from '../lib/sales';
import { applyClean, undoClean, onlyCategory, retype, rowChanged, splitTyped, type CleanRow } from '../lib/cleanup';
import { Badge, Button, Field, Thumb } from './ui';
import Sheet from './Sheet';

const name = (x: { model: string; article: string }) => [x.model, x.article].filter(Boolean).join(' — ');
/** « 3 noms corrigés et 2 catégories changées » : ce qui a vraiment bougé. */
const tally = (list: CleanRow[]) => { const c = list.filter(onlyCategory).length; return { names: list.length - c, cats: c }; };
const pl = (n: number) => (n > 1 ? 's' : '');
const buttonText = (list: CleanRow[]) => {
  const { names, cats } = tally(list);
  return [names && `Corriger ${names} nom${pl(names)}`, cats && `${names ? 'reclasser' : 'Reclasser'} ${cats} vente${pl(cats)}`].filter(Boolean).join(' et ');
};
const input = 'field-input w-full rounded-xl px-3 min-h-[44px] text-base sm:text-sm';

// T-078 : « Nettoyer les noms ». Avant/après, case par case ; rien n'est écrit avant « Corriger », et « Annuler » remet tout.
export default function CleanNames({ rows: initial, onChange, onClose }: { rows: CleanRow[]; onChange: () => Promise<unknown> | void; onClose: () => void }) {
  const [rows, setRows] = useState(initial);   // figées à l'ouverture : la liste ne bouge pas sous le doigt
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(initial.map((r) => [r.key, r.ready])));
  const [state, setState] = useState<Record<string, { ok: boolean; msg?: string }>>({});
  const [done, setDone] = useState<CleanRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const lock = useRef(false);

  const open = rows.filter((r) => !state[r.key]?.ok);
  const todo = open.filter((r) => on[r.key] && rowChanged(r) && r.after.article.trim());
  const patch = (key: string, x: { model?: string; article?: string }) => {
    setRows((l) => l.map((r) => (r.key === key ? retype(r, x) : r)));
    setOn((m) => ({ ...m, [key]: true }));
  };
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMsg('');
    try { await fn(); await onChange(); } catch { setMsg('Pas de réponse du serveur. Vérifie ta connexion puis réessaie.'); }
    finally { lock.current = false; setBusy(false); }
  }
  const apply = () => run(async () => {
    const okRows: CleanRow[] = []; let ko = 0;
    for (const r of todo.map(splitTyped)) {
      const res = await applyClean(supabase, r);
      if (res.ok) { okRows.push(r); setDone((d) => [...d, r]); } else ko++;
      setState((s) => ({ ...s, [r.key]: res.ok ? { ok: true, msg: res.warning } : { ok: false, msg: res.error } }));
    }
    const { names, cats } = tally(okRows);
    const said = [names && `${names} nom${pl(names)} corrigé${pl(names)}`, cats && `${cats} vente${pl(cats)} reclassée${pl(cats)}`, ko && `${ko} non enregistrée${pl(ko)}`].filter(Boolean);
    setMsg(`${said.join(', ')}.`);
  });
  const undo = () => run(async () => {
    const left: CleanRow[] = [];
    for (const r of done) {
      const res = await undoClean(supabase, r);
      if (res.ok) setState((s) => { const n = { ...s }; delete n[r.key]; return n; }); else left.push(r);
    }
    setDone(left);
    setMsg(left.length ? `${left.length} fiche${pl(left.length)} non remise${pl(left.length)} : réessaie.` : 'Tout est remis comme avant.');
  });

  const card = (r: CleanRow) => {
    const cut = !r.ready, reclass = onlyCategory(r);
    return (
      <li key={r.key} data-clean={r.key} className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${on[r.key] ? 'rgba(99,102,241,0.45)' : 'rgba(255,255,255,0.08)'}` }}>
        <div className="flex gap-3 items-start">
          {r.kind === 'achat' && <Thumb src={r.photoUrl} name="" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-white/60">{r.kind === 'achat' ? 'Acheté' : 'Vendu'} le {parseDate(r.date).toLocaleDateString('fr-FR')} · {fmtPlain(r.price)}{r.size && ` · taille ${r.size}`}</p>
            {reclass && r.ready
              ? <><p className="text-sm font-semibold text-white mt-1 break-words" data-same-name>{name(r.before)}</p>
                <p className="text-xs text-white/75 mt-1" data-reclass>Catégorie : {r.before.category || 'aucune'} → <b className="text-indigo-200">{r.after.category}</b></p></>
              : <p className="text-xs text-white/60 mt-1 break-words" data-before>{name(r.before)}</p>}
            {!cut && !reclass && <><ArrowDown className="w-3.5 h-3.5 text-indigo-300 my-1" aria-hidden="true" />
              <p className="text-sm font-semibold text-white break-words" data-after>{name(r.after)}</p></>}
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              {cut && <Badge color="#fcd34d">début du nom perdu</Badge>}
              {!(reclass && r.ready) && r.after.category && r.after.category !== r.before.category && <Badge color="#a5b4fc">{r.before.category || 'Sans catégorie'} → {r.after.category}</Badge>}
              {r.link && /^https?:\/\//i.test(r.link) && <a href={r.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 min-h-[44px] text-xs text-indigo-300"><ExternalLink className="w-3.5 h-3.5" />Voir sur Shein</a>}
            </div>
          </div>
          <label className="w-11 h-11 flex items-center justify-center shrink-0 cursor-pointer">
            <input type="checkbox" checked={!!on[r.key]} disabled={busy} onChange={(e) => setOn((m) => ({ ...m, [r.key]: e.target.checked }))} aria-label={`${reclass ? 'Reclasser' : 'Corriger'} ${name(r.after)}`} className="w-5 h-5 accent-indigo-500" />
          </label>
        </div>
        {(cut || (on[r.key] && !reclass)) && (
          <div className={`grid gap-2 mt-3 ${r.kind === 'achat' ? 'sm:grid-cols-[10rem_1fr]' : ''}`}>
            {r.kind === 'achat' && <Field label="Marque"><input className={input} value={r.after.model} disabled={busy} onChange={(e) => patch(r.key, { model: e.target.value })} /></Field>}
            <Field label={cut ? 'Nom complet' : 'Nom'}><input className={input} value={r.after.article} disabled={busy} onChange={(e) => patch(r.key, { article: e.target.value })} /></Field>
          </div>
        )}
        {state[r.key]?.msg && <p className="text-xs text-red-300 mt-2" role="alert">{state[r.key].msg}</p>}
      </li>
    );
  };
  const sure = open.filter((r) => r.ready && !onlyCategory(r)), moves = open.filter((r) => r.ready && onlyCategory(r)), cuts = open.filter((r) => !r.ready);

  return (
    <Sheet wide title="Nettoyer noms et catégories" onClose={onClose}
      subtitle="Rien ne change tant que tu n’as pas validé. Décoche ce que tu veux garder, ou corrige le texte."
      footer={<>
        {msg && <p className="text-sm text-white/80 mb-2" role="status">{msg}</p>}
        <div className="flex gap-2">
          {done.length > 0 && <Button onClick={undo} disabled={busy}><Undo2 className="w-4 h-4" />Annuler</Button>}
          {open.length > 0
            ? <Button variant="primary" onClick={apply} disabled={busy || !todo.length} className="flex-1">{busy ? 'Un instant…' : todo.length ? buttonText(todo) : 'Rien de coché'}</Button>
            : <Button variant="primary" onClick={onClose} className="flex-1">Terminé</Button>}
        </div>
      </>}>
      {open.length === 0 && <p className="text-sm text-white/70 text-center py-10 flex items-center justify-center gap-2"><Check className="w-4 h-4 text-emerald-300" />Noms et catégories sont propres.</p>}
      {sure.length > 0 && <><h3 className="text-sm font-bold text-white mb-2">Noms à corriger ({sure.length})</h3><ul className="space-y-2 mb-5">{sure.map(card)}</ul></>}
      {moves.length > 0 && <><h3 className="text-sm font-bold text-white">À reclasser ({moves.length})</h3>
        <p className="text-xs text-white/60 mb-2 mt-0.5">Le nom est bon et ne bouge pas : seule la catégorie change.</p>
        <ul className="space-y-2 mb-5">{moves.map(card)}</ul></>}
      {cuts.length > 0 && <><h3 className="text-sm font-bold text-white">À compléter ({cuts.length})</h3>
        <p className="text-xs text-white/60 mb-2 mt-0.5">L’ancien import a perdu le début de ces noms. Aide-toi de la photo ou de la page Shein.</p>
        <ul className="space-y-2">{cuts.map(card)}</ul></>}
    </Sheet>
  );
}
