// Stock : date d'achat en bas à droite + bouton « Dupliquer » (mode démo, aucune donnée réelle).
// PORT=3102 npm run dev:demo, puis BASE_URL=http://localhost:3102 PLAYWRIGHT_MODULE=<chemin>/playwright node scripts/verif-dupliquer.mjs <dossier>
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.argv[2] || 'captures', base = process.env.BASE_URL || 'http://localhost:3102';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [w, h] of [[360, 780], [390, 844], [1440, 900]]) {
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, locale: 'fr-FR', deviceScaleFactor: w < 700 ? 2 : 1 })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base, { timeout: 60000 });
  await page.getByRole('button', { name: 'Stock', exact: true }).locator('visible=true').first().click({ timeout: 30000 });
  const cards = page.locator('[data-listing-item]'); await cards.first().waitFor();
  const n = await cards.count();
  for (const c of await cards.all()) {
    const d = c.locator('[data-bought]'); assert.match(await d.innerText(), /^Acheté le \d{1,2}(er)? \S+ \d{4}$/);
    const a = await c.boundingBox(), b = await d.boundingBox();
    assert.ok(a.y + a.height - (b.y + b.height) < 20 && a.x + a.width - (b.x + b.width) < 20, 'date pas en bas à droite');
  }
  const card = cards.nth(n - 1), id = await card.getAttribute('data-listing-item'), title = await card.locator('p').first().innerText();
  const ids = async () => cards.evaluateAll((l) => l.map((x) => x.dataset.listingItem)); const before = await ids();
  await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(out, `${w}-avant.png`) });
  await card.getByRole('button', { name: "Dupliquer l'article" }).click();
  await page.waitForFunction((k) => document.querySelectorAll('[data-listing-item]').length === k, n + 1);
  const added = (await ids()).filter((x) => !before.includes(x)); assert.equal(added.length, 1);
  const copy = page.locator(`[data-listing-item="${added[0]}"]`);
  assert.equal(await copy.locator('p').first().innerText(), title); assert.match(await copy.innerText(), /0 j\n/);
  assert.doesNotMatch(await copy.innerText(), /· commande/);
  assert.equal(await page.locator(`[data-listing-item="${id}"]`).count(), 1, 'original disparu');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'débordement');
  assert.deepEqual(errors, []);
  await copy.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(out, `${w}-apres.png`) });
  console.log('ok', w, n, '→', n + 1);
}
await browser.close();
