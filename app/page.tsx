'use client';

// Page principale : état, chargement Supabase et assemblage des écrans.
// T-022.8 : l'affichage est dans app/components/, les calculs dans app/lib/ (stats.ts, sales.ts, dashboard.ts).
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from './lib/supabaseClient';
import { CheckCircle, AlertCircle } from 'lucide-react';
import StockView, { type StockFilter } from './components/StockView';
import MonthHome from './components/MonthHome';
import AuthScreen from './components/AuthScreen';
import AppNav, { type Tab } from './components/AppNav';
import SalesList from './components/SalesList';
import type { Period } from './components/SalesPeriod';
import Analyse from './components/Analyse';
import SaleForm from './components/SaleForm';
import DeleteConfirm from './components/DeleteConfirm';
import QuickSale from './components/QuickSale';
import CleanNames from './components/CleanNames';
import CheckSales, { groupKey } from './components/CheckSales';
import { Button } from './components/ui';
import SettingsModal, { useSettings } from './components/SettingsModal';
import { Purchase, dbToPurchase } from './lib/stock';
import { Sale, Template, today, saleToDb, dbToSale, dbToTemplate, parseSalesCSV, salesToCSV } from './lib/sales';
import { splitStock } from './lib/sellArticle';
import { cleanupRows } from './lib/cleanup';
import { effectiveCategory, identicalSales, surelyDistinct, withoutSize } from './lib/insights';
import { downloadText } from './lib/download';
import { useSalesStats } from './lib/useSalesStats';
import { useSaleForm } from './lib/useSaleForm';

// ── Main ──────────────────────────────────────────────────────────────────

export default function VintedAI() {
  const [sales, setSales]         = useState<Sale[]>([]);
  const [mounted, setMounted]     = useState(false);
  const [tab, setTab]             = useState<Tab>('mois');
  const [period, setPeriod] = useState<Period>(() => ({ year: +today().slice(0, 4), month: today().slice(0, 7) }));   // Ventes : mois ou année affiché
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [stockFilter, setStockFilter] = useState<StockFilter>('stock');
  const [addPurchase, setAddPurchase] = useState(false);   // formulaire d'achat demandé depuis un mail à vérifier
  const [purchases, setPurchases]   = useState<Purchase[]>([]);
  const [deleteId, setDeleteId]   = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [templates, setTemplates]       = useState<Template[]>([]);
  const csvInputRef   = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notify = useCallback((text: string, bad = false) => {
    clearTimeout(toastTimer.current);
    setToast({ text, bad });
    toastTimer.current = setTimeout(() => setToast(null), bad ? 8000 : 3500);
  }, []);
  const [loadError, setLoadError] = useState('');
  const [sheet, setSheet] = useState<'quick' | 'clean' | 'check' | null>(null);   // T-078
  const [kept, setKept] = useState<string[]>([]);   // groupes de ventes identiques déjà vérifiés (sur cet appareil)

  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const settings = useSettings();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    }).catch(() => { /* session illisible : écran de connexion plutôt qu'un chargement sans fin */ })
      .finally(() => setAuthLoading(false));
    try { const k = JSON.parse(localStorage.getItem('sellsync.groupes') ?? '[]'); if (Array.isArray(k)) setKept(k.map(String)); } catch { /* rien de gardé */ }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const loadData = useCallback(async () => {
    if (!user) { setSales([]); setTemplates([]); setPurchases([]); setMounted(false); return; }
    // T-034.3 : pending_sales n'est plus lu (plus de liaison) ; la table reste intacte en base.
    const [salesRes, templatesRes, purchasesRes] = await Promise.all([
      supabase.from('sales').select('*').eq('user_id', user.id).order('date', { ascending: false }),
      supabase.from('templates').select('*').eq('user_id', user.id).order('created_at', { ascending: true }),
      supabase.from('purchases').select('*').eq('user_id', user.id).order('date', { ascending: false }),
    ]);
    // T-078 : une panne ne se fait plus passer pour un compte vide. Ce qui était affiché reste affiché.
    // Seule exception : table « purchases » pas encore créée (migration non passée), le stock est alors vide.
    const noTable = ['42P01', 'PGRST205'].includes(purchasesRes.error?.code ?? '');
    const failed = !!salesRes.error || (!!purchasesRes.error && !noTable);
    if (salesRes.data) setSales(salesRes.data.map(dbToSale));
    if (templatesRes.data) setTemplates(templatesRes.data.map(dbToTemplate));
    if (purchasesRes.data) setPurchases(purchasesRes.data.map(dbToPurchase));
    setLoadError(failed ? 'Tes données n’ont pas pu être chargées en entier. Vérifie ta connexion.' : '');
    if (!salesRes.error) setMounted(true);
  }, [user?.id]);

  useEffect(() => { loadData(); }, [loadData]);

  // ── Données dérivées (cartes, analyse, objectif) ──
  // T-078 : catégorie déduite du nom pour les ventes restées en « Autre » (affichage seulement, rien n'est écrit).
  const shown = useMemo(() => sales.map((s) => ({ ...s, category: effectiveCategory(s) })), [sales]);
  const groups = useMemo(() => identicalSales(sales, purchases).filter((g) => !surelyDistinct(g) && !kept.includes(groupKey(g))), [sales, purchases, kept]);
  const st = useSalesStats(shown, purchases, selectedMonth, groups);

  // ── Formulaire de vente + modèles ──
  const sf = useSaleForm({ sales, setSales, templates, setTemplates, user, notify });
  const { openForm, openEdit } = sf;

  // ── T-078 : vente rapide, noms à nettoyer, ventes à vérifier ──
  const inStockCount = useMemo(() => splitStock(purchases, sales).inStock.length, [purchases, sales]);
  const openSale = () => (inStockCount > 0 ? setSheet('quick') : openForm());
  const dirty = useMemo(() => cleanupRows(purchases, sales), [purchases, sales]);
  const toCheck = groups.length + useMemo(() => withoutSize(sales).length, [sales]);
  const keepGroup = (k: string) => {
    const next = [...kept, k];
    setKept(next);
    try { localStorage.setItem('sellsync.groupes', JSON.stringify(next)); } catch { /* gardé pour cette visite */ }
  };

  const importCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const text = (ev.target?.result as string) ?? '';
      if (csvInputRef.current) csvInputRef.current.value = '';
      const imported = parseSalesCSV(text);
      if (!imported.length) { notify('Aucune vente lisible dans ce fichier.', true); return; }
      // Comparaison au nombre d'exemplaires : un lot de 3 ventes identiques reste 3 ventes, sans doublon au second import.
      const key = (s: Sale) => `${s.date}|${s.article}|${s.salePrice}`;
      const have = new Map<string, number>();
      sales.forEach(s => have.set(key(s), (have.get(key(s)) ?? 0) + 1));
      const news = imported.filter(s => { const n = have.get(key(s)) ?? 0; if (n > 0) have.set(key(s), n - 1); return n === 0; });
      const pl = (n: number) => `${n} vente${n > 1 ? 's' : ''}`;
      if (!news.length) { notify(`Rien à importer : ${pl(imported.length)} déjà dans SellSync.`); return; }
      const { error } = await supabase.from('sales').insert(news.map(s => saleToDb(s, user.id)));
      if (error) { notify('Import refusé, aucune vente ajoutée : ' + error.message, true); return; }
      const same = imported.length - news.length;
      notify(`${pl(news.length)} importée${news.length > 1 ? 's' : ''}${same ? `, ${same} déjà présente${same > 1 ? 's' : ''}` : ''}.`);
      await loadData();
    };
    reader.onerror = () => notify('Fichier illisible.', true);
    reader.readAsText(file, 'utf-8');
  };

  const exportCSV = () => downloadText(salesToCSV(sales), `sellsync_${today()}.csv`, 'text/csv;charset=utf-8;');

  if (user && !mounted && loadError) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center" style={{ background:'#0b0c14' }}>
      <p className="text-sm text-white/80 max-w-xs" role="alert">{loadError}</p>
      <Button variant="primary" onClick={() => { setLoadError(''); loadData(); }}>Réessayer</Button>
    </div>
  );

  if (authLoading || (user && !mounted)) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background:'#0b0c14' }}>
      <div className="w-8 h-8 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor:'#6366f1', borderTopColor:'transparent' }} />
    </div>
  );

  if (!user) return <AuthScreen />;

  return (
    <div className="min-h-screen" style={{ background:'#0b0c14' }}>

      {/* ── Background accents ── */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] rounded-full opacity-[0.07]"
          style={{ background:'radial-gradient(ellipse, #6366f1 0%, transparent 70%)', filter:'blur(60px)' }} />
        <div className="absolute bottom-1/3 -right-32 w-80 h-80 rounded-full opacity-[0.05]"
          style={{ background:'radial-gradient(circle, #8b5cf6 0%, transparent 70%)', filter:'blur(40px)' }} />
      </div>

      <AppNav tab={tab} setTab={setTab} openForm={openSale} onOpenSettings={settings.open} />
      <input ref={csvInputRef} type="file" accept=".csv" className="hidden" onChange={importCSV} />

      <div className="relative w-full px-4 sm:px-6 lg:px-10 pb-44 md:pb-16 md:pl-[15.5rem] lg:pl-[16.5rem] md:pt-6">
      <main className="mx-auto w-full max-w-[1280px] 2xl:max-w-[1440px]">

        {loadError && (
          <div className="mb-4 p-3 rounded-xl flex items-center gap-3 flex-wrap" role="alert" style={{ background:'rgba(248,113,113,0.1)', border:'1px solid rgba(248,113,113,0.25)' }}>
            <p className="text-sm text-red-200 min-w-0 flex-1 basis-52">{loadError}</p>
            <Button onClick={() => loadData()}>Réessayer</Button>
          </div>
        )}

        {/* ════════════════ POUR TOI (accueil) ════════════════ */}
        {tab === 'mois' && <MonthHome userId={user.id} sales={sales} purchases={purchases} st={st} notify={notify} onSell={openSale}
          onAddPurchase={() => { setStockFilter('stock'); setAddPurchase(true); setTab('stock'); }}
          onStock={() => { setStockFilter('stock'); setTab('stock'); }}
          onRebuy={() => { setOnlyMissing(false); setPeriod({ year: +today().slice(0, 4), month: null }); setTab('ventes'); }}
          onMonth={(k) => { setOnlyMissing(false); setPeriod({ year: +k.slice(0, 4), month: k }); setTab('ventes'); }} />}

        {/* ════════════════ VENTES ════════════════ */}
        {tab === 'ventes' && (
          <SalesList sales={sales} purchases={purchases} groups={groups} period={period} setPeriod={setPeriod} openForm={openSale} notify={notify} toCheck={toCheck} onCheck={() => setSheet('check')} openEdit={openEdit} setDeleteId={setDeleteId} setSales={setSales}
            onlyMissing={onlyMissing} setOnlyMissing={setOnlyMissing} />
        )}

        {/* ════════════════ STOCK ════════════════ */}
        {tab === 'stock' && (
          <div className="animate-fade-in">
            <StockView userId={user.id} purchases={purchases} sales={sales} onChange={loadData} filter={stockFilter} setFilter={setStockFilter}
              dirtyCount={dirty.length} onClean={() => setSheet('clean')} startAdding={addPurchase} onAddingShown={() => setAddPurchase(false)} />
          </div>
        )}

        {/* ════════════════ ANALYSE ════════════════ */}
        {tab === 'analyse' && (
          <Analyse sales={shown} purchases={purchases} st={st}
            selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth}
            onEmptyAdd={() => { setTab('ventes'); openForm(); }} />
        )}
      </main>
      </div>

      {/* ── T-078 : vente rapide, nettoyage, vérification ── */}
      {sheet === 'quick' && <QuickSale userId={user.id} sales={sales} purchases={purchases} onChange={loadData}
        onManual={() => { setSheet(null); openForm(); }} onEdit={(s) => { setSheet(null); openEdit(s); }} onClose={() => { setSheet(null); }} />}
      {sheet === 'clean' && <CleanNames rows={dirty} onChange={loadData} onClose={() => setSheet(null)} />}
      {sheet === 'check' && <CheckSales sales={sales} purchases={purchases} groups={groups} onKeep={keepGroup} onDelete={setDeleteId}
        onChange={loadData} onClose={() => setSheet(null)} />}

      {/* ── Form sheet ── */}
      {sf.showForm && <SaleForm f={sf} />}

      {/* ── Delete confirm ── */}
      {deleteId && <DeleteConfirm deleteId={deleteId} setDeleteId={setDeleteId} sales={sales} setSales={setSales} onDeleted={loadData} />}

      {/* ── Settings modal ── */}
      {settings.showSettings && <SettingsModal s={settings} canExport={sales.length > 0} onExportCSV={exportCSV}
        dirtyCount={dirty.length} onClean={() => { settings.setShowSettings(false); setSheet('clean'); }}
        toCheck={toCheck} onCheck={() => { settings.setShowSettings(false); setSheet('check'); }}
        onImportCSV={() => csvInputRef.current?.click()} />}

      {/* ── Toast import ── */}
      {toast && (
        <div role={toast.bad ? 'alert' : 'status'} className="fixed bottom-24 md:bottom-6 inset-x-4 mx-auto z-[60] w-fit animate-fade-slide-up flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold text-white"
          style={{ background: toast.bad ? '#b91c1c' : '#047857', boxShadow:'0 8px 24px rgba(0,0,0,0.4)' }}>
          {toast.bad ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 shrink-0" />}<span className="min-w-0">{toast.text}</span>
        </div>
      )}
    </div>
  );
}
