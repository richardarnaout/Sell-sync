'use client';
import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import type { Sale } from '../lib/sales';
import { fmtPlain } from '../lib/sales';
import { goalProgress, parseGoal, type MonthGoal } from '../lib/insights';
import { parsePrice } from '../lib/sellArticle';
import { Button, Card } from './ui';

const KEY = 'sellsync.objectif';

// T-078 : objectif du mois choisi par Khaled. Gardé sur l'appareil : aucune table à créer.
export default function GoalCard({ monthSales, suggested }: { monthSales: Sale[]; suggested?: number }) {
  const [goal, setGoal] = useState<MonthGoal | null>(null);
  const [edit, setEdit] = useState(false);
  const [kind, setKind] = useState<MonthGoal['kind']>('benefice');
  const [value, setValue] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { try { setGoal(parseGoal(localStorage.getItem(KEY))); } catch { /* stockage bloqué */ } }, []);

  const store = (g: MonthGoal | null) => {
    setGoal(g); setEdit(false); setErr('');
    try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY); } catch { /* gardé pour cette visite */ }
  };
  const save = () => {
    const n = parsePrice(value);
    if (n === null || (kind === 'ventes' && !Number.isInteger(n))) { setErr(kind === 'ventes' ? 'Indique un nombre de ventes entier.' : 'Indique un montant, par exemple 200.'); return; }
    store({ kind, value: n });
  };
  const open = () => { setKind(goal?.kind ?? 'benefice'); setValue(goal ? String(goal.value).replace('.', ',') : ''); setErr(''); setEdit(true); };
  const unit = (n: number, k: MonthGoal['kind']) => (k === 'ventes' ? `${n} vente${n > 1 ? 's' : ''}` : fmtPlain(n));

  if (edit) return (
    <Card className="p-4">
      <p className="text-sm font-bold text-white mb-3">Objectif du mois</p>
      <div className="flex gap-2 mb-2">
        {([['benefice', 'Bénéfice'], ['ventes', 'Ventes']] as const).map(([k, l]) => <Button key={k} variant={kind === k ? 'primary' : 'ghost'} aria-pressed={kind === k} className="flex-1" onClick={() => { setKind(k); setErr(''); }}>{l}</Button>)}
      </div>
      <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} inputMode="decimal" enterKeyHint="done"
        aria-label={kind === 'ventes' ? 'Nombre de ventes visé' : 'Bénéfice visé en euros'} placeholder={kind === 'ventes' ? (suggested ? `ex : ${suggested}` : 'ex : 15') : 'ex : 200 €'}
        className="field-input w-full rounded-xl px-4 min-h-[44px] text-base sm:text-sm" />
      {err && <p className="text-xs text-red-300 mt-2" role="alert">{err}</p>}
      <p className="text-xs text-white/55 mt-2">Gardé sur cet appareil.</p>
      <div className="flex gap-2 mt-3">
        <Button onClick={() => setEdit(false)} className="flex-1">Fermer</Button>
        {goal && <Button variant="danger" onClick={() => store(null)}>Retirer</Button>}
        <Button variant="primary" onClick={save} className="flex-1">Valider</Button>
      </div>
    </Card>
  );
  if (!goal) return (
    <Button onClick={open} className="w-full !justify-start !min-h-[52px]"><Target className="w-4 h-4 text-indigo-300" />Fixer mon objectif du mois</Button>
  );
  const g = goalProgress(goal, monthSales, new Date());
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-white flex items-center gap-2"><Target className="w-4 h-4 text-indigo-300" />Objectif du mois</p>
        <Button onClick={open} className="!text-xs !px-3">Changer</Button>
      </div>
      <div className="flex justify-between gap-2 text-sm text-white mt-1"><span><b>{unit(g.done, goal.kind)}</b> sur {unit(goal.value, goal.kind)}</span><span className="text-white/60">{Math.floor(g.pct)} %</span></div>
      <div className="h-2 rounded-full overflow-hidden mt-2" style={{ background: 'rgba(255,255,255,0.08)' }}>
        <div className="h-full rounded-full" style={{ width: `${g.pct}%`, background: g.left === 0 ? '#10b981' : 'linear-gradient(90deg,#6366f1,#a78bfa)' }} />
      </div>
      <p className="text-xs text-white/60 mt-2">
        {g.left === 0 ? 'Objectif atteint.' : `Reste ${unit(g.left, goal.kind)} ce mois-ci.`}
      </p>
    </Card>
  );
}
