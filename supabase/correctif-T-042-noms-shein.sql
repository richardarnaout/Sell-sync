-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- T-042 — Commande Shein GSO1A828A0011ML (mail du 24/11/2026) : noms tronqués + prix de la robe.
-- PROPOSÉ, NON EXÉCUTÉ. À lancer par Khaled dans Supabase → SQL Editor, en 3 temps.
--
-- Ce qui est corrigé (3 lignes de public.purchases : 1 manteau Aloruh + 2 unités de robe Silquee) :
--   • model + article : nom complet (le parseur ne gardait que la dernière ligne du nom) ;
--   • purchase_price des 2 robes : 34,04 → 17,02. Le mail dit « QTÉ: 2 Prix unitaire: 34.04€ » mais le total payé
--     est 50,44 € = 16,40 + 34,04 : 34,04 € est le prix des DEUX robes (2 × 17,02), pas d'une seule ;
--   • sales.purchase_price, seulement si une de ces robes a déjà été vendue (vente liée « achat-<id> »).
-- Sécurité : chaque UPDATE vise la commande + le SKU + l'ANCIENNE valeur exacte. Si tu as déjà corrigé une ligne
-- toi-même (bouton Modifier de Stock), elle n'est pas touchée. Tout est dans un seul bloc : si un compte de lignes
-- est anormal (plus que prévu), le bloc s'arrête et RIEN n'est modifié.
-- Photos : posées ici (liens lus dans le vrai mail le 25/11 ; format « dps »/« smartflow » non reconnu avant T-042).
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

-- ── 1) CONTRÔLE (lecture seule) : 3 lignes attendues ──
-- Aloruh : sku sz260603182920861219751, unit 1, article « d'hiver,Confortable,… », 16.4
-- Silquee : sku sz260820161552087057453, unit 1 et 2, article « pour femmes, pour les fêtes… », 34.04
-- Note aussi photo_url : vide = photo jamais trouvée ; rempli = lien enregistré mais image cassée (à me signaler).
select id, sku, unit_index, model, article, purchase_price, photo_url, status
from public.purchases
where order_number = 'GSO1A828A0011ML'
order by sku, unit_index;

-- ── 2) CORRECTION (un seul bloc, tout ou rien) ──
do $$
declare
  n integer;
begin
  -- Manteau Aloruh : nom complet. Attendu : 1 ligne (0 si déjà corrigé à la main).
  update public.purchases
     set model = 'Aloruh',
         article = 'Manteau court ajusté élégant à col montant gris foncé unicolore pour femmes,Manteau d''hiver pour femmes,Vêtement d''extérieur d''hiver,Confortable,Tenue d''hiver pour femmes,Veste d''hiver'
   where order_number = 'GSO1A828A0011ML'
     and sku = 'sz260603182920861219751'
     and article = 'd''hiver,Confortable,Tenue d''hiver pour femmes,Veste d''hiver'
     and coalesce(model, '') = '';
  get diagnostics n = row_count;
  if n > 1 then raise exception 'Aloruh : % lignes au lieu de 1, rien n''est modifié', n; end if;
  raise notice 'Aloruh nom : % ligne(s) corrigée(s) (attendu 1)', n;

  -- Robe Silquee : nom complet. Attendu : 2 lignes (unités 1 et 2).
  update public.purchases
     set model = 'Silquee',
         article = 'Robe longue élégante à taille cintrée et plissée de couleur unie pour femmes, pour les fêtes et les rassemblements'
   where order_number = 'GSO1A828A0011ML'
     and sku = 'sz260820161552087057453'
     and article = 'pour femmes, pour les fêtes et les rassemblements'
     and coalesce(model, '') = '';
  get diagnostics n = row_count;
  if n > 2 then raise exception 'Silquee nom : % lignes au lieu de 2, rien n''est modifié', n; end if;
  raise notice 'Silquee nom : % ligne(s) corrigée(s) (attendu 2)', n;

  -- Robe Silquee : prix par unité 34,04 → 17,02. Attendu : 2 lignes.
  update public.purchases
     set purchase_price = 17.02
   where order_number = 'GSO1A828A0011ML'
     and sku = 'sz260820161552087057453'
     and purchase_price = 34.04;
  get diagnostics n = row_count;
  if n > 2 then raise exception 'Silquee prix : % lignes au lieu de 2, rien n''est modifié', n; end if;
  raise notice 'Silquee prix : % ligne(s) corrigée(s) (attendu 2)', n;

  -- Vente déjà enregistrée pour une de ces robes : son prix d'achat suit. Attendu : 0 (pas vendue), 1 ou 2.
  update public.sales s
     set purchase_price = 17.02
    from public.purchases p
   where s.id = 'achat-' || p.id::text
     and p.order_number = 'GSO1A828A0011ML'
     and p.sku = 'sz260820161552087057453'
     and s.purchase_price = 34.04;
  get diagnostics n = row_count;
  if n > 2 then raise exception 'Ventes Silquee : % lignes au lieu de 0 à 2, rien n''est modifié', n; end if;
  raise notice 'Ventes Silquee : % ligne(s) corrigée(s) (attendu 0 à 2)', n;

  -- Photos (ajout du 25/11, lues dans le vrai HTML du mail : 1re photo = manteau, 2e = robe, ordre des articles).
  -- Seulement si photo_url est vide : une photo posée à la main n'est pas écrasée.
  update public.purchases
     set photo_url = 'https://img.ltwebstatic.com/v4/j/dps/PS202610172114/2bfddd79964b92664748cd52bc3f59314df228f59534c9b7ade4f34ab83e9b67_thumbnail_220x293.jpg'
   where order_number = 'GSO1A828A0011ML' and sku = 'sz260603182920861219751' and coalesce(photo_url, '') = '';
  get diagnostics n = row_count;
  if n > 1 then raise exception 'Photo Aloruh : % lignes au lieu de 1, rien n''est modifié', n; end if;
  raise notice 'Photo Aloruh : % ligne(s) (attendu 1)', n;
  update public.purchases
     set photo_url = 'https://img.ltwebstatic.com/v4/j/smartflow/2026/09/03/e8/17884239379f20a82d6c29a4e896a7b30c04059350_thumbnail_220x293.jpg'
   where order_number = 'GSO1A828A0011ML' and sku = 'sz260820161552087057453' and coalesce(photo_url, '') = '';
  get diagnostics n = row_count;
  if n > 2 then raise exception 'Photo Silquee : % lignes au lieu de 2, rien n''est modifié', n; end if;
  raise notice 'Photo Silquee : % ligne(s) (attendu 2)', n;
end $$;

-- ── 3) VÉRIFICATION : relancer la requête du 1) ──
-- Attendu : model Aloruh / Silquee / Silquee, articles complets, prix 16.4 / 17.02 / 17.02.

-- ── ANNULER (seulement si besoin, après le 2) : remet exactement les anciennes valeurs) ──
-- do $$ begin
--   update public.purchases set model = null, article = 'd''hiver,Confortable,Tenue d''hiver pour femmes,Veste d''hiver'
--    where order_number = 'GSO1A828A0011ML' and sku = 'sz260603182920861219751' and model = 'Aloruh'
--      and article = 'Manteau court ajusté élégant à col montant gris foncé unicolore pour femmes,Manteau d''hiver pour femmes,Vêtement d''extérieur d''hiver,Confortable,Tenue d''hiver pour femmes,Veste d''hiver';
--   update public.purchases set model = null, article = 'pour femmes, pour les fêtes et les rassemblements'
--    where order_number = 'GSO1A828A0011ML' and sku = 'sz260820161552087057453' and model = 'Silquee'
--      and article = 'Robe longue élégante à taille cintrée et plissée de couleur unie pour femmes, pour les fêtes et les rassemblements';
--   update public.purchases set purchase_price = 34.04
--    where order_number = 'GSO1A828A0011ML' and sku = 'sz260820161552087057453' and purchase_price = 17.02;
--   update public.sales s set purchase_price = 34.04 from public.purchases p
--    where s.id = 'achat-' || p.id::text and p.order_number = 'GSO1A828A0011ML'
--      and p.sku = 'sz260820161552087057453' and s.purchase_price = 17.02;
-- end $$;
