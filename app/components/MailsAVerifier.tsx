'use client';
import { dateFr } from '../lib/fmtFr';
import { useEffect, useState } from 'react';
import { MailWarning, Check, Plus } from 'lucide-react';
import { Button, Card } from './ui';
import { supabase } from '../lib/supabaseClient';

/**
 * Encart « Mails à vérifier » : mails que l'import automatique n'a pas su lire (webhook en 422),
 * notés dans `mail_rejects` (supabase/mails-non-reconnus.sql). Tant que la table n'existe pas
 * en base, l'encart reste simplement caché.
 */
interface MailReject {
  id: string;
  subject: string | null;
  source_account: string | null;
  received_date: string | null;
  reason: string;
  missing: string[] | null;
}

/** La raison enregistrée est technique : on la dit avec les mots de l'appli. */
const MISSING: Record<string, string> = { 'numéro de commande': 'le numéro de commande', "nom ou prix d'un article": 'le nom ou le prix d’un article' };
function why(m: MailReject): string {
  const miss = m.missing ?? [];
  if (miss.includes('articles')) return 'Je n’ai pas trouvé les articles dans ce mail.';
  return miss.length ? `Je n’ai pas trouvé ${miss.map((x) => MISSING[x] ?? x).join(', ')} dans ce mail.` : m.reason;
}

export default function MailsAVerifier({ userId, refreshKey, empty, onAdd }: { userId: string; refreshKey?: unknown; empty?: string; onAdd?: () => void }) {
  const [mails, setMails] = useState<MailReject[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    supabase.from('mail_rejects')
      .select('id, subject, source_account, received_date, reason, missing')
      .eq('user_id', userId).eq('status', 'a_verifier')
      .order('last_seen_at', { ascending: false }).limit(50)
      .then(({ data, error }) => {
        if (!alive) return;
        setLoaded(true);
        // T-034.3 : seuls les mails Shein ratés sont à vérifier (d'anciens rejets Vinted peuvent rester en base, non affichés).
        setMails(error ? [] : ((data ?? []) as MailReject[]).filter((m) => /shein/i.test(m.reason || ''))); // table absente → rien à afficher
      });
    return () => { alive = false; };
  }, [userId, refreshKey]);

  async function markSeen(id: string) {
    setBusy(id); setErr('');
    try {
      const r = await supabase.from('mail_rejects').update({ status: 'vu' }).eq('id', id);
      if (r.error) throw r.error;
      setMails((m) => m.filter((x) => x.id !== id));
    } catch (e: any) { setErr(e?.message || 'Erreur.'); }
    finally { setBusy(null); }
  }

  if (mails.length === 0) return empty && loaded ? <p className="text-sm text-white/70 py-6 text-center">{empty}</p> : null;

  return (
    <Card className="overflow-hidden" style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.25)' }}>

      <div className="px-4 sm:px-5 py-3 flex items-center gap-2" style={{ background: 'rgba(245,158,11,0.12)' }}>
        <MailWarning className="w-4 h-4 text-amber-300" />
        <span className="text-sm font-bold text-white">
          {mails.length} mail{mails.length > 1 ? 's' : ''} à vérifier — non importé{mails.length > 1 ? 's' : ''}, à saisir à la main
        </span>
      </div>
      <div className="p-3 sm:p-4 space-y-2">
        {err && <p className="text-xs text-red-300 px-1">{err}</p>}
        {mails.map((m) => (
          <div key={m.id} className="p-3 rounded-xl flex flex-col sm:flex-row sm:items-center gap-3"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <div className="min-w-0 flex-1 break-words">
              <p className="text-sm font-semibold text-white">{m.subject || '(sans objet)'}</p>
              <p className="text-xs text-white/50 mt-0.5">
                {m.received_date ? `reçu le ${dateFr(m.received_date)}` : 'date inconnue'}
                {m.source_account ? ` · ${m.source_account}` : ''}
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                {why(m)}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              {onAdd && <Button variant="primary" onClick={onAdd} className="flex-1 sm:flex-none whitespace-nowrap"><Plus className="w-4 h-4" />Saisir l’achat</Button>}
              <Button onClick={() => markSeen(m.id)} disabled={busy === m.id} title="Retirer de la liste" className="shrink-0">
                <Check className="w-4 h-4" /> Vu
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
