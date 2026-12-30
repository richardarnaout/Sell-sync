// T-078 tour 4 — Accueil « Ce mois-ci », Ventes par mois et par année, Analyse sans vue par jour. Démo et données inventées.
// PORT=3102 npm run dev:demo, puis BASE_URL=… PLAYWRIGHT_MODULE=… node scripts/parcours-tour4.mjs <dossier>
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = resolve(process.argv[2] || 'captures'), base = process.env.BASE_URL || 'http://localhost:3102';
mkdirSync(out, { recursive: true });
const only = process.env.ONLY?.split(',');
const VIEWS = [[390, 844], [360, 740], [430, 932], [1440, 900]].filter(([w]) => !only || only.includes(String(w)));
let ok = 0; const bad = [];
const browser = await chromium.launch();
const DAY = /aujourd|semaine|par jour|jour par jour|ventes? du jour|jours? les? plus actifs?/i;
const HEAD = 'Date;Article;Catégorie;Taille;Prix achat;Prix vente;Envoi;Booster';

for (const [w, h] of VIEWS) {
  const phone = w < 700;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: 'fr-FR', timezoneId: 'Europe/Paris', acceptDownloads: true });
  await ctx.addInitScript(() => { // clavier simulé : visualViewport réduit, comme sur iPhone
    const t = new EventTarget(); let k = 0;
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: new Proxy(t, { get: (o, p) => p === 'height' ? innerHeight - k : p === 'width' ? innerWidth : p === 'offsetTop' || p === 'offsetLeft' || p === 'pageTop' || p === 'pageLeft' ? 0 : p === 'scale' ? 1 : typeof o[p] === 'function' ? o[p].bind(o) : o[p] }) });
    window.__clavier = (n) => { k = n; t.dispatchEvent(new Event('resize')); };
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = [], external = [];
  page.on('console', (m) => m.type() === 'error' && !/demo\/introuvable/.test(m.location().url) && errors.push(m.text().slice(0, 200)));
  page.on('pageerror', (e) => errors.push('page : ' + e.message));
  await page.route('**/*', (r) => { const u = new URL(r.request().url()); if (/^(localhost|127\.)/.test(u.hostname) || /^(data|blob):/.test(u.protocol)) return r.continue(); external.push(u.href); return r.abort(); });
  const vis = (l) => l.locator('visible=true').first();
  const btn = (name) => vis(page.getByRole('button', { name }));
  const must = (c, m) => { if (!c) throw new Error(m); };
  const body = async (sel = 'main') => (await page.locator(sel).first().innerText()).replace(/[\u00a0\u202f]/g, ' ');
  const nb = (x) => Number(x.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'));
  const tab = async (t) => { await vis(page.getByRole('button', { name: t, exact: true })).click(); await page.waitForTimeout(300); };
  const fresh = async () => { await page.evaluate(() => localStorage.clear()).catch(() => {}); await page.goto(base); await vis(page.locator('[data-home]')).waitFor(); await page.waitForTimeout(500); };
  const load = async (rows) => { await page.locator('input[type=file][accept=".csv"]').setInputFiles({ name: 'v.csv', mimeType: 'text/csv', buffer: Buffer.from([HEAD, ...rows].join('\n'), 'utf8') }); await vis(page.getByText(/importées?\b/)).waitFor(); await page.waitForTimeout(600); };
  // Débordement, cibles de 44 px, et rien de caché sous la barre du bas ou un bouton flottant une fois la page défilée jusqu'au bout.
  const layout = async (name) => {
    const a = await page.evaluate(() => {
      const W = document.documentElement.clientWidth, over = [], small = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height || el.closest('.pointer-events-none,.overflow-x-auto,.scrollbar-hide,nextjs-portal,.sr-only')) continue;
        if (r.right > W + 1 || r.left < -1) over.push(el.tagName + ' ' + (el.textContent || '').slice(0, 30));
        if (el.matches('button,a[href],select,input:not([type=hidden]):not([type=file])') && (r.height < 43.5 || r.width < 43.5)) small.push((el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
        if (el.matches('button *,button') && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).display !== 'inline') over.push('texte coupé ' + (el.textContent || '').slice(0, 30));
      }
      return { sw: document.documentElement.scrollWidth - W, over: over.slice(0, 4), small: small.slice(0, 6) };
    });
    must(a.sw <= 0 && !a.over.length, `débordement ${name} : ${a.sw} ${a.over.join(' | ')}`); if (phone) must(!a.small.length, `cibles ${name} : ${a.small.join(' | ')}`);
  };
  const covered = async (name) => {
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(300);
    const hid = await page.evaluate(() => [...document.querySelectorAll('main button, main p, main span, main li')].filter((e) => { if (e.closest('[data-main-bar]') || e.querySelector('button')) return false; const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0) return false; const x = r.left + r.width / 2, y = r.bottom - 3; if (y < 0) return false; if (y > innerHeight) return true; const t = document.elementFromPoint(x, y); return t && !t.closest('main > *:not([data-main-bar])') || !!t?.closest('[data-main-bar],nav,header'); }).map((e) => (e.textContent || '').trim().slice(0, 30)).slice(0, 5));
    must(!hid.length, `masqué en bas de ${name} : ${hid.join(' | ')}`); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(150);
  };
  const shot = async (name, full = false) => { await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${w}-${name}.png`), fullPage: full }); };
  const step = async (name, fn) => {
    const n = errors.length;
    try { await fn(); must(errors.length === n, 'erreur console : ' + errors.slice(n).join(' | ')); ok++; console.log(`ok   ${w} ${name}`); }
    catch (e) { bad.push(`${w} ${name}`); console.log(`NON  ${w} ${name} : ${String(e.message).split('\n').slice(0, 3).join(' ')}`); await page.screenshot({ path: join(out, `ECHEC-${w}-${name.replace(/[^a-zà-ÿ0-9]+/gi, '-').slice(0, 40)}.png`) }).catch(() => {}); }
  };
  const onScreen = async (l) => { const b = await l.boundingBox(); return b && b.y >= 0 && b.y + b.height <= h; };

  await page.goto(base);
  await step('accueil : gain du mois et « J’ai vendu » sans défiler, rien à la journée, une ligne par chose à faire', async () => {
    await fresh(); const t = await body(); must(!DAY.test(t), 'vue par jour : ' + t.match(DAY)); must(!/Marge|Chiffre d|Seuil|Objectif/i.test(t), 'comptabilité sur l’accueil');
    must(await onScreen(page.locator('[data-gain]')) && await onScreen(btn('J’ai vendu')), 'gain ou bouton hors écran');
    if (phone) { const b = await btn('J’ai vendu').boundingBox(); must(b.y > h / 2 && b.height >= 60, 'bouton hors du pouce'); }
    must((await page.locator('[data-todo]').count()) <= 3, 'plus de trois lignes'); await layout('accueil'); await shot('01-accueil'); await covered('accueil');
    must(!(await page.getByRole('button', { name: /Aujourd/ }).count()), 'onglet Aujourd’hui encore là'); console.log(`     ${w} ${t.replace(/\n+/g, ' / ')}`);
  });
  await step('accueil : ?disposition n’a plus d’effet', async () => { const a = await body(); await page.goto(base + '?disposition=b'); await vis(page.locator('[data-home]')).waitFor(); await page.waitForTimeout(500); must(await body() === a, 'écran différent'); });
  await step('vente en 3 touchers, clavier ouvert, gain mis à jour', async () => {
    await fresh(); const g = nb(await page.locator('[data-gain]').innerText().then((x) => x.split('\n').pop())); let taps = 0; const tap = async (l) => { taps++; await l.click(); };
    await tap(btn('J’ai vendu')); await tap(vis(page.locator('[data-pick]'))); const i = page.getByLabel('Prix de vente Vinted'); await i.waitFor(); await page.waitForTimeout(400);
    must(await i.evaluate((e) => e === document.activeElement && e.inputMode === 'decimal'), 'champ prix non prêt : ' + await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90)));
    if (phone) { await page.evaluate(() => window.__clavier(336)); await page.waitForTimeout(300); for (const [n, l] of [['prix', i], ['Enregistrer', btn('Enregistrer')]]) { const b = await l.boundingBox(); must(b.y >= 0 && b.y + b.height <= h - 336 + 1, `${n} sous le clavier : ${Math.round(b.y + b.height)} > ${h - 336}`); } await page.keyboard.type('50'); await shot('02-vente-clavier'); } else await page.keyboard.type('50');
    await tap(btn('Enregistrer')); await btn('Une autre vente').waitFor(); await page.evaluate(() => window.__clavier(0)); must(taps === 3, `${taps} touchers`); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    must(nb(await page.locator('[data-gain]').innerText().then((x) => x.split('\n').pop())) > g, 'gain inchangé');
  });
  await step('détails du mois derrière le gain', async () => {
    await fresh(); await page.locator('[data-gain]').click(); const d = page.locator('[data-details]'); await d.waitFor(); const t = await d.innerText(); for (const x of [/Marge/, /Chiffre d’affaires/, /objectif/i, /Seuil 20\d\d/, /30 ventes/]) must(x.test(t), 'absent : ' + x); must(!DAY.test(t), 'vue par jour');
    await layout('détails'); await shot('03-details'); await page.keyboard.press('Escape'); must(!(await d.count()), 'reste ouvert');
  });
  await step('à baisser : prix conseillé, « C’est fait » retire la ligne et tient après rechargement', async () => {
    await fresh(); const l = page.locator('[data-todo=baisser]'), n = parseInt(await l.innerText()); await l.getByRole('button').click(); must(await page.locator('[data-row]').count() === n, 'nombre faux'); await layout('à baisser'); await shot('04-a-baisser');
    await btn(/^Baisser$/).click(); await page.locator('[data-drop]').waitFor(); await layout('baisser'); await shot('05-baisser'); await btn(/C’est fait sur Vinted/).click(); await page.waitForTimeout(400); await page.keyboard.press('Escape');
    const left = async () => (await l.count()) ? parseInt(await l.innerText()) : 0; must(await left() === n - 1, 'ligne non retirée'); await page.goto(base); await vis(page.locator('[data-home]')).waitFor(); await page.waitForTimeout(500); must(await left() === n - 1, 'oublié au rechargement');
  });
  await step('annonces : une annonce, une pièce déjà en ligne, puis toutes', async () => {
    await fresh(); const l = page.locator('[data-todo=annonces]'), n = parseInt(await l.innerText()); await l.getByRole('button').click(); await layout('annonces'); await shot('06-annonces'); must(await page.locator('[data-row]').getByText('Déjà en ligne', { exact: true }).count() === n, 'coche sans nom'); must(await page.locator('[data-row]').count() === n, 'nombre faux');
    await btn(/^Annonce$/).click(); await page.locator('[data-listing]').waitFor(); await page.waitForTimeout(500); await shot('07-annonce'); must(!/préciser|:\s*$/im.test(await page.locator('[data-description]').innerText()), 'ligne vide'); await page.keyboard.press('Escape'); await page.locator('[data-listing]').waitFor({ state: 'detached' });
    const m = await page.locator('[data-row]').count(); await btn(/^Déjà en ligne/).click(); await page.waitForTimeout(300); must(await page.locator('[data-row]').count() === m - 1, 'pièce non retirée');
    page.once('dialog', (d) => d.accept()); await btn('Tout est déjà en ligne').click(); await page.waitForTimeout(400); must(!(await l.count()), 'ligne encore là');
  });
  await step('mail à vérifier : vu, la ligne disparaît', async () => {
    await fresh(); const l = page.locator('[data-todo=mails]'); await l.getByRole('button').click(); await layout('mails'); await shot('08-mail'); must(!/essais/.test(await body('[role=dialog]')), '« essais »'); await btn(/Vu/).click(); await vis(page.getByText('Plus rien à vérifier.')).waitFor(); await page.keyboard.press('Escape'); await page.waitForTimeout(400); must(!(await l.count()), 'ligne encore là');
  });
  await step('mail à vérifier : « Saisir l’achat » ouvre le formulaire, l’achat entre en stock', async () => {
    await fresh(); await page.locator('[data-todo=mails]').getByRole('button').click(); await btn(/Saisir l.achat/).click(); const i = page.getByPlaceholder('Article', { exact: true }); await i.waitFor(); await page.waitForTimeout(400);
    must(await i.evaluate((e) => e === document.activeElement), 'champ non prêt'); must(await onScreen(i) && !(await page.locator('[role=dialog]').count()), 'formulaire hors écran'); await layout('achat'); await shot('09-saisir-achat');
    const n = await page.locator('[data-listing-item]').count(); await i.fill('Robe saisie test'); await page.getByPlaceholder('Prix d\'achat €').fill('12,50'); await btn(/^Ajouter$/).click(); await page.waitForTimeout(600); must(await page.locator('[data-listing-item]').count() === n + 1, 'achat non ajouté');
    await tab('Ventes'); await tab('Stock'); must(!(await i.count()), 'formulaire rouvert tout seul');
  });
  await step('« + » : ne couvre ni montant ni champ, dans Ventes et Stock ; ouvre la vente partout', async () => {
    for (const [t, sel] of [['Ventes', 'button[title="Voir la fiche de la vente"]'], ['Stock', '[data-sale-form] input'], ['Analyse', 'main h2']]) {
      await fresh(); await tab(t); await page.waitForTimeout(500); const plus = btn('Nouvelle vente'), nav = page.locator('nav:visible, aside:visible').first();
      const p = await plus.boundingBox(), b = await nav.boundingBox(); must(p.width >= 44 && p.height >= 44 && p.y >= b.y && p.y + p.height <= b.y + b.height + 1, '« + » hors de la barre');
      if (phone) for (const el of (await page.locator(sel).all()).slice(0, 6)) { await el.evaluate((e) => { const r = e.getBoundingClientRect(); scrollBy(0, r.bottom - (document.querySelector('[data-plus]').closest('nav').getBoundingClientRect().top - 4)); }); const hid = await el.evaluate((e) => { const r = e.getBoundingClientRect(); return [0.1, 0.5, 0.95].some((k) => { const h = document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2); return h && !e.contains(h) && !h.contains(e); }); }); must(!hid, `${t} : élément couvert`); }
      await page.evaluate(() => scrollTo(0, 0)); await shot(`18-plus-${t.toLowerCase()}`); await plus.click(); await vis(page.locator('[data-pick]')).waitFor();
    }
  });
  await step('noms lus propres, aucun prix conseillé sous le minimum sur les cartes du Stock', async () => {
    await fresh(); await tab('Stock'); const labels = await page.locator('[data-sale-form] input[inputmode=decimal]').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')));
    must(labels.length > 5 && labels.every((l) => l.length < 130 && !/@|\bCo\.|Ltd|\+\d|\d{5}|Floor|Road|vendeur|entreprise/i.test(l)), labels.join(' | ')); console.log('     ' + labels.find((l) => /abricot/i.test(l)));
    let none = 0; for (const t of await page.locator('[data-advice]').allInnerTexts()) { const x = t.replace(/\u00a0/g, ' '), v = (re) => { const m = x.match(re); return m && nb(m[1]); }, a = v(/Conseillé ([\d,]+)/), min = v(/Prix minimum ([\d,]+)/) ?? v(/faudrait ([\d,]+)/); if (a === null) none++; else must(min === null || a >= min, x); must(!/, bas\b|\(bas\b/i.test(x), x); }
    must(none >= 1, 'cas difficile absent');
  });
  await step('analyse : catégorie à privilégier = première du classement', async () => {
    await fresh(); await tab('Analyse'); await page.waitForTimeout(800); const top = (await page.locator('[data-earners=categorie] li').first().innerText()).split('\n')[0].trim(), s = page.locator('[data-suggestions]'); await s.scrollIntoViewIfNeeded(); must((await s.innerText()).includes(`« ${top} » est la catégorie`), top); await shot('19-categorie');
  });
  const cards = () => page.locator('button[title="Voir la fiche de la vente"]').count();
  const total = async () => nb((await page.locator('[data-year-total]').innerText()).split('\n').pop());
  const grid = () => page.locator('[data-month]').evaluateAll((l) => l.map((e) => ({ k: e.dataset.month, t: e.innerText.split('\n').pop(), off: e.disabled })));
  await step('ventes : le mois en cours, seulement des mois et des années', async () => {
    await fresh(); await tab('Ventes'); const t = await body(); must(!DAY.test(t), 'filtre par jour : ' + t.match(DAY)); must(await page.locator('[data-month][aria-pressed=true]').getAttribute('data-month') === new Date().toISOString().slice(0, 7), 'mois en cours non choisi');
    const g = await grid(); must(g.length === 12, 'pas 12 mois'); const sum = g.reduce((a, x) => a + (x.t === '–' ? 0 : nb(x.t)), 0); must(Math.abs(sum - await total()) < 0.02, `somme des mois ${sum} ≠ total ${await total()}`);
    await layout('ventes'); await shot('10-ventes-mois'); await covered('ventes'); must(await cards() > 0, 'aucune vente'); console.log(`     ${w} total ${await total()} = somme des 12 mois`);
  });
  await step('ventes : mois précédent, mois vide, total de l’année', async () => {
    const a = await page.locator('[data-month-nav] h2').innerText(); await btn('Mois précédent').click(); must(await page.locator('[data-month-nav] h2').innerText() !== a, 'mois inchangé'); await btn('Mois suivant').click(); must(await page.locator('[data-month-nav] h2').innerText() === a, 'retour raté'); must(await btn('Mois suivant').isDisabled(), 'mois futur proposé');
    const e = (await grid()).find((x) => x.t === '–' && !x.off); if (e) { await page.locator(`[data-month="${e.k}"]`).click(); await page.waitForTimeout(400); must(/Aucune vente en/.test(await body()) && !(await cards()), 'mois vide mal affiché'); await shot('11-mois-vide'); }
    await page.locator('[data-year-total]').click(); await page.waitForTimeout(500); const n = parseInt((await page.locator('[data-year-total]').innerText()).match(/(\d+) ventes?/)[1]); must(await cards() === n, `${await cards()} fiches pour ${n} ventes`); await layout('année'); await shot('12-ventes-annee');
  });
  await step('ventes : prix d’achat manquant, et retour aux mois', async () => {
    const b = btn(/^Prix d’achat manquant/), n = +(await b.innerText()).match(/\((\d+)\)/)[1]; await b.click(); await page.waitForTimeout(400); must(await cards() === n, 'nombre faux'); await layout('manquant'); await shot('13-prix-manquant'); await btn('Revenir aux mois').click(); await page.locator('[data-period]').waitFor();
  });
  await step('deux années et « À racheter » : ventes inventées importées, passage de janvier à décembre', async () => {
    await fresh(); must(!(await page.locator('[data-rebuy]').count()), 'conseil sans données'); const y = new Date().getFullYear();
    const r = (d, a, c, t, p, v) => `${d};${a};${c};${t};${p};${v};0;0`;
    await load([r(`${y - 1}-12-31`, 'Robe hiver test', 'Robes', 'M', '8,00', '21,00'), r(`${y - 1}-12-02`, 'Pull test', 'Hauts', 'S', '7,00', '15,00'), r(`${y - 1}-10-12`, 'Jupe test', 'Bas', '36', '6,00', '14,00'), r(`${y}-01-01`, 'Robe nouvel an test', 'Robes', 'L', '9,00', '24,00'), r(`${y}-05-06`, 'Robe mai test', 'Robes', 'L', '9,00', '20,00'), r(`${y}-06-06`, 'Haut juin test', 'Hauts', 'M', '5,00', '13,00')]);
    await tab('Ventes'); await page.locator('[data-year-total]').click(); await page.waitForTimeout(500); must(await page.locator('[data-rebuy] li').count() >= 1, 'À racheter absent'); await vis(page.locator('[data-best-year]')).waitFor(); await layout('à racheter'); await shot('14-annee-a-racheter'); console.log('     ' + (await body('[data-rebuy]')).replace(/\n+/g, ' / '));
    await page.locator(`[data-month="${y}-01"]`).click(); must(await cards() === 1, 'janvier'); await btn('Mois précédent').click(); await page.waitForTimeout(300); must(await page.locator('[data-year]').innerText() === String(y - 1), 'l’année n’a pas suivi'); must(/Décembre/.test(await page.locator('[data-month-nav] h2').innerText()) && await cards() === 2, 'décembre d’avant'); must(await total() === 29, `total ${await total()}`); await shot('15-annee-precedente');
    await btn('Mois suivant').click(); must(await page.locator('[data-year]').innerText() === String(y), 'retour en janvier'); await btn(`Année ${y - 1}`).click(); await page.waitForTimeout(400); must(await cards() === 3 && await btn(`Année ${y - 2}`).isDisabled(), 'année précédente');
    await tab('Analyse'); await page.waitForTimeout(1000); await page.getByText('Comparaison mensuelle', { exact: true }).scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await shot('17-analyse-annees');
  });
  await step('analyse : plus rien par jour ni par semaine', async () => {
    await fresh(); await tab('Analyse'); await page.waitForTimeout(1200); const t = await body(); must(!DAY.test(t), 'vue par jour : ' + t.match(DAY)); must(/Ventes par mois/.test(t) && /Comparaison mensuelle/.test(t), 'graphiques absents'); await layout('analyse'); await shot('16-analyse', true); await covered('analyse');
  });
  await step('stock et réglages : inchangés, rien de masqué', async () => { await fresh(); await tab('Stock'); await layout('stock'); must(await page.locator('[data-listing-item]').count() >= 3, 'stock'); await btn('Réglages').click(); await layout('réglages'); must(/Nettoyer/.test(await body('[role=dialog]')), 'nettoyage absent'); });
  must(!external.length, 'requête externe : ' + external[0]); await ctx.close();
}
await browser.close();
console.log(`\n${ok} contrôles OK, ${bad.length} en échec${bad.length ? ' : ' + bad.join(' ; ') : ''}`);
process.exit(bad.length ? 1 : 0);
