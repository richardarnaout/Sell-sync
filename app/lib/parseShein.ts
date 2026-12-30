/**
 * Découpage SANS IA du mail Shein « Confirmation de votre commande » (T-021).
 * Format réel (17/11/2026, noreply@sheinnotice.com), texte brut Gmail, cellules séparées par « | » :
 *   Numéro de commande: GSO1AT280000AW1
 *   Date de paiement : 17 Nov 2026
 *   <nom de l'article> SKU: sz24… TAILLE: Gris pâle-XL QTÉ: 1 Prix unitaire: 57.41€
 * Plusieurs articles possibles (un bloc « SKU / TAILLE / QTÉ / Prix unitaire » par article).
 * « TAILLE » = « couleur-taille ». Les photos ne sont que dans le HTML (img.ltwebstatic.com/…/pi/…) ; l'« alt » de
 * chaque photo = nom de l'article (suggestions et bannières possibles avant ou après les articles).
 * T-042.1 : le texte brut peut couper le nom sur plusieurs lignes (« | | Aloruh Manteau … Vêtement d'extérieur » /
 * « d'hiver,Confortable,… SKU: … ») → le nom est reconstitué en remontant au-dessus du « SKU: ».
 */
import { cleanLines, fold, labelValue, parseAmount, findDate, imageAlts } from './parseVinted';
import { cleanName, splitModel, stripSellerBlocks, SELLER_MARK } from './articleName';

export { splitModel, KNOWN_MODELS } from './articleName';

/** Marque posée devant un nom tiré d'un « [image: …] » collé au SKU : ce nom est complet, on ne remonte pas au-dessus. */
const ALT_NAME = '\u0001';

/**
 * Texte brut Gmail : une photo juste avant « SKU: » (« [image: SHEIN Manteau…] SKU: … ») porte le nom
 * de l'article dans son texte alternatif → on le garde comme texte. Les autres marqueurs sont retirés
 * par cleanLines. T-021.2.
 */
function keepAltBeforeSku(body: string): string {
  return body.replace(/\[image:\s*([^\]\n]+)\][\s|]*(?=SKU\s*:)/gi, `${ALT_NAME}$1 `);
}

// ── T-042.1 : nom d'article coupé sur plusieurs lignes par getPlainBody ──
/** Champ de la fiche d'un article (fin de l'article précédent, ou détails de l'article courant). */
const ITEM_FIELD_RE = /\b(?:SKU|TAILLE|QT[ÉEée]|Prix unitaire)\s*:/gi;
/** Montant en euros (« 16.4€ », « 1 234,50 € », « € 7.5 ») : fin d'article, total ou ligne d'en-tête. */
const AMOUNT_RE = /\d(?:[\d\s]*\d)?(?:[.,]\d{1,2})?\s*€|€\s*\d[\d\s]*(?:[.,]\d{1,2})?/g;
/**
 * Lignes d'en-tête ou de pied du mail. Libellé SUIVI DE « : » obligatoire : une ligne de nom peut commencer par
 * « montant » (« … à col / montant gris foncé… ») ou « total ».
 */
const HEADER_LABEL_RE = new RegExp(`^(?:${[
  'numero de commande', 'n° de commande', 'n° commande', 'commande', 'date de paiement', 'date de commande', 'date',
  'montant total', 'montant', 'total', 'sous-total', 'sous total', 'frais de port', 'frais de livraison', 'livraison',
  'adresse de livraison', 'adresse', 'mode de paiement', 'moyen de paiement', 'methode de paiement', 'paiement',
  'remise', 'reduction', 'code promo', 'tva', 'taxes',
].join('|')})\\s*:`);
const HEADER_START_RE = /^(?:merci\b|bonjour\b|(?:recapitulatif|details) de (?:la |votre )?commande\b)/;
/** N° de commande Shein (GSO1A828A0011ML) : capitales et chiffres mêlés, 10 caractères ou plus. */
const ORDER_NO_RE = /\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10,}\b/;
/** Garde-fous : un nom Shein dépasse rarement 300 caractères ; au-delà on s'arrête (l'alt complète si besoin). */
const NAME_MAX_LINES = 8;
const NAME_MAX_CHARS = 600;

function isHeaderLine(line: string): boolean {
  const f = fold(line).trim();
  if (HEADER_LABEL_RE.test(f) || HEADER_START_RE.test(f) || ORDER_NO_RE.test(line)) return true;
  if (/^[^,]{1,40}:$/.test(f)) return true; // libellé seul (« Numéro de commande: » puis valeur à la ligne)
  return f.length <= 40 && parseSheinDate(line) !== ''; // ligne de date seule
}

/**
 * Part d'une ligne qui peut appartenir au nom de l'article suivant.
 * - montant en € : tout ce qui précède est la fin de l'article précédent (ou un total) → on garde la suite et on s'arrête ;
 * - champ SKU/TAILLE/QTÉ/Prix sans montant après : détails d'un article → rien, on s'arrête ;
 * - en-tête → rien, on s'arrête ; sinon toute la ligne, on continue de remonter.
 */
function nameFragment(line: string, checkHeader: boolean): { part: string; stop: boolean } {
  const end = (re: RegExp) => { let e = -1; for (const m of line.matchAll(re)) e = (m.index ?? 0) + m[0].length; return e; };
  const lastField = end(ITEM_FIELD_RE);
  const lastAmount = end(AMOUNT_RE);
  if (lastField >= 0 && lastField > lastAmount) return { part: '', stop: true };
  if (lastAmount >= 0) return { part: line.slice(lastAmount).replace(/^[\s|]+/, '').trim(), stop: true };
  if (checkHeader && isHeaderLine(line)) return { part: '', stop: true };
  return { part: line.trim(), stop: false };
}

/**
 * Recolle des morceaux de nom. Après une virgule suivie d'une majuscule, sans espace : c'est l'écriture des noms Shein
 * (« pour femmes,Manteau d'hiver ») ; une coupure de ligne à cet endroit n'y a pas ajouté d'espace.
 */
function joinFragments(parts: string[]): string {
  return parts.reduce((acc, p) => (!acc ? p : /,$/.test(acc) && /^\p{Lu}/u.test(p) ? acc + p : `${acc} ${p}`), '');
}

/**
 * Nom lu dans le texte : texte avant « SKU: » sur sa ligne, puis lignes au-dessus jusqu'à la fin de l'article précédent,
 * un en-tête, ou le garde-fou de longueur. `walked` = au moins une ligne au-dessus a été reprise.
 */
function readName(lines: string[], skuLine: number, before: string): { name: string; walked: boolean; fromAlt: boolean } {
  if (before.startsWith(ALT_NAME)) return { name: before.slice(1).trim(), walked: false, fromAlt: true };
  const head = nameFragment(before, false);
  const parts = head.part ? [head.part] : [];
  let walked = false;
  if (!head.stop) {
    for (let i = skuLine - 1, n = 0; i >= 0 && n < NAME_MAX_LINES; i--, n++) {
      // T-078 : bloc vendeur retiré. Il précède le nom (on s'arrête) ou le sépare du « SKU: » (on continue).
      if (lines[i] === SELLER_MARK) { if (parts.length) break; continue; }
      const { part, stop } = nameFragment(lines[i], true);
      if (part) {
        if (parts.join(' ').length + part.length > NAME_MAX_CHARS) break;
        parts.unshift(part);
        walked = true;
      }
      if (stop) break;
    }
  }
  return { name: joinFragments(parts).replace(new RegExp(ALT_NAME, 'g'), '').trim(), walked, fromAlt: false };
}

/** Normalisation des comparaisons de noms : casse, accents, espaces multiples, espaces autour des virgules, « … » final. */
function normName(s: string): string {
  return fold(s).replace(/\s*(?:…|\.{3})\s*$/, '').replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ').trim();
}

/** `long` se termine par `short` à une frontière de mot (pas « …rassemblements » pour « ements »). */
function endsWithWord(long: string, short: string): boolean {
  if (!short || long.length < short.length || !long.endsWith(short)) return false;
  const before = long[long.length - short.length - 1];
  return before === undefined || before === ' ' || before === ',';
}

const MIN_MATCH = 12; // en dessous, un bout de nom (« pour femmes ») ressemble à trop d'articles

export interface SheinItem {
  name: string; // nom complet tel qu'écrit par Shein
  model: string; // « SHEIN EZwear », « SHEIN » ou '' : sert au titre Vinted
  article: string; // nom sans le modèle
  sku: string;
  color: string;
  size: string;
  quantity: number;
  unitPrice: number; // euros
  photoUrl: string; // '' si le HTML n'a pas été transmis
  productUrl: string; // lien produit autour de la photo ; '' si le mail n'en contient pas
}

export interface SheinOrder {
  orderNumber: string;
  date: string; // YYYY-MM-DD
  items: SheinItem[];
  /**
   * T-042.1 : 'line' quand le « Prix unitaire » du mail était en fait le prix de la ligne (Σ prix lus = total du mail,
   * Σ prix × QTÉ ≠ total) ; `unitPrice` a alors été divisé par la quantité.
   */
  priceMode: 'unit' | 'line';
  /** T-042.1 : compteurs pour le journal quand un article reste sans photo (aucun contenu du mail). */
  photoDiag: { htmlLength: number; photos: number; alts: number };
}

export type SheinParseResult =
  | { ok: true; order: SheinOrder }
  | { ok: false; reason: 'not_shein_order' | 'missing_fields'; missing?: string[] };

const SHORT_MONTHS: Record<string, string> = {
  jan: '01', janv: '01', janvier: '01', feb: '02', fev: '02', fevr: '02', fevrier: '02',
  mar: '03', mars: '03', apr: '04', avr: '04', avril: '04', may: '05', mai: '05',
  jun: '06', juin: '06', jul: '07', juil: '07', juillet: '07', aug: '08', aou: '08', aout: '08',
  sep: '09', sept: '09', septembre: '09', oct: '10', octobre: '10', nov: '11', novembre: '11',
  dec: '12', decembre: '12',
};

/** « 17 Nov 2026 », « 3 déc. 2026 », « 17/11/2026 » → YYYY-MM-DD, sinon ''. */
export function parseSheinDate(raw: string): string {
  const m = fold(raw).match(/\b(\d{1,2})\s+([a-z]+)\.?\s+(20\d{2})\b/);
  if (m && SHORT_MONTHS[m[2]]) return `${m[3]}-${SHORT_MONTHS[m[2]]}-${m[1].padStart(2, '0')}`;
  return findDate(raw);
}

export function isSheinOrderMail(subject: string, body: string, from = ''): boolean {
  const f = fold(`${subject}\n${body}`);
  const sheinish = /shein/.test(fold(from)) || /shein/.test(f);
  // Expéditeur Shein + sujet de confirmation : reconnu même sans « SKU: » (le découpage échouera alors
  // en 422 et le mail apparaîtra dans « Mails à vérifier » au lieu d'être ignoré en silence). T-021.2.
  const fromShein = /shein/.test(fold(from));
  return sheinish && /confirmation de (votre|ta) commande/.test(f) && (/sku\s*:/.test(f) || fromShein);
}

/** Entités HTML utiles aux URL et aux textes alternatifs (&amp; &quot; &#39; &#47; &#x2F;…). */
function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/**
 * Photo produit Shein : CDN img.ltwebstatic.com, chemin « /pi/ » (v4/j/pi/…) OU « images3_pi/ » (ancien
 * format, toujours servi par Shein). T-033 : seul « /pi/ » était reconnu → photo_url vide → carrés.
 * T-042 : mail réel du 24/11 (GSO1A828A0011ML) → photos en « v4/j/dps/… » et « v4/j/smartflow/… », sans alt.
 * Elles n'étaient pas reconnues : c'est la vraie cause des deux articles sans photo.
 */
const PHOTO_RE = /(?:https?:)?\/\/img\.ltwebstatic\.com\/[^"'\s)<>&]*[/_](?:pi|dps|smartflow)\/[^"'\s)<>]+/g;
// T-034.2 (B2) : « //… » et « http:// » deviennent « https:// » (pas de contenu mixte, lisible par l'outil d'annonce).
const absolute = (u: string) => (u.startsWith('//') ? `https:${u}` : u.replace(/^http:\/\//i, 'https://'));

/** URLs des photos produits dans le HTML, dans l'ordre, sans doublons. */
export function sheinPhotos(html: string): string[] {
  const urls = (decodeEntities(html).match(PHOTO_RE) ?? []).map(absolute);
  return Array.from(new Set(urls));
}

/**
 * Photo d'un article par son texte alternatif : Shein met le nom de l'article dans l'« alt » de sa photo
 * (« [image: SHEIN Manteau…] » du texte brut). Plus sûr que l'ordre des images (bannières, suggestions).
 */
export function sheinPhotoByAlt(html: string, name: string): string {
  const want = normName(name);
  if (want.length < 8) return '';
  // T-034.2 (B1) : égalité exacte du texte alternatif d'abord, préfixe ensuite. Sinon « Robe longue noire fendue »
  // pouvait prendre la photo de « Robe longue noire » (variante voisine) selon l'ordre des images.
  // T-042.1 : comparaison tolérante (espaces autour des virgules, « … » final), puis 3e rang : l'alt se termine par le nom
  // lu (début du nom perdu) ou inversement, ou l'alt contient le nom lu. Pas l'inverse « le nom contient l'alt » : une
  // suggestion « Robe longue élégante » prendrait la photo de toutes les robes longues élégantes.
  let prefixMatch = '';
  let looseMatch = '';
  for (const img of sheinImages(html)) {
    const alt = normName(img.alt);
    if (alt.length < 8 || !img.src) continue;
    if (alt === want) return img.src;
    if (want.startsWith(alt) || alt.startsWith(want)) { prefixMatch ||= img.src; continue; }
    const loose = (alt.length >= MIN_MATCH && endsWithWord(want, alt))
      || (want.length >= MIN_MATCH && (endsWithWord(alt, want) || (want.length >= 20 && alt.includes(want))));
    if (loose) looseMatch ||= img.src;
  }
  return prefixMatch || looseMatch;
}

/** Balises <img> du HTML : texte alternatif décodé et photo produit (URL Shein « pi » absolue, sinon ''). */
function sheinImages(html: string): { alt: string; src: string }[] {
  return (html.match(/<img\b[^>]*>/gi) ?? []).map((tag) => {
    const attr = (n: string) => decodeEntities(tag.match(new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))?.slice(2).find((v) => v !== undefined) ?? '');
    const src = (attr('src').match(PHOTO_RE) ?? [])[0];
    return { alt: attr('alt').replace(/\s+/g, ' ').trim(), src: src ? absolute(src) : '' };
  });
}

/**
 * Lien produit : le href qui entoure la photo de l'article. Seulement https, domaine shein, page produit (« -p-123 »),
 * sans les paramètres de suivi. Un lien de suivi, de commande ou de bannière, ou deux liens différents : rien.
 */
export function sheinProductLink(html: string, photoUrl: string): string {
  if (!photoUrl) return '';
  const found = new Set<string>();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (!(m[2].match(/<img\b[^>]*>/gi) ?? []).some((tag) => sheinImages(tag)[0]?.src === photoUrl)) continue;
    const href = decodeEntities(m[1].match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean) ?? '').trim();
    try {
      const u = new URL(href), host = u.hostname.toLowerCase();
      if (u.protocol === 'https:' && !u.username && (host === 'shein.com' || host.endsWith('.shein.com')) && /-p-\d+/.test(u.pathname)) found.add(u.origin + u.pathname);
    } catch { /* href relatif ou illisible : rien */ }
  }
  return found.size === 1 ? Array.from(found)[0] : '';
}

/**
 * Nom de référence (texte exact de Shein) pris dans un texte alternatif, quand il correspond au nom lu :
 * - égalité (après normalisation) ;
 * - l'alt se termine par le nom lu : le début du nom a été perdu (garde-fou atteint, coupure inattendue) ;
 * - le nom lu se termine par l'alt, seulement si on a remonté des lignes (`walked`) : une ligne de trop (titre de
 *   section…) a été prise au-dessus du nom. Sur une seule ligne, le texte lu est déjà celui de Shein.
 * Un seul candidat accepté (sinon le nom lu est gardé), et pas un alt déjà pris à l'égalité par un autre article.
 */
function referenceName(read: string, walked: boolean, alts: string[], taken: Set<string>): string {
  const want = normName(read);
  if (want.length < MIN_MATCH) return read;
  const exact = alts.find((a) => normName(a) === want);
  if (exact) return exact;
  const cands = new Map<string, string>();
  for (const a of alts) {
    const n = normName(a);
    if (n.length < MIN_MATCH || taken.has(n)) continue;
    if (endsWithWord(n, want) || (walked && endsWithWord(want, n))) cands.set(n, a);
  }
  return cands.size === 1 ? Array.from(cands.values())[0] : read;
}

/** « Gris pâle-XL » → couleur « Gris pâle », taille « XL » (dernier tiret). Sans tiret : taille seule. */
export function splitColorSize(raw: string): { color: string; size: string } {
  const v = raw.trim();
  const i = v.lastIndexOf('-');
  if (i <= 0) return { color: '', size: v };
  return { color: v.slice(0, i).trim(), size: v.slice(i + 1).trim() };
}

/**
 * @param html HTML du mail (facultatif) : seulement pour les photos.
 * @param receivedDate date de réception Gmail, utilisée si le mail n'a pas de date lisible.
 */
export function parseSheinOrder(subject: string, body: string, receivedDate: string, html = '', from = ''): SheinParseResult {
  if (!isSheinOrderMail(subject, body, from)) return { ok: false, reason: 'not_shein_order' };
  const lines = cleanLines(stripSellerBlocks(keepAltBeforeSku(body)));
  const text = lines.join('\n');

  const orderNumber =
    labelValue(lines, ['numero de commande', 'n° de commande']).match(/[A-Z0-9]{8,}/i)?.[0]
    ?? fold(text).match(/numero de commande\s*:?\s*([a-z0-9]{8,})/)?.[1]?.toUpperCase()
    ?? '';
  const date = parseSheinDate(labelValue(lines, ['date de paiement', 'date de commande'])) || receivedDate;

  const photos = sheinPhotos(html);
  const images = sheinImages(html);
  // Noms de référence possibles : textes alternatifs du HTML et « [image: …] » du texte brut.
  const alts = [...images.map((i) => i.alt), ...imageAlts(body)].filter((a) => a.length >= 8);
  const skuRe = /SKU\s*:\s*([A-Za-z0-9]+)/gi;
  const hits = Array.from(text.matchAll(skuRe));
  const reads = hits.map((hit) => {
    const start = hit.index ?? 0;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const skuLine = text.slice(0, lineStart).split('\n').length - 1;
    return readName(lines, skuLine, text.slice(lineStart, start));
  });
  // Alts déjà pris à l'égalité par un article : pas candidats pour le nom d'un autre article.
  const taken = new Set(reads.map((r) => normName(r.name)).filter((n) => alts.some((a) => normName(a) === n)));
  const items: SheinItem[] = hits.map((hit, k) => {
    const start = hit.index ?? 0;
    const end = k + 1 < hits.length ? (hits[k + 1].index ?? text.length) : text.length;
    const seg = text.slice(start, end).replace(/\n/g, ' ');

    // Nom : lu en remontant au-dessus du « SKU: » (T-042.1), remplacé par le texte exact de Shein s'il correspond.
    const read = reads[k];
    const name = cleanName(read.fromAlt ? read.name : referenceName(read.name, read.walked, alts, taken));
    const tailleRaw = seg.match(/TAILLE\s*:\s*(.+?)\s*(?=QT[ÉEée]\s*:|Prix unitaire|$)/i)?.[1] ?? '';
    const qty = Number(seg.match(/QT[ÉEée]\s*:\s*(\d+)/i)?.[1] ?? '1') || 1;
    const unitPrice = parseAmount(seg.match(/Prix unitaire\s*:\s*([^A-Za-z]*?\d[\d\s.,]*)/i)?.[1] ?? '');
    const { color, size } = splitColorSize(tailleRaw);
    const { model, article } = splitModel(name);
    return {
      name, model, article, sku: hit[1], color, size, quantity: qty,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : NaN,
      photoUrl: html ? sheinPhotoByAlt(html, name) : '',
      productUrl: '',
    };
  });

  // Photo par ordre (T-042.1) : seulement si les photos produits pas encore attribuées sont exactement aussi nombreuses
  // que les articles encore sans photo. Sinon (suggestions, bannières « pi »…) rien : mieux vaut le cube qu'une mauvaise
  // photo. L'ancien repli `photos[k]` donnait la photo d'une suggestion placée avant les articles.
  const withoutPhoto = items.filter((it) => !it.photoUrl);
  const freePhotos = photos.filter((p) => !items.some((it) => it.photoUrl === p));
  if (withoutPhoto.length && freePhotos.length === withoutPhoto.length) withoutPhoto.forEach((it, i) => { it.photoUrl = freePhotos[i]; });

  for (const it of items) it.productUrl = sheinProductLink(html, it.photoUrl);

  const priceMode = detectLinePrices(lines, items);
  if (priceMode === 'line') for (const it of items) it.unitPrice = Math.round((it.unitPrice / it.quantity) * 100) / 100;

  const missing: string[] = [];
  if (!orderNumber) missing.push('numéro de commande');
  if (!items.length) missing.push('articles');
  if (items.some((it) => !it.name || !Number.isFinite(it.unitPrice))) missing.push('nom ou prix d\'un article');
  if (missing.length) return { ok: false, reason: 'missing_fields', missing };
  const photoDiag = { htmlLength: html.length, photos: photos.length, alts: images.filter((i) => i.alt.length >= 8).length };
  return { ok: true, order: { orderNumber, date, items, priceMode, photoDiag } };
}

/**
 * Commande du 24/11/2026 (GSO1A828A0011ML) : « QTÉ: 2 Prix unitaire: 34.04€ » et total payé 50,44 € = 16,40 + 34,04 →
 * le « Prix unitaire » était le prix de la ligne (2 × 17,02). Détection prudente : une quantité > 1, la somme des prix
 * lus égale un total du mail (Sous-total, Total, Montant total, à 1 centime près) et la somme prix × QTÉ égale aucun.
 * Sinon (total = Σ prix × QTÉ, remise, total absent) : prix lus gardés tels quels.
 */
function detectLinePrices(lines: string[], items: SheinItem[]): 'unit' | 'line' {
  if (!items.length || !items.some((it) => it.quantity > 1) || items.some((it) => !Number.isFinite(it.unitPrice))) return 'unit';
  const totals: number[] = [];
  lines.forEach((l, i) => {
    const m = fold(l).match(/^(?:sous[- ]total|montant total|total)\s*:\s*(.*)$/);
    if (!m) return;
    const v = parseAmount(m[1] || lines[i + 1] || '');
    if (Number.isFinite(v)) totals.push(v);
  });
  const near = (s: number) => totals.some((t) => Math.abs(t - s) <= 0.011);
  const asLines = items.reduce((s, it) => s + it.unitPrice, 0);
  const asUnits = items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  return near(asLines) && !near(asUnits) ? 'line' : 'unit';
}
