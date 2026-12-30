# Rapport — SellSync (projets/sellsync)
Mis à jour : 2026-11-25 (T-042 découpé, tickets T-042.1/.2 à faire)

## Fiche
- **Pile** (d'après les livrables T-031 à T-034, état des lieux complet du code à faire) : Next.js 15 + TypeScript, Supabase (PostgREST, RLS), déployé sur Vercel (prod = `master`), IA Gemini côté serveur, import des mails Gmail via Apps Script → `api/import/mail`.
- **Branche de travail** : `feat/auto-import-mail` (T-031 + T-033.2 + T-034, **non commitée, non fusionnée**).
- **Lancer / tester** : `npm run dev` ; mode démo à données fictives (`NEXT_PUBLIC_DEMO=1`, inactif en build prod, vérifié) ; `npx tsc --noEmit`, `npm run build`, `verif:import`, `verif:stats`, `verif:ia`, `verif:demo`, `verif:demo-build` ; captures `scripts/captures-demo.mjs` (6 largeurs), parcours `scripts/parcours-demo.mjs`.
- **État** : fonctionnel en mode démo (recette T-034.5) ; jamais vérifié sur vraies données (T-034.6, connexion de Khaled requise).

## Demandes de Khaled (la plus récente en haut)
- 2026-11-25 · T-042 · 2 articles Shein du 24/11 (commande GSO1A828A0011ML) sans photo, nom tronqué (début perdu) → cause probable lue dans le code : `parseSheinOrder` ne garde que la dernière ligne du nom quand le texte brut le coupe, puis `sheinPhotoByAlt` ne retrouve pas l'alt ; repli `photos[k]` vide **non expliqué** (motif d'URL ou HTML absent ?) · fichiers visés : `app/lib/parseShein.ts`, `app/lib/importMail.ts` (journal), `scripts/verif-import.ts`, `supabase/correctif-T-042-noms-shein.sql` (proposé, non exécuté) · **in-progress** : T-042.1 (dev-fullstack) puis T-042.2 (QA), voir `hq/tasks.md`
  - Ré-import du mail = photo rattrapée seulement (`fillPurchasePhoto`), **pas le nom** → nom : SQL ciblé (ancien nom dans le `WHERE`) ou bouton Modifier. 3 lignes en base (1 + 2 unités).
  - ⚠️ Question à Khaled : 16,40 + 34,04 = 50,44 € (total payé) alors que la robe est en QTÉ 2 → « Prix unitaire » = peut-être le prix de la ligne. Si oui, la robe compte 68,08 € d'achat au lieu de 34,04. Parseur inchangé sur ce point sans sa décision.
- 2026-11-21 · T-039 · prix d'achat passé à 5 € + noms avec modèle + fiche de vente → vente relit l'achat en base, prix d'achat validé et écriture vérifiée, champ Modèle (ajout/modification, « Modèle — nom » partout, pastille « Sans modèle »), fiche modale au clic dans Ventes · `sellArticle.ts`, `StockView.tsx`, `SalesList.tsx`, `SaleDetail.tsx`, `parseShein.ts` · `hq/outputs/dev/T-039.1` à `.3` · **review** + correctif majeur recette T-039.4 (titre des ventes lisible à 768 px, grille 1 colonne < 1280 px) (SQL de correction proposé, non exécuté ; cause non confirmée sur données réelles ; navigateur à tester par QA)
- 2026-11-20 · rattrapage du stock Shein depuis le mail du 30/10 → fonction `rattraperShein()` ajoutée à `apps-script/Code.gs` (renvoie toutes les confirmations Shein depuis le 30/10, libellé ou non ; doublons ignorés par le serveur, commande + SKU + unité) · fichier : `apps-script/Code.gs` · **à lancer par Khaled** dans Google Apps Script
  - Décision Khaled (20/11) : désormais **toutes** les commandes Shein entrent seules en Stock ; Khaled supprime (corbeille) celles déjà saisies à la main et saisit les prix. Recherches Vinted retirées de `Code.gs`, `IMPORTER_SHEIN = true` par défaut. Ne pas relancer `rattraperShein()` après des suppressions : les articles supprimés reviendraient.
  - Mise en route réelle (20/11, 18h) : webhook = `https://vinted-tracker-black.vercel.app/api/import/mail` (projet Vercel `vinted-tracker`) ; secret recollé depuis Vercel ; base prod sans les colonnes de `auto-import.sql`/`achats-shein.sql` (erreur « model column ») → colonnes `purchases` ajoutées par Khaled dans le SQL Editor + `notify pgrst, 'reload schema'`.
  - Décision Khaled (20/11) : désormais **toutes** les commandes Shein entrent en Stock automatiquement ; Khaled supprime lui-même (corbeille) celles déjà saisies à la main et saisit le reste. Recherches Vinted retirées de `Code.gs`. Ne pas relancer `rattraperShein()` après des suppressions (les articles supprimés reviendraient).
- 2026-11-20 · T-034 · import des seuls achats Shein avec photo, plus de liaison, prix de vente Vinted saisi par Khaled, design remis d'aplomb (360 à 1440 px) → mails Vinted ignorés sans écriture ni appel IA, `ReviewQueue` supprimé, saisie du prix en place sur l'article, lien photo à l'ajout manuel, réduction des photos de modèles, vignette unique `Thumb` avec repli, jetons de design + `Button`/`Card`/`Badge`, Stock et Ventes refaits ; recette T-034.5 **conforme avec réserves (0 bloquant, 0 majeur, 3 mineurs)** ; réserves T-033.4 A1, A3, A5, B1, B2, B3 levées · fichiers : `app/lib/importMail.ts`, `app/components/ui.tsx`, `StockView.tsx`, `SaleForm.tsx`, `SalesList.tsx`, `AppNav.tsx`, `app/globals.css`, `ReviewQueue.tsx` (supprimé), scripts de vérif et de captures · `hq/outputs/projets/T-034-plan-sellsync-simple.md`, `hq/outputs/dev/T-034.1` à `T-034.6`, captures `hq/outputs/dev/T-034-captures/` et `T-034.5-captures/` · **review**
  - **Design** : tous les écrans refaits (Stock, Ventes, Aujourd'hui, Analyse, modales, connexion), 360-1440 px sans débordement, cibles ≥ 44 px. Restent composant `Field` et plafond de largeur desktop → T-034.7.
  - **À faire par Khaled** : (1) check-list 5 min de `hq/outputs/dev/T-034.6-verif-reelle.md` en se connectant lui-même en local (390 puis 1280 px, ne rien enregistrer) ; (2) Vercel → Environment Variables : cocher **Preview** pour les variables Supabase (et `SUPABASE_SERVICE_ROLE_KEY`, `IMPORT_USER_ID`, `IMPORT_SECRET`, clé Gemini) sinon la preview de la branche échoue ; (3) après accord : commit sur `feat/auto-import-mail`, preview Vercel, puis fusion dans `master` et push (prod).
- 2026-11-19 · T-033 · photos invisibles (carrés) → diagnostic + correctif sur la branche, patch master séparé `hq/outputs/dev/T-033.2-master.patch` ; recette T-033.4 conforme avec réserves (reprises dans T-034) · **review**
- 2026-11-19 · T-031 · SellSync 100 % fonctionnel (Next 15, IA serveur, finitions écran) → recette T-031.5 conforme · `hq/outputs/dev/T-031.5-recette.md` · **review** (SQL fait le 18/11, variables Vercel et check-list connectée en attente)

## Décisions & pièges
- Règle du 18/11 : aucune liaison automatique ; Khaled valide toujours. Depuis T-034 : plus de liaison du tout, le prix est tapé par Khaled sur l'article.
- Rien supprimé en base : `pending_sales`, `vinted_sold_notices`, `rejected_purchase_ids` intacts, seulement ignorés. Nettoyage = proposition T-034.3, décision de Khaled.
- Photo à l'ajout manuel = lien `https` d'un domaine autorisé (pas de Supabase Storage).
- `.env.local` exporté de Vercel : les variables sensibles arrivent **vides** (clé service, `IMPORT_USER_ID`) ; RLS = 0 ligne en anon, c'est normal.
- Aucun commit, push, checkout ni stash par les agents.

## Reste à faire
- T-042 : T-042.1 (dev-fullstack) → T-042.2 (QA) → validation chef de projet → Khaled (mise en prod, ré-import du mail, SQL des noms, réponse sur le prix QTÉ 2). Utile : le mail Shein du 24/11 en « Télécharger le message » (.eml) pour confirmer la cause photo sur le vrai HTML.
- Khaled : check-list T-034.6, variables Preview Vercel, accord commit/fusion `feat/auto-import-mail` ; B4/B5 sur un vrai mail Shein ; décision nettoyage des tables.
- Tickets `todo` (après accord de Khaled sur T-034) : T-034.7 fin du design (dev-frontend) ; T-034.8 `today()` en date locale et T-034.9 nettoyage code mort (`/api/import/extract`, code Vinted) (dev-fullstack) ; T-034.10 recette + M1 script (testeur-qa).

## À tester plus tard (décision Khaled, 20/11)

En ligne depuis le 20/11 (commit `6afcc01` sur `master`, Vercel production Ready). Khaled testera plus tard :
- **Fonctions IA** (annonce depuis Stock, IA dans Analyse) : si « Service IA indisponible », exécuter `supabase/ai-usage.sql` dans Supabase (voir `hq/outputs/dev/T-031.4-sql.md`, requête de contrôle d'abord).
- **Check-list vraies données T-034.6** : `hq/outputs/dev/T-034.6-verif-reelle.md` (photos, 182 ventes, cohérence des écrans).
- **Aperçus Vercel** en erreur : cocher « Preview » sur les variables Supabase et IA (Vercel → Settings → Environment Variables).
- **T-034.9** (supprimer `/api/import/extract` et l'ancien code Vinted) : attend l'accord de Khaled.
- Gmail : retirer le libellé « SellSync » des mails Shein « Confirmation de votre commande » (< 30 jours) pour récupérer les photos manquantes.

- 2026-12-30 · Stock : date d’achat Shein (lue dans le mail) en bas à droite de chaque article, et bouton discret « Dupliquer » (copie datée du jour, sans numéro de commande, SKU gardé) · `StockView.tsx`, `stock.ts`, `scripts/verif-dupliquer.mjs`. Le code en ligne du 24/12 a été récupéré depuis Vercel et remis sur GitHub.
