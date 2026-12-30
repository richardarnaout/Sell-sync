'use client';

import { Fragment } from 'react';
import { Plus, ShoppingBag, BarChart2, List, Settings, Boxes, Home } from 'lucide-react';
import { DEMO_MODE } from '../lib/demo/flag';

export type Tab = 'mois'|'ventes'|'stock'|'analyse';

const TABS: { id: Tab; label: string; Icon: typeof Home }[] = [
  { id:'mois',       label:'Pour toi',    Icon: Home },
  { id:'ventes',     label:'Ventes',      Icon: List },
  { id:'stock',      label:'Stock',       Icon: Boxes },
  { id:'analyse',    label:'Analyse',     Icon: BarChart2 },
];
const GRAD = 'linear-gradient(135deg,#6366f1,#8b5cf6)';

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-2xl flex items-center justify-center"
        style={{ background: GRAD, boxShadow:'0 8px 24px rgba(99,102,241,0.4)' }}>
        <ShoppingBag className="w-4 h-4 text-white" />
      </div>
      <div>
        <h1 className="text-base font-bold text-white tracking-tight leading-none">
          Sell<span style={{ background:'linear-gradient(90deg,#6366f1,#a78bfa)', WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>Sync</span>
        </h1>
        <p className="text-xs text-white/55 mt-0.5 font-medium ">Suivi de ventes Vinted</p>
      </div>
    </div>
  );
}

// Navigation : barre latérale (écran ≥ 768 px) ; barre d'onglets en bas, bouton « + » en son milieu (mobile) :
// flottant, il couvrait un montant ou un champ de la page.
// Import/export CSV et déconnexion sont dans Réglages.
export default function AppNav({ tab, setTab, openForm, onOpenSettings }: {
  tab: Tab; setTab: (t: Tab) => void; openForm: () => void; onOpenSettings: () => void;
}) {
  return (
    <>
      {/* Barre latérale — desktop */}
      <aside data-aside className="hidden md:flex fixed inset-y-0 left-0 w-56 z-30 flex-col px-3 py-6 overflow-y-auto"
        style={{ ...(DEMO_MODE ? { paddingTop: '3rem' } : {}), paddingLeft:'max(0.75rem, env(safe-area-inset-left))', width:'calc(14rem + env(safe-area-inset-left))', background:'rgba(11,12,20,0.92)', borderRight:'1px solid rgba(255,255,255,0.06)' }}>
        <div className="px-2 mb-6"><Logo /></div>
        <button onClick={openForm}
          className="flex items-center justify-center gap-1.5 px-4 min-h-[44px] mb-5 rounded-xl font-bold text-sm text-white active:scale-[0.97] transition-all"
          style={{ background: GRAD, boxShadow:'0 4px 18px rgba(99,102,241,0.4)' }}>
          <Plus className="w-4 h-4" /> Nouvelle vente
        </button>
        <nav className="flex flex-col gap-1">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
              className="flex items-center gap-2.5 px-3 min-h-[44px] rounded-xl text-sm font-semibold transition-all text-left"
              style={tab === id
                ? { background: GRAD, color:'#fff', boxShadow:'0 2px 12px rgba(99,102,241,0.35)' }
                : { color:'rgba(255,255,255,0.68)' }}>
              <Icon className="w-4 h-4" />{label}
            </button>
          ))}
        </nav>
        <button onClick={onOpenSettings}
          className="mt-auto flex items-center gap-2.5 px-3 min-h-[44px] rounded-xl text-sm font-semibold text-white/60 hover:text-white/80 transition-all">
          <Settings className="w-4 h-4" />Réglages
        </button>
      </aside>

      {/* Barre du haut — mobile */}
      <header className="md:hidden px-4 pt-5 pb-3 flex items-center justify-between">
        <Logo />
        <button onClick={onOpenSettings} title="Réglages" aria-label="Réglages"
          className="flex items-center justify-center w-11 h-11 rounded-xl text-white/60 hover:text-white/80"
          style={{ background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.06)' }}>
          <Settings className="w-4 h-4" />
        </button>
      </header>

      {/* Onglets du bas — mobile */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 flex px-2 pt-1.5"
        style={{ paddingBottom:'max(0.5rem, env(safe-area-inset-bottom))', paddingLeft:'max(0.5rem, env(safe-area-inset-left))', paddingRight:'max(0.5rem, env(safe-area-inset-right))', background:'rgba(11,12,20,0.96)', borderTop:'1px solid rgba(255,255,255,0.08)', backdropFilter:'blur(10px)' }}>
        {TABS.map(({ id, label, Icon }, i) => (
          <Fragment key={id}>
          {i === 2 && <button onClick={openForm} title="Nouvelle vente" aria-label="Nouvelle vente" data-plus className="flex-1 flex items-center justify-center min-h-[48px]">
            <span className="w-12 h-11 rounded-2xl flex items-center justify-center text-white" style={{ background: GRAD }}><Plus className="w-6 h-6" /></span>
          </button>}
          <button onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
            className="relative flex-1 min-w-0 whitespace-nowrap flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl text-xs font-semibold transition-all"
            style={{ color: tab === id ? '#a5b4fc' : 'rgba(255,255,255,0.6)' }}>
            <Icon className="w-5 h-5" />{label}
          </button>
          </Fragment>
        ))}
      </nav>
    </>
  );
}
