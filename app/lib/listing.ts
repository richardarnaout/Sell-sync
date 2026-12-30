/**
 * T-078 : ce qui entre dans une annonce, et ce qui en sort. Fonctions pures, partagées par la vraie route et la démo.
 * Jamais dans une annonce : vendeur, adresse, e-mail, téléphone. Le filtre passe deux fois (avant et après l'IA).
 * « Shein » n'est pas ajouté d'office au titre ni aux mots-clés ; l'appli montre la vraie marque à côté (choix de Khaled).
 */
import { cleanArticle, guessCategory, isOrdinaryWord, sheinLine, CONTACT_RE } from './articleName';

export interface ListingInput { article: string; brand: string; color: string; size: string; seller: string; /** Ligne Shein (« Privé », « EZwear »…) : pas une marque, jamais dans l'annonce. */ line: string }
export interface Ad { title: string; description: string; keywords: string[] }

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tokens = (s: string) => Array.from(s.matchAll(/[\p{L}\p{N}]+/gu)).map((m) => ({ w: fold(m[0]), i: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));

const STREET_FR = '\\b\\d{1,4}(?:\\s?(?:bis|ter))?,?\\s+(?:rue|avenue|boulevard|impasse|all[ée]e|chemin|quai)\\b[^.;\\n]*';
const STREET_EN = "\\b\\d{1,4},?\\s+(?:[A-Z][\\w'-]*\\s+){1,3}(?:Street|Road|Avenue|Lane|Quay|Drive|Building)\\b[^.;\\n]*";
const ADDRESS_RE = new RegExp(`${STREET_FR}|${STREET_EN}`, 'g');
const LOCAL_PHONE_RE = /(?<!\d)0\d(?:[ .-]?\d{2}){4}(?!\d)|(?<!\d)\d{9,15}(?!\d)/g;
const LABEL_RE = /\b(?:vendue?s?(?:\s+et\s+exp[ée]di[ée]e?s?)?\s+par|sold\s+by)\b(?!\s*(?:lot|\d))\s*:?[^.!?\n]*[.!?]?|\bvendeur\s*:[^.!?\n]*[.!?]?/gi;

/** Partie du nom enregistré qui n'est pas le nom de l'article (bloc vendeur). */
function sellerPart(raw: string, clean: string): string {
  if (raw === clean) return '';
  if (clean && raw.endsWith(clean)) return raw.slice(0, raw.length - clean.length);
  const keep = new Set(tokens(clean).map((t) => t.w));
  return tokens(raw).filter((t) => !keep.has(t.w)).map((t) => t.w).join(' ');
}

/** Retire d'un texte vendeur, adresse, e-mail, téléphone et « Shein » (sauf `keepShein`, pour un texte lu seulement par Khaled). `seller` : bloc vendeur connu, `keep` : nom et marque à garder. */
export function scrub(text: string, seller = '', keep = '', keepShein = false): string {
  const kept = new Set(tokens(keep).map((t) => t.w));
  const st = tokens(seller).map((t) => t.w);
  const single = new Set(st.filter((w) => (w.length >= 4 || (w.length >= 3 && /\d/.test(w))) && !kept.has(w) && !isOrdinaryWord(w)));
  const pairs = new Set(st.slice(1).map((w, i) => `${st[i]} ${w}`));
  // Coordonnées d'abord : un e-mail se reconnaît entier.
  let out = text.replace(CONTACT_RE, ' ').replace(LOCAL_PHONE_RE, ' ').replace(ADDRESS_RE, ' ');
  const tk = tokens(out);
  const drop = tk.map((t, i) => (t.w === 'shein' && !keepShein) || single.has(t.w)
    || (!!tk[i + 1] && pairs.has(`${t.w} ${tk[i + 1].w}`) && !(kept.has(t.w) && kept.has(tk[i + 1].w)))
    || (!!tk[i - 1] && pairs.has(`${tk[i - 1].w} ${t.w}`) && !(kept.has(t.w) && kept.has(tk[i - 1].w))));
  for (let i = tk.length - 1; i >= 0; i--) if (drop[i]) out = out.slice(0, tk[i].i) + out.slice(tk[i].end);
  out = out.replace(LABEL_RE, ' ');
  if (out === text) return text.trim();
  return out.split('\n')
    .map((l) => l.replace(/\(\s*\)/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s+([,;.])/g, '$1').replace(/(?:[,;|]\s*){2,}/g, ', ').replace(/^[\s,;|:.—-]+|[\s,;|:—-]+$/g, ''))
    .filter((l, i, a) => l || (i > 0 && !!a[i - 1])).join('\n').trim();
}

/** Ce qu'on envoie à l'IA (ou au rédacteur de la démo) : nom nettoyé, marque (jamais une ligne Shein), couleur, taille. */
export function listingInput(p: { model: string; article: string; color: string; size: string }): ListingInput {
  const c = cleanArticle(p);
  const seller = sellerPart(p.article, cleanArticle({ model: 'x', article: p.article }).article);
  const net = (s: string) => scrub(s, seller, `${c.model} ${c.article}`);
  const line = sheinLine(c.model);
  return { article: net(c.article) || guessCategory(c.article), brand: line ? '' : net(c.model), color: net(p.color), size: net(p.size), seller, line };
}

/** Coupe à un mot entier, sans laisser un mot qui attend sa suite (« …, taille »). */
const cut = (s: string, max: number) => {
  if (s.length <= max) return s;
  let t = s.slice(0, max + 1).replace(/\s+\S*$/, ''), before = '';
  while (t !== before) { before = t; t = t.replace(/[\s,;:-]+$/, '').replace(/[\s,;]+(?:taille|couleur|coupe|col|manches?|en|de|du|des|à|au|aux|et|avec|pour|sans|la|le|les|une?)$/i, ''); }
  return t.slice(0, max);
};
/** La couleur est déjà dans le nom (« Noir » / « robe noire ») : inutile de la répéter. */
const colorSaid = (x: ListingInput) => {
  const words = tokens(x.article).map((t) => t.w);
  return tokens(x.color).every((c) => words.some((w) => w.startsWith(c.w.slice(0, Math.max(4, c.w.length - 2)))));
};
/** Titre de secours : marque, nom, couleur, taille ; la taille n'est jamais coupée. */
export function plainTitle(x: ListingInput): string {
  const tail = [x.color && !colorSaid(x) ? x.color.toLowerCase() : '', x.size ? `taille ${x.size}` : ''].filter(Boolean).join(' ');
  return [cut([x.brand, x.article].filter(Boolean).join(' '), 79 - tail.length), tail].filter(Boolean).join(' ');
}

/** Une phrase qui donnait un e-mail ou un téléphone part en entier (sinon il reste « Contactez-moi au . »). */
const dropContactSentences = (s: string) => s.replace(CONTACT_RE, '\u0001').replace(LOCAL_PHONE_RE, '\u0001')
  .split('\n').map((l) => (l.includes('\u0001') ? l.split(/(?<=[.!?])\s+/).filter((x) => !x.includes('\u0001')).join(' ') : l)).join('\n');

export const CONDITIONS = ['Neuf avec étiquette', 'Neuf sans étiquette', 'Très bon état', 'Bon état', 'Satisfaisant'];
/** Ajoute l'état choisi par Khaled ; sans choix (ou choix inconnu), aucune ligne : ce texte est copié tel quel sur Vinted. */
export const withCondition = (description: string, state: string) =>
  CONDITIONS.includes(state) ? `${description}\nÉtat : ${state.toLowerCase()}` : description;
// Une information manquante ne laisse ni étiquette vide (« Couleur : ») ni « à préciser » dans le texte copié.
const BLANK = '(?:[àa] (?:pr[ée]ciser|compl[ée]ter|renseigner)|non (?:pr[ée]cis|renseign|indiqu|communiqu)[ée]+e?s?)';
const BLANK_RE = new RegExp(`(?<!\\p{L})${BLANK}(?!\\p{L})`, 'iu');
const EMPTY_LABEL_RE = /^[\s•*-]*(?:marques?|couleurs?|tailles?|états?|mati[èe]res?|composition|mod[èe]les?|coupes?|r[ée]f[ée]rences?|longueurs?|mesures?)\s*:?\s*(?:inconnue?s?|aucune?|n\/?a|null|undefined|[-–—?.…]+)?\s*\.?\s*$/iu;
const dropBlank = (s: string) => s.split('\n').map((l) => (!BLANK_RE.test(l) ? l : l.split(/(?<=[.!?])\s+/).map((x) => {
  if (!BLANK_RE.test(x)) return x;
  const kept = x.split(/\s*,\s*/).filter((part) => !BLANK_RE.test(part)).join(', ');
  return kept && !/[.!?]$/.test(kept) ? `${kept}.` : kept;
}).filter(Boolean).join(' '))).filter((l) => l.trim() && !EMPTY_LABEL_RE.test(l)).join('\n').trim();
// L'IA ne connaît pas l'état : une phrase qui l'affirme est retirée.
const STATE_RE = /(?<!\p{L})(?:neuf|neufs|neuve|neuves|états?|étiquettes?|d['’]occasion|jamais (?:été )?port[ée]e?s?|(?:peu|déjà) port[ée]e?s?)(?!\p{L})/iu;
const dropState = (s: string) => s.split('\n').map((l) => l.split(/(?<=[.!?])\s+/).filter((x) => !STATE_RE.test(x)).join(' ')).join('\n').trim();

/** Retire le nom d'une ligne Shein. « Petite » ou « Basics » sont aussi des mots ordinaires : ils ne partent qu'après « marque ». */
const dropLine = (s: string, x: ListingInput) => {
  if (!x.line || x.line === 'SHEIN') return s;
  const w = x.line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const out = s.replace(new RegExp(`,?\\s*(?:de (?:la )?)?(?:marque|ligne)\\s*:?\\s*${w}(?!\\p{L})`, 'giu'), '');
  if (['petite', 'basics', 'curve', 'tall', 'belle', 'unity', 'maternity'].includes(fold(x.line)) || fold(x.article).includes(fold(x.line))) return out;
  return out.replace(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'giu'), '').replace(/[ \t]{2,}/g, ' ').replace(/ ([,.;])/g, '$1').trim();
};

/** Dernier filtre, sur ce que l'IA a écrit. */
export function safeAd(ad: Ad, x: ListingInput): Ad {
  const net = (s: string) => dropLine(scrub(s, x.seller, `${x.brand} ${x.article}`), x);
  const keywords = Array.from(new Set(ad.keywords.filter((k) => !STATE_RE.test(k)).map((k) => net(k).toLowerCase()).filter((k) => k.length > 1 || k === x.size.toLowerCase())));
  const title = STATE_RE.test(ad.title) ? '' : cut(net(ad.title), 80);
  return { title: title || plainTitle(x), description: dropBlank(net(dropState(dropContactSentences(dropBlank(ad.description))))) || (x.article && `${x.article}.`), keywords: keywords.slice(0, 12) };
}

/** Mots qui ouvrent un détail à part entière : « manches bouffantes », jamais « robe manches » puis « robe bouffantes ». */
const DETAIL = /^(?:manches?|cols?|dos|bretelles?|maille|boutons?|poignets?|coupe|ourlet|nœud|ceinture|encolure|épaules?|décolleté)$/;

/** Ce que tape un acheteur : « robe », « robe midi », « robe rouge », « dos nu »… au lieu de mots isolés. */
export function searchTerms(x: ListingInput): string[] {
  if (guessCategory(x.article) === 'Autre') return [x.brand, x.color].filter(Boolean).map((k) => k.toLowerCase());
  const text = x.article.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}'’\s,-]/gu, ' ');
  const type = text.trim().split(/[\s,]+/)[0];
  const terms = [type];
  // Morceaux séparés par une virgule ou un petit mot ; ce petit mot est gardé devant un mot seul (« en satin », « à volants »).
  const parts = text.trim().slice(type.length).split(/,|\s(?=(?:à|et|en|avec|sans|pour|au|aux)\s)/).map((p) => p.trim()).filter(Boolean);
  parts.forEach((part, i) => {
    const words = part.split(/\s+/), prep = /^(?:à|et|en|avec|sans|pour|au|aux)$/.test(words[0]) ? words.shift()! : '';
    if (!words.length || /^(?:couleur|très|taille$)/.test(words[0]) && words.length < 3 && words[0] !== 'taille') return;
    if (i === 0 && !prep) { if (/^(?:de|d['’])/.test(words[0])) terms.push(`${type} ${words.join(' ')}`); else for (let k = 0; k < Math.min(words.length, 6); k++) terms.push(DETAIL.test(words[k]) && words[k + 1] ? `${words[k]} ${words[++k]}` : `${type} ${words[k]}`); }
    else if (words.length > 1) terms.push(words.slice(0, 3).join(' '));
    else terms.push([type, prep === 'et' || prep === 'pour' ? '' : prep, words[0]].filter(Boolean).join(' '));
  });
  if (x.color && !colorSaid(x)) terms.push(`${type} ${x.color.toLowerCase()}`);
  return [x.brand.toLowerCase(), ...terms, x.size && `${type} taille ${x.size.toLowerCase()}`].filter(Boolean) as string[];
}

/** Annonce sans IA (mode démo) : uniquement ce qui est noté sur l'article, chaque information une seule fois. */
export function plainAd(x: ListingInput): Ad {
  const description = [
    x.article && `${x.article}.`,
    x.brand && `Marque : ${x.brand}`,
    x.color && !colorSaid(x) && `Couleur : ${x.color.toLowerCase()}`,
    x.size && `Taille : ${x.size}`,
  ].filter(Boolean).join('\n');
  return safeAd({ title: plainTitle(x), description, keywords: searchTerms(x) }, x);
}
