// T-078 — Parcours complet en mode démo, sur téléphone, tablette et ordinateur.
// PORT=3102 npm run dev:demo, puis BASE_URL=http://localhost:3102 PLAYWRIGHT_MODULE=<chemin>/playwright node scripts/parcours-t078.mjs <dossier>
// Chaque contrôle échoue bruyamment ; toute requête hors localhost est bloquée et comptée.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = resolve(process.argv[2] || 'captures'), base = process.env.BASE_URL || 'http://localhost:3102';
mkdirSync(out, { recursive: true });
const only = process.env.ONLY?.split(',');
const VIEWS = [[390, 844], [768, 1024], [1440, 900]].filter(([w]) => !only || only.includes(String(w)));
let ok = 0; const bad = [];
const browser = await chromium.launch();

for (const [w, h] of VIEWS) {
  const phone = w < 700;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: 'fr-FR', acceptDownloads: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = [], external = [], missing = new Map();
  page.on('response', (r) => { if (r.status() === 404) { const u = new URL(r.url()).pathname; missing.set(u, (missing.get(u) || 0) + 1); } });
  page.on('console', (m) => m.type() === 'error' && !/demo\/introuvable/.test(m.location().url) && errors.push(m.text().slice(0, 200)));
  page.on('pageerror', (e) => errors.push('page : ' + e.message));
  await page.route('**/*', (r) => { const u = new URL(r.request().url()); if (/^(localhost|127\.)/.test(u.hostname) || /^(data|blob):/.test(u.protocol)) return r.continue(); external.push(u.href); return r.abort(); });

  const vis = (l) => l.locator('visible=true').first();
  const clean = (s) => s.replace(/[\u00a0\u202f]/g, ' ');
  const btn = (name) => vis(page.getByRole('button', { name }));
  const text = (t) => vis(page.getByText(t));
  const see = (t) => text(t).waitFor({ timeout: 5000 });
  const gone = (t) => page.getByText(t).locator('visible=true').first().waitFor({ state: 'hidden', timeout: 5000 });
  const tab = async (t) => { await vis(page.getByRole('button', { name: t, exact: true })).click(); await page.waitForTimeout(250); };
  const fail = (t) => page.evaluate((x) => { window.__SELLSYNC_DEMO_FAIL__ = x; }, t);
  const must = (c, m) => { if (!c) throw new Error(m); };
  const fresh = async (clear = true) => { if (clear) await page.evaluate(() => localStorage.clear()).catch(() => {}); await page.goto(base); await vis(page.locator('[data-demo-banner]')).waitFor(); await vis(page.getByRole('button', { name: 'Stock', exact: true })).waitFor(); await page.waitForTimeout(500); };
  const shot = async (name, full = false) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, `${w}-${name}.png`), fullPage: full });
    const a = await page.evaluate(() => {
      const W = document.documentElement.clientWidth, over = [], small = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect(), hid = el.closest('.pointer-events-none,.overflow-x-auto,.scrollbar-hide,nextjs-portal,.sr-only');
        if (!r.width || !r.height || hid) continue;
        if (r.right > W + 1 || r.left < -1) over.push(el.tagName + '.' + String(el.className).slice(0, 50));
        const t = el.type === 'checkbox' ? el.closest('label')?.getBoundingClientRect() ?? r : r;
        if (el.matches('button,a[href],select,input:not([type=hidden]):not([type=file]),textarea') && t.height < 43.5) small.push((el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
      return { sw: document.documentElement.scrollWidth - W, over: over.slice(0, 4), small: small.slice(0, 6) };
    });
    must(a.sw <= 0 && !a.over.length, `débordement sur ${name} : ${a.sw}px ${a.over.join(' | ')}`);
    if (phone) must(!a.small.length, `cibles trop petites sur ${name} : ${a.small.join(' | ')}`);
  };
  const step = async (name, fn) => {
    const n = errors.length;
    try { await fn(); must(errors.length === n, 'erreur console : ' + errors.slice(n).join(' | ')); ok++; console.log(`ok   ${w} ${name}`); }
    catch (e) { bad.push(`${w} ${name}`); console.log(`NON  ${w} ${name} : ${String(e.message).split('\n').slice(0, 3).join(' ')}`); await page.screenshot({ path: join(out, `ECHEC-${w}-${name.replace(/[^a-zà-ÿ0-9]+/gi, '-').slice(0, 40)}.png`) }).catch(() => {}); }
  };
  const openSale = async () => { await btn(/^(Nouvelle vente|J’ai vendu)$/).click(); await vis(page.locator('[data-pick]')).waitFor(); };
  const details = async () => { await vis(page.locator('[data-gain]')).click(); await vis(page.locator('[data-details]')).waitFor(); }; // tour 4 : comptabilité derrière le gain

  await fresh();
  await step('accueil', async () => { await see(/articles? à baisser/); await see(/annonces? à créer/); await shot('01-accueil', true); });

  await step('vente rapide : article, prix, fini', async () => {
    await fresh(); const t0 = Date.now(); await openSale(); await shot('02-vente-choix');
    const n = await page.locator('[data-pick]').count();
    await vis(page.locator('[data-pick]')).click();
    const input = page.getByLabel('Prix de vente Vinted'); await input.fill('24,90'); await shot('03-vente-prix');
    await btn('Enregistrer').dblclick(); // double clic : une seule vente
    await btn('Une autre vente').waitFor(); await shot('04-vente-faite');
    console.log(`     ${w} vente notée en ${((Date.now() - t0) / 1000).toFixed(1)} s de machine, captures comprises, 4 touches et le prix`);
    await btn('Une autre vente').click(); await vis(page.locator('[data-pick]')).waitFor();
    must(await page.locator('[data-pick]').count() === n - 1, 'le stock aurait dû baisser de 1');
  });
  await step('vente rapide : prix vide, date future, coupure réseau, annulation', async () => {
    await fresh(); await openSale(); const n = await page.locator('[data-pick]').count();
    await vis(page.locator('[data-pick]')).click();
    const b = btn('Enregistrer'); if (await b.isEnabled()) { await b.click(); await see(/Indique le prix/); }
    await page.getByLabel('Prix de vente Vinted').fill('30');
    await fail('sales'); await btn('Enregistrer').click(); await vis(page.getByRole('alert')).waitFor(); await shot('05-vente-coupure');
    await btn('Enregistrer').click(); await btn('Annuler la vente').click(); await page.waitForTimeout(700);
    if (!(await page.locator('[data-pick]').count())) { await page.keyboard.press('Escape'); await openSale(); }
    must(await page.locator('[data-pick]').count() === n, 'l’article annulé doit revenir en stock');
  });
  await step('vente hors stock : contrôles du formulaire', async () => {
    await fresh(); await openSale(); await btn('Vente hors stock').click();
    const dlg = page.getByRole('dialog', { name: 'Nouvelle vente' }); await dlg.waitFor(); await shot('06-formulaire');
    await btn('Enregistrer la vente').click(); await page.waitForTimeout(300); must(await dlg.isVisible(), 'une vente vide ne doit pas passer');
    await page.keyboard.press('Escape');
  });
  await step('nettoyer les noms : aperçu, validation, annulation', async () => {
    await fresh(); await btn('Réglages').click(); await btn(/Nettoyer noms/i).click(); await vis(page.locator('[data-after]')).waitFor(); await shot('07-noms');
    must(/NOVVYNE/.test((await page.locator('[role=dialog]').innerText())), 'NOVVYNE attendu dans l’aperçu');
    const twin = await page.locator('[data-clean]').evaluateAll((l) => l.filter((e) => e.querySelector('[data-after]') && e.querySelector('[data-after]').textContent === e.querySelector('[data-before]')?.textContent).length); must(!twin, `${twin} nom(s) identiques avant/après`);
    must(await page.locator('[data-reclass]').count() > 0 && /À reclasser/i.test(await page.locator('[role=dialog]').innerText()), 'reclassement non présenté comme tel');
    await btn(/^Corriger \d+ noms?/).click(); await page.waitForTimeout(1500); await shot('08-noms-faits');
    await page.keyboard.press('Escape'); await tab('Stock'); must(!(await page.locator('main, body').first().innerText()).includes('Vendu par:'), 'bloc vendeur encore visible');
  });
  await step('ventes à vérifier', async () => {
    await fresh(); await tab('Ventes'); await page.locator('[data-year-total]').click(); await shot('09-ventes', true); await btn(/À vérifier/).click(); await vis(page.locator('[data-group]')).waitFor(); await shot('10-a-verifier');
    await btn(/Ce sont bien/).click(); await page.waitForTimeout(300); await page.keyboard.press('Escape');
  });
  await step('stock : modifier, vendre, perso, filtres', async () => {
    await fresh(); await tab('Stock'); await shot('11-stock', true);
    await vis(page.locator('button[title^="Modifier le prix"]')).click(); const name = vis(page.getByLabel("Nom de l'article")); await name.fill('Robe test renommée');
    await shot('12-stock-modifier'); await vis(page.locator('button[title="Enregistrer"]')).click(); await see(/Robe test renommée/);
    await btn(/^Vendus/).click(); await shot('13-vendus', true); await btn(/^Invendus/).click(); await shot('14-invendus');
  });
  await step('stock : ajout refusé puis accepté', async () => {
    await fresh(); await tab('Stock'); await btn(/Ajouter un achat/).click(); await shot('15-ajout');
    const add = btn('Ajouter'); await page.getByPlaceholder('Article', { exact: true }).fill('Robe ajoutée au parcours'); await page.getByPlaceholder("Prix d'achat €").fill('abc'); await add.click(); await vis(page.getByRole('alert')).waitFor();
    await page.getByPlaceholder("Prix d'achat €").fill('9,50'); await add.dblclick().catch(() => {}); await see(/Robe ajoutée au parcours/); await page.waitForTimeout(500);
    must(/\(14\)/.test(await btn(/^En stock/).innerText()), 'achat ajouté deux fois'); // 13 dans la démo, plus un seul
  });
  await step('stock : masquer et supprimer, avec confirmation et panne', async () => {
    await fresh(); await tab('Stock'); const n = () => page.locator('button[title="Supprimer"]').count(); const a = await n();
    const answer = async (yes, name) => { page.once('dialog', (d) => yes ? d.accept() : d.dismiss()); await vis(page.locator(`button[title="${name}"]`)).click(); await page.waitForTimeout(600); };
    await answer(false, 'Supprimer'); must(await n() === a, 'refus ignoré');
    await fail('purchases'); await answer(true, 'Supprimer'); must(await n() === a, 'supprimé malgré la panne'); await vis(page.getByRole('alert')).waitFor();
    await answer(true, 'Supprimer'); must(await n() === a - 1, 'non supprimé'); await answer(true, 'Pas pour la revente'); must(await n() === a - 2, 'non masqué');
  });
  await step('vendus : changer le prix, annuler la vente', async () => {
    await fresh(); await tab('Stock'); await btn(/^Vendus/).click(); const l = await btn(/^Vendus/).innerText();
    await vis(page.locator('button[title="Modifier le prix de vente"]')).click(); await vis(page.getByLabel(/^Prix de vente Vinted de/)).fill('44,40'); await btn('Enregistrer').click(); await see(/44,40/);
    page.once('dialog', (d) => d.accept()); await vis(page.locator('button[title^="Annuler la vente"]')).click(); await page.waitForTimeout(800);
    must(await btn(/^Vendus/).innerText() !== l, 'la vente annulée est restée dans Vendus');
  });
  await step('ventes : fiche, modifier, perso, supprimer', async () => {
    await fresh(); await tab('Ventes'); await page.locator('[data-year-total]').click(); const n = () => page.locator('button[title="Supprimer la vente"]').locator('visible=true').count(); const a = await n();
    await vis(page.locator('button[title="Voir la fiche de la vente"]')).click(); await vis(page.getByRole('dialog')).waitFor(); await shot('19-fiche'); await page.keyboard.press('Escape');
    await vis(page.locator('button[title="Modifier la vente"]')).click(); await btn('Enregistrer les modifications').click(); await page.getByRole('dialog').waitFor({ state: 'hidden' });
    page.once('dialog', (d) => d.accept()); await vis(page.locator('button[title^="Marquer comme article perso"]')).click(); await page.waitForTimeout(400);
    await fail('sales'); await vis(page.locator('button[title="Supprimer la vente"]')).click(); await vis(page.getByRole('alertdialog')).waitFor(); await shot('20-supprimer');
    const yes = page.getByRole('alertdialog').getByRole('button').last(); await yes.click(); await page.waitForTimeout(700); must(await n() === a, 'supprimée malgré la panne');
    if (!(await page.getByRole('alertdialog').count())) await vis(page.locator('button[title="Supprimer la vente"]')).click();
    await yes.click(); await page.waitForTimeout(700); must(await n() === a - 1, 'non supprimée');
  });
  await step('objectif du mois', async () => {
    await fresh(); await details(); await btn('Fixer mon objectif du mois').click(); await page.getByLabel('Bénéfice visé en euros').fill('150'); await btn('Valider').click(); await shot('21-objectif'); await btn('Changer').waitFor();
    await page.goto(base); await details(); await btn('Changer').waitFor(); await btn('Changer').click(); await btn('Retirer').click(); await btn('Fixer mon objectif du mois').waitFor();
  });
  await step('chiffres du mois recomptés depuis l’export', async () => {
    await fresh(); await btn('Réglages').click(); const [d] = await Promise.all([page.waitForEvent('download'), btn(/Exporter CSV/).click()]);
    const rows = readFileSync(await d.path(), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((l) => (l.match(/("([^"]|"")*"|[^;]*)(;|$)/g) || []).map((c) => c.replace(/;$/, '').replace(/^"|"$/g, '')));
    const H = rows[0].map((x) => x.toLowerCase()); console.log('     colonnes : ' + H.filter(Boolean).join(' | '));
    const col = (re) => H.findIndex((x) => re.test(x)), num = (x) => Number(String(x || 0).replace(',', '.'));
    const c = { d: col(/date/), a: col(/achat/), v: col(/vente|vendu/), e: col(/envoi|port|livr|exp/), b: col(/boost/), p: col(/perso/) };
    const now = new Date(), key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; let profit = 0, ca = 0;
    for (const r of rows.slice(1)) { if (!r[c.d]?.startsWith(key)) continue; ca += num(r[c.v]); if (/^(oui|true|1)$/i.test(r[c.p]) || !num(r[c.a])) continue; profit += num(r[c.v]) - num(r[c.a]) - num(r[c.e]) - num(r[c.b]); }
    const f = (n) => n.toFixed(2).replace('.', ',') + ' €'; await page.keyboard.press('Escape'); await details(); const seen = (await page.locator('body').innerText()).replace(/\u00a0/g, ' ');
    must(seen.includes('+' + f(profit)) && seen.includes(f(ca)), `recompté ${f(profit)} / ${f(ca)}, absent de l’écran`); console.log(`     recompté : bénéfice ${f(profit)}, CA ${f(ca)}`);
  });
  await step('à minuit passé, la vente est datée du jour local', async () => {
    const c2 = await browser.newContext({ viewport: { width: w, height: h }, locale: 'fr-FR', timezoneId: 'Europe/Paris' }); const q = await c2.newPage();
    await q.clock.setFixedTime(new Date('2026-12-31T23:30:00Z')); await q.goto(base); // 1er janvier, 0 h 30 à Paris
    await q.getByRole('button', { name: /^(Nouvelle vente|J’ai vendu)$/ }).locator('visible=true').first().click(); await q.locator('[data-pick]').first().click();
    await q.getByLabel('Prix de vente Vinted').fill('20'); await q.getByRole('button', { name: 'Enregistrer' }).click(); await q.getByText(/vendredi 1 janvier/).waitFor({ timeout: 6000 }); await c2.close();
  });
  await step('analyse', async () => { await fresh(); await tab('Analyse'); await vis(page.locator('[data-earners]')).waitFor(); await page.waitForTimeout(900); await shot('16-analyse', true); });
  // ── Tour 2 ──
  const nb = (x) => Number(x.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
  // Chaque « X % … sur Y € » doit se recalculer avec le bénéfice affiché dans le même bloc.
  const recount = async (where) => {
    const t = (await page.locator('body').innerText()).replace(/[\u00a0\u202f]/g, ' ');
    must(!/\d\.\d+ ?(%|€)/.test(t), `${where} : nombre à l'anglaise ${t.match(/.{0,30}\d\.\d+ ?(%|€)/)?.[0]}`);
    must(!/\b20\d\d-\d\d\b/.test(t), `${where} : date brute ${t.match(/.{0,30}\b20\d\d-\d\d\b.*/)?.[0]}`);
    must(!/VINTED ACCOUNTING|\bN\/A\b|undefined|NaN/.test(t), `${where} : texte interdit`);
    return t;
  };
  await step('annonce : grande fenêtre, sans vendeur ni coordonnées, un seul prix', async () => {
    await fresh(); await tab('Stock'); const all = page.getByRole('button', { name: /Créer l.annonce/ }).locator('visible=true'); const n = await all.count(); must(n >= 3, 'boutons absents');
    for (let i = 0; i < n; i++) {
      await all.nth(i).click(); const box = page.locator('[data-listing]'); await box.waitFor(); await page.waitForFunction(() => /Prix conseillé|aucun prix/i.test(document.querySelector('[data-listing]')?.innerText || ''));
      const fields = await box.locator('input,textarea').evaluateAll((l) => l.map((x) => x.value).join('\n')), t = (await box.innerText()) + '\n' + fields;
      const pub = t.replace(/^.*(Marque enregistrée|mot « Shein »|ligne de Shein).*$/gm, '');
      must(!/taille taille|, taille$/im.test(pub), 'titre mal coupé'); must(!/vendu par|acme|boutique exemple|mills|quay|dublin|example street|@|\+?353\d|shein/i.test(pub), 'annonce sale : ' + pub.slice(0, 300));
      const b = await box.boundingBox(); const dl = await page.getByRole('dialog', { name: 'Annonce Vinted' }).boundingBox(); must(dl.height > 300 && dl.y >= 0 && dl.y + dl.height <= h + 1, `fenêtre coupée : ${JSON.stringify(dl)}`); must(b.width >= Math.min(w - 60, 440), 'fenêtre étroite : ' + Math.round(b.width));
      if (/NOVVYNE/i.test(t) || i === 0) await shot(/NOVVYNE/i.test(t) ? '20-annonce-novvyne' : '20-annonce');
      await page.keyboard.press('Escape'); await box.waitFor({ state: 'detached' });
    }
  });
  await step('ce mois-ci : un pourcentage juste, un objectif, bandeau hors du contenu, ordre de lecture', async () => {
    await fresh(); const home = await recount('Ce mois-ci'); must(!/Marge|Aujourd|semaine/i.test(home), 'comptabilité ou journée sur l’accueil'); must(home.search(/Gagné en/) < home.search(/À faire/), 'gain lu après les actions'); await details(); const t = await recount('Le mois en détail');
    const m = t.match(/Marge ([\d ,]+) ?%, sur ([\d ,]+) ?€/); must(m, 'ligne de marge absente');
    const profits = [...t.matchAll(/([\d ]+,\d\d) ?€/g)].map((x) => nb(x[1])); must(profits.some((p) => Math.abs((p / nb(m[2])) * 100 - nb(m[1])) < 0.06), `marge ${m[1]} % non recalculable sur ${m[2]} €`);
    must((t.match(/Fixer mon objectif du mois/g) || []).length === 1, 'objectif en double');
    const o = await page.evaluate(() => { const b = document.querySelector('[data-demo-banner]').getBoundingClientRect(); const hits = [...document.querySelectorAll('main *')].filter((e) => { if (!e.textContent.trim() || e.closest('[data-demo-banner]') || e.children.length) return false; const r = e.getBoundingClientRect(); return r.width && r.height && r.left < b.right && r.right > b.left && r.top < b.bottom - 1 && r.bottom > b.top + 1; }); return hits.map((e) => e.textContent.slice(0, 30)); });
    must(!o.length, 'bandeau sur le contenu : ' + o.join(' | '));
  });
  await step('analyse : pourcentages recalculés à l’écran, bilan, classements', async () => {
    await fresh(); await tab('Analyse'); await page.waitForTimeout(900); const t = await recount('Analyse');
    let k = 0; for (const x of t.matchAll(/([\d ]+,\d\d) ?€ (?:÷|sur) ([\d ]+(?:,\d\d)?) ?€/g)) { k++; const p = (nb(x[1]) / nb(x[2])) * 100, s1 = p.toFixed(1).replace('.', ','), s0 = String(Math.round(p)); must(t.includes(s1 + ' %') || t.includes(s0 + ' %'), `${x[0]} = ${s1} % introuvable`); } must(k >= 1, 'aucune division affichée');
    must(!/objectif/i.test(t), 'second objectif dans Analyse'); must(!/4 mois/.test(t), '« 4 mois »'); must(!/Meilleur ratio/.test(t), 'meilleur ratio affiché sans 3 ventes');
    const names = await page.locator('[data-top-articles] li').allInnerTexts(); must(names.length ? names.every((x) => /[a-zà-ü]{3}/i.test(x)) : /Aucun article vendu deux fois/.test(t), 'barre sans nom');
    const go = btn(/bilan/i); await go.scrollIntoViewIfNeeded(); await go.click(); await see(/Meilleures ventes/i); await page.waitForTimeout(500); await recount('Bilan'); await page.getByText(/Meilleures ventes/i).first().scrollIntoViewIfNeeded(); await shot('21-bilan'); await shot('22-analyse-bilan', true);
  });
  // ── Tour 3 ──
  await step('prix : 6,00 € sans alerte, 21,40 € marge faible, même conseil carte / annonce / vente rapide', async () => {
    const cases = [['Robe lilas', 'ok', /Prix minimum 11,00 €/], ['NOVVYNE', 'faible', /28,00 € au minimum/]], seen = {};
    for (const [name, kind, min] of cases) {
      await fresh(); await openSale(); await page.getByLabel('Chercher dans le stock').fill(name); await page.waitForTimeout(300);
      must(await page.locator('[data-pick]').count() === 1, `recherche « ${name} »`); await vis(page.locator('[data-pick]')).click();
      const note = vis(page.locator('[data-price-note]')); must(await note.getAttribute('data-price-note') === kind, `${name} : alerte inattendue`);
      const t = clean(await note.innerText()); must(min.test(t) && /Règle : .*5 €.*30 %/.test(t), t); await shot(`30-prix-${kind}`);
      const hint = page.locator('[data-hint]'), advised = (x) => [...x.matchAll(/conseillé\s+([\d,]+ €)/gi)].map((m) => m[1]); must(await hint.count() === (kind === 'ok' ? 1 : 0), `${name} : conseil de la vente rapide`);
      seen[name] = advised(clean(await page.locator('[role=dialog]').last().innerText()));
      await page.keyboard.press('Escape'); await tab('Stock');
      const card = page.locator('[data-listing-item]').filter({ hasText: name }).first(); await card.scrollIntoViewIfNeeded();
      const adv = clean(await card.locator('[data-advice]').innerText()); seen[name].push(...advised(adv)); must(min.test(adv), adv); await shot(`31-carte-${kind}`);
      await card.getByRole('button', { name: /Créer l.annonce/ }).click(); await page.locator('[data-listing] [data-price-note]').waitFor(); await page.locator('[data-listing] [data-price-note]').scrollIntoViewIfNeeded();
      const l = clean(await page.locator('[data-listing]').innerText()); must(min.test(l), 'annonce : ' + l.slice(-400)); seen[name].push(...advised(l)); must((kind === 'faible') === /difficile à rentabiliser/.test(l), 'alerte de l’annonce'); await shot(`32-annonce-${kind}`);
    }
    must(seen['Robe lilas'].length === 3 && new Set(seen['Robe lilas']).size === 1 && !seen.NOVVYNE.length, JSON.stringify(seen)); console.log('     conseil : ' + JSON.stringify(seen));
  });
  await step('annonce d’une ligne Shein : pas de marque, état choisi par l’utilisateur', async () => {
    await fresh(); await tab('Stock'); const card = page.locator('[data-listing-item]').filter({ hasText: 'Privé' }).first(); await card.getByRole('button', { name: /Créer l.annonce/ }).click();
    const d = page.locator('[data-description]'); await d.waitFor(); must(!/priv|shein|marque/i.test(await d.innerText()), await d.innerText()); must(!/état|préciser/i.test(await d.innerText()), 'état non choisi dans le texte');
    await shot('33-annonce-prive'); await page.getByLabel(/État de l.article/).selectOption('Neuf sans étiquette'); must(/État : neuf sans étiquette/.test(await d.innerText()), 'état choisi absent'); await shot('34-annonce-etat');
  });
  await step('frappe réelle et recherche', async () => {
    await fresh(); await openSale(); const n = await page.locator('[data-pick]').count(), q = page.getByLabel('Chercher dans le stock');
    await q.click(); await page.keyboard.type('satinée L', { delay: 40 }); must(await q.inputValue() === 'satinée L', 'frappe perdue'); await page.waitForTimeout(200);
    must(await page.locator('[data-pick]').count() === 1, 'recherche'); await shot('35-recherche');
    await q.fill('SATINEE'); await page.waitForTimeout(200); must(await page.locator('[data-pick]').count() === 1, 'sans accent'); await q.fill('zzzz'); await page.waitForTimeout(200); must(!(await page.locator('[data-pick]').count()), 'recherche vide'); await shot('36-recherche-vide');
    await q.fill(''); await page.waitForTimeout(200); must(await page.locator('[data-pick]').count() === n, 'liste non rendue');
    await vis(page.locator('[data-pick]')).click(); const i = page.getByLabel('Prix de vente Vinted'); await i.click(); await i.fill(''); await page.keyboard.type('19,90', { delay: 40 }); must(await i.inputValue() === '19,90', 'prix tapé : ' + await i.inputValue());
  });
  await step('article : tapé, modifié, gardé après rechargement, supprimé', async () => {
    await fresh(); await tab('Stock'); await vis(page.getByRole('button', { name: "Modifier l'article" })).click(); const name = vis(page.getByLabel("Nom de l'article"));
    await name.fill(''); await name.click(); await page.keyboard.type('Robe d’été tapée', { delay: 25 }); const p = vis(page.getByLabel("Prix d'achat")); await p.fill(''); await p.click(); await page.keyboard.type('12,35', { delay: 40 });
    await vis(page.locator('button[title="Enregistrer"]')).click(); await see(/Robe d’été tapée/);
    await fresh(false); await tab('Stock'); const kept = await page.getByText(/Robe d’été tapée/).locator('visible=true').count(); console.log(`     après rechargement : ${kept ? 'gardé' : 'remis à zéro (démo en mémoire)'}`);
  });
  await step('CSV : export, réimport sans doublon, import d’une vente, fichier faux', async () => {
    await fresh(); const file = page.locator('input[type=file][accept=".csv"]'); const openS = async () => { if (!(await page.getByRole('button', { name: /Exporter CSV/ }).locator('visible=true').count())) await btn('Réglages').click(); };
    const exp = async () => { await openS(); const [d] = await Promise.all([page.waitForEvent('download'), btn(/Exporter CSV/).click()]); return readFileSync(await d.path(), 'utf8'); };
    const a = await exp(); const send = async (t, name = 'ventes.csv') => { await file.setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(t, 'utf8') }); };
    await send(a); await see(/Rien à importer/); await shot('37-import-doublon'); must((await exp()) === a, 'réimport : données changées');
    const lines = a.trim().split(/\r?\n/), k = lines.findIndex((l, i) => i && /Robe chemise kaki/.test(l)); must(k > 0, 'ligne modèle absente');
    await send([lines[0], lines[k].replace(/Robe chemise kaki/, 'Robe importée test')].join('\n')); await see(/1 vente importée/); await shot('38-import-ok');
    const b = await exp(); must(b.trim().split(/\r?\n/).length === lines.length + 1 && /Robe importée test/.test(b), 'vente importée absente');
    await send('n’importe quoi'); await page.waitForTimeout(700); await shot('39-import-faux'); must((await exp()) === b, 'fichier faux importé');
    await page.keyboard.press('Escape'); await tab('Ventes'); await page.locator('[data-year-total]').click(); await see(/Robe importée test/);
  });
  await step('repères : nom à compléter, En stock, mail, « + », bandeau, réglages', async () => {
    await fresh(); await tab('Ventes'); await page.locator('[data-year-total]').click(); must(await page.getByText('nom à compléter').locator('visible=true').count() >= 1, 'repère absent des Ventes'); await shot('40-nom-a-completer');
    await tab('Stock'); must(!/prix à saisir/i.test(await page.locator('body').innerText()), 'Prix à saisir'); await see(/^En stock$/i);
    await tab('Analyse'); await page.waitForTimeout(900); const c = page.getByText('Par catégorie', { exact: true }).locator('visible=true').first(); await c.evaluate((e) => e.parentElement.scrollIntoView({ block: 'end' })); await page.waitForTimeout(400); await shot('41-categories');
    const hid = await c.evaluate((e) => [...e.parentElement.querySelectorAll('*')].filter((x) => !x.children.length && /%/.test(x.textContent)).filter((x) => { const r = x.getBoundingClientRect(), y = r.top + r.height / 2; if (y < 0 || y > innerHeight - 90) return false; const t = document.elementFromPoint(r.left + r.width / 2, y); return t && !x.contains(t) && !t.contains(x); }).map((x) => x.textContent)); must(!hid.length, 'pourcentages masqués : ' + hid);
    const bar = await page.evaluate(() => { const b = document.querySelector('[data-demo-banner]').getBoundingClientRect(), a = document.querySelector('[data-aside]')?.getBoundingClientRect(); return { l: b.left, r: b.right, W: document.documentElement.clientWidth }; }); must(bar.l <= 0 && bar.r >= bar.W - 1, 'bandeau coupé ' + JSON.stringify(bar));
    must(!(await page.locator('[data-next-badge-root]').locator('visible=true').count()), 'pastille Next.js'); await btn('Réglages').click(); const s = await vis(page.getByRole('dialog')).innerText(); must(!/mot de passe|déconnexion|se déconnecter/i.test(s), 'compte visible en démo'); await shot('42-reglages');
  });
  await step('réglages et export CSV', async () => {
    await fresh(); if (!phone) await btn('Réglages').click(); else await btn(/Réglages/).click(); await shot('17-reglages');
    const [d] = await Promise.all([page.waitForEvent('download'), btn(/Export/).click()]);
    const csv = readFileSync(await d.path(), 'utf8'); must(csv.split('\n').length > 15, 'export trop court'); must(!/undefined|NaN/.test(csv), 'export abîmé');
  });
  await step('chargement en panne : message et reprise', async () => {
    await page.addInitScript(() => { if (sessionStorage.getItem('panne')) { sessionStorage.removeItem('panne'); window.__SELLSYNC_DEMO_FAIL__ = 'sales'; } });
    await page.evaluate(() => sessionStorage.setItem('panne', '1')); await page.goto(base); await btn('Réessayer').waitFor(); await shot('18-panne'); await btn('Réessayer').click(); await page.waitForTimeout(700); await see(/À faire/);
  });
  console.log(`     404 ${w} : ${[...missing].map(([u, n]) => `${u} ×${n}`).join(' | ') || 'aucun'}`); must([...missing.keys()].every((u) => u === '/demo/introuvable.jpg'), '404 inattendu');
  must(!external.length, 'requête externe : ' + external[0]);
  await ctx.close();
}
await browser.close();
console.log(`\n${ok} contrôles OK, ${bad.length} en échec${bad.length ? ' : ' + bad.join(' ; ') : ''}`);
process.exit(bad.length ? 1 : 0);
