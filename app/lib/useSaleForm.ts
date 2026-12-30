import { useState, useCallback, useRef, Dispatch, SetStateAction } from 'react';
import { supabase } from './supabaseClient';
import { Sale, FormState, Template, emptyForm, today, saleToDb, templateToDb } from './sales';
import { guessCategory, localToday, parsePrice, parsePurchasePrice, validDate } from './sellArticle';
import { downloadText } from './download';
import { resizeImageFile } from './imageResize';

// Montant facultatif : vide = 0, illisible ou négatif = null (refusé à l'enregistrement).
const amount = (v: string) => (v.trim() === '' ? 0 : parsePurchasePrice(v));

// État et actions du formulaire de vente et des modèles (T-022.8 : sortis de page.tsx, comportement inchangé).
// L'état vit dans la page (le hook y est appelé) : il survit à la fermeture du formulaire comme avant.
export function useSaleForm({ sales, setSales, templates, setTemplates, user, notify }: {
  sales: Sale[]; setSales: Dispatch<SetStateAction<Sale[]>>;
  templates: Template[]; setTemplates: Dispatch<SetStateAction<Template[]>>;
  user: any; notify: (text: string, bad?: boolean) => void;
}) {
  const [showForm, setShowForm]   = useState(false);
  const [form, setForm]           = useState<FormState>(emptyForm());
  const [formError, setFormError] = useState('');
  const [editId, setEditId]       = useState<string | null>(null);
  const [savingTemplate, setSavingTemplate]   = useState(false);
  const [templateName, setTemplateName]       = useState('');
  const [templateSearch, setTemplateSearch]   = useState('');
  const [templateImage, setTemplateImage]     = useState<string>('');
  const [templatesOpen, setTemplatesOpen]     = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const imageInputRef   = useRef<HTMLInputElement>(null);
  const templateJsonRef = useRef<HTMLInputElement>(null);

  const openForm = useCallback(() => { setEditId(null); setForm(emptyForm()); setFormError(''); setShowForm(true); }, []);
  const openEdit = useCallback((s: Sale) => {
    setEditId(s.id);
    setForm({
      article: s.article, category: s.category, size: s.size, date: s.date,
      purchasePrice: s.purchasePrice ? String(s.purchasePrice) : '',
      salePrice:     String(s.salePrice),
      shippingCost:  s.shippingCost  ? String(s.shippingCost)  : '',
      boosterCost:   s.boosterCost   ? String(s.boosterCost)   : '',
      productUrl:    s.productUrl ?? '',
      isPersonal:    !!s.isPersonal,
    });
    setFormError(''); setShowForm(true);
  }, []);
  const closeForm = useCallback(() => { setShowForm(false); setEditId(null); setSavingTemplate(false); setTemplateName(''); setTemplateSearch(''); setTemplateImage(''); }, []);

  const applyTemplate = (t: Template) => {
    setForm(prev => ({
      ...prev,
      article:       t.name,
      category:      t.category,
      size:          t.size,
      purchasePrice: t.purchasePrice,
      shippingCost:  t.shippingCost,
      boosterCost:   t.boosterCost,
      productUrl:    t.productUrl ?? '',
      salePrice:     '',
    }));
    setSavingTemplate(false);
  };

  const saveTemplate = async () => {
    if (!templateName.trim()) return;
    const t: Template = {
      id: Date.now().toString(),
      name:          templateName.trim(),
      category:      form.category,
      size:          form.size,
      purchasePrice: form.purchasePrice,
      shippingCost:  form.shippingCost,
      boosterCost:   form.boosterCost,
      image:         templateImage || undefined,
      productUrl:    form.productUrl.trim() || undefined,
    };
    setTemplates(prev => [...prev, t]);
    setSavingTemplate(false);
    setTemplateName('');
    setTemplateImage('');
    // T-034.3 (A5) : si la base refuse, on retire le modèle et on le dit (avant : vignette perdue au rechargement).
    const { error } = await supabase.from('templates').insert(templateToDb(t, user.id));
    if (error) {
      setTemplates(prev => prev.filter(x => x.id !== t.id));
      alert('Modèle non enregistré : ' + error.message + '. Réessaie (avec une photo plus légère si besoin).');
    }
  };

  // T-034.3 (A5) : photo réduite dans le navigateur (≤ 1280 px, JPEG, ≤ 300 Ko) avant d'être gardée.
  const handleTemplateImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setTemplateImage(await resizeImageFile(file)); }
    catch (err) { alert(err instanceof Error ? err.message : 'Photo illisible.'); }
    finally { e.target.value = ''; }
  };

  const deleteTemplate = async (id: string) => {
    const removed = templates.find(t => t.id === id);
    setTemplates(prev => prev.filter(t => t.id !== id));
    const { data, error } = await supabase.from('templates').delete().eq('id', id).select();
    if (error || !data || data.length === 0) {
      if (removed) setTemplates(prev => [...prev, removed]);
      alert(
        error
          ? 'Suppression impossible : ' + error.message
          : "Suppression bloquée par la base (policy RLS DELETE manquante sur la table « templates »). Ajoute-la dans Supabase.",
      );
    }
  };

  const liveProfit =
    (parsePrice(form.salePrice) ?? 0) -
    (form.isPersonal ? 0 : (amount(form.purchasePrice) ?? 0)) -
    (amount(form.shippingCost) ?? 0) -
    (amount(form.boosterCost) ?? 0);

  const submitSale = async () => {
    if (lock.current) return;   // double clic
    const sp = parsePrice(form.salePrice);
    const buy = form.isPersonal ? 0 : amount(form.purchasePrice), ship = amount(form.shippingCost), boost = amount(form.boosterCost);
    const date = form.date || localToday();
    if (!form.article.trim())                    { setFormError("Indique le nom de l'article."); return; }
    if (sp === null) { setFormError('Indique un prix de vente valide, par exemple 24,90.'); return; }
    if (buy === null || ship === null || boost === null) { setFormError("Prix d'achat ou frais illisible : un nombre positif, par exemple 5,50."); return; }
    if (!validDate(date) || date > localToday()) { setFormError('La date de vente ne peut pas être dans le futur.'); return; }
    const updated = {
      date, article: form.article.trim(),
      // Catégorie laissée sur « Autre » : déduite du nom quand il est clair.
      category: form.category === 'Autre' ? guessCategory(form.article) : form.category, size: form.size,
      purchasePrice: buy, salePrice: sp,
      shippingCost:  ship,
      boosterCost:   boost,
      productUrl:    form.productUrl.trim() || undefined,
      // true / false explicite seulement si utile (colonne ajoutée par articles-perso.sql)
      isPersonal:    form.isPersonal ? true : (sales.find(s => s.id === editId)?.isPersonal ? false : undefined),
    };
    // T-078 : la vente n'apparaît (et le formulaire ne se ferme) que si la base l'a vraiment écrite.
    lock.current = true; setSaving(true); setFormError('');
    try {
      if (editId) {
        const sale = { ...sales.find(s => s.id === editId)!, ...updated };
        const { data, error } = await supabase.from('sales').update(saleToDb(sale, user.id)).eq('id', editId).select();
        if (error || !data?.length) { setFormError('Vente non modifiée : ' + (error?.message ?? 'elle n’existe plus dans la base') + '. Ta saisie est gardée, réessaie.'); return; }
        setSales(prev => prev.map(s => s.id === editId ? sale : s));
      } else {
        const newSale: Sale = { id: Date.now().toString(), ...updated };
        const { error } = await supabase.from('sales').insert(saleToDb(newSale, user.id));
        if (error) { setFormError('Vente non enregistrée : ' + error.message + '. Ta saisie est gardée, réessaie.'); return; }
        setSales(prev => [newSale, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
      }
      closeForm();
      notify(editId ? 'Vente modifiée.' : 'Vente enregistrée.');
    } finally { lock.current = false; setSaving(false); }
  };

  const exportTemplates = () => {
    if (!templates.length) return;
    downloadText(JSON.stringify(templates, null, 2), `sellsync_modeles_${today()}.json`, 'application/json');
  };

  const importTemplates = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse((ev.target?.result as string) ?? '[]');
        const imported = (Array.isArray(data) ? data : []).filter((t: any) => t?.id && typeof t.name === 'string');
        if (!imported.length) { notify('Aucun modèle lisible dans ce fichier.', true); return; }
        const currentTemplates = templates;
        const existingNames = new Set(currentTemplates.map(t => t.name.toLowerCase()));
        const news = imported.filter((t: any) => !existingNames.has(t.name.toLowerCase()));
        if (!news.length) { notify('Ces modèles sont déjà dans SellSync.'); return; }
        const { error } = await supabase.from('templates').insert(news.map((t: Template) => templateToDb(t, user.id)));
        if (error) { notify('Modèles non importés : ' + error.message, true); return; }
        setTemplates(prev => [...prev, ...news]);
        notify(`${news.length} modèle${news.length > 1 ? 's' : ''} importé${news.length > 1 ? 's' : ''}.`);
      } catch { notify('Fichier de modèles illisible.', true); }
      finally { if (templateJsonRef.current) templateJsonRef.current.value = ''; }
    };
    reader.readAsText(file, 'utf-8');
  };

  return {
    templates,
    showForm, form, setForm, formError, editId,
    savingTemplate, setSavingTemplate, templateName, setTemplateName,
    templateSearch, setTemplateSearch, templateImage, setTemplateImage,
    templatesOpen, setTemplatesOpen, imageInputRef, templateJsonRef,
    openForm, openEdit, closeForm, applyTemplate, saveTemplate, handleTemplateImage,
    deleteTemplate, liveProfit, saving, submitSale, exportTemplates, importTemplates,
  };
}
export type SaleFormApi = ReturnType<typeof useSaleForm>;
