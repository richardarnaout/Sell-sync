/**
 * T-078 : lecture du NOM d'un article (sans base ni réseau).
 * - bloc vendeur Shein (« Vendu par: … Contact-… +353… ») retiré du nom ;
 * - marque en tête reconnue même si elle est inconnue (« NOVVYNE Robe… »), sans prendre « Robe » pour une marque ;
 * - catégorie déduite du premier vêtement nommé.
 */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").toLowerCase();

// ── Vocabulaire ──
/** Vêtements et accessoires (sans accent, singulier) → catégorie de l'appli. */
const NOUNS: Record<string, string> = {};
const add = (cat: string, words: string) => words.split(' ').forEach((w) => { NOUNS[w] = cat; });
add('Robes', 'robe robette ensemble combinaison combishort combi-short dress jumpsuit tailleur nuisette');
add('Bas', 'jupe jupette jupe-short jean pantalon short bermuda legging jogging cargo collant skirt pants trousers');
add('Manteaux', 'manteau veste blazer blouson doudoune trench trench-coat parka cape cape-manteau imper impermeable jacket coat surchemise');
add('Hauts', 'top haut chemise chemisier pull pullover t-shirt tee-shirt tshirt tee blouse tunique gilet cardigan debardeur body bustier caraco sweat sweat-shirt sweatshirt hoodie polo bralette corset crop-top sous-pull');
add('Chaussures', 'basket bottine botte sandale escarpin chaussure mocassin ballerine sneaker mule talon');
add('Accessoires', 'sac ceinture collier bijou bijoux bonnet echarpe foulard chapeau casquette lunettes gant boucle bracelet bague sacoche pochette chale');
add('Sport', 'brassiere');

const singular = (w: string) => (NOUNS[w] ? w : w.replace(/[sx]$/, ''));
/** Catégorie du mot s'il nomme un vêtement (« robes », « Robe-pull », « T-SHIRT »), sinon ''. */
function nounCategory(word: string): string {
  const w = fold(word).replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '').replace(/^[dl]'/, '');
  return NOUNS[singular(w)] ?? NOUNS[singular(w.split('-')[0])] ?? NOUNS[singular(w.replace(/^mini-?/, ''))] ?? '';
}

/** Mots courants d'un titre qui ne sont jamais une marque. */
const COMMON = new Set((
  'femme femmes homme hommes fille filles enfant dame dames mode style tenue vetement vetements lingerie maillot lot set piece pieces kit '
  + 'petit petite petits petites grand grande grandes long longue longs longues court courte courts courtes nouveau nouvelle nouveaute nouveautes '
  + 'beau belle joli jolie sexy chic vintage retro boheme boho casual classique moderne simple basique doux douce chaud chaude epais epaisse leger legere '
  + 'fin fine ample large slim oversize mini midi maxi plus taille col manche manches coupe dos encolure motif imprime fleuri fleurie uni unie sans avec pour en a de du des '
  + 'le la les un une et ou sur ras printemps ete automne hiver saison noel soiree fete mariage bureau plage vacances quotidien ville sport yoga '
  + 'noir noire blanc blanche gris grise rouge bleu bleue vert verte rose jaune orange violet violette marron beige camel kaki creme bordeaux abricot ecru marine multicolore '
  + 'coton laine lin satin velours cuir daim denim dentelle maille tricot soie mousseline tulle polyester fourrure peluche sherpa matelasse '
  + 'haute high low neuf neuve promo offre style elegant elegante decontracte plissee fendue ajuste ajustee cintre cintree droit droite evase evasee croise croisee '
  + 'couleur solide confortable tendance feminin feminine asymetrique article produit vendu size xs s m l xl xxl new fashion women'
).split(' '));

/** Mot de tous les jours (vêtement, couleur, adjectif…) : jamais retiré d'une annonce à cause du bloc vendeur. */
export const isOrdinaryWord = (w: string) => nounCategory(w) !== '' || COMMON.has(fold(w)) || COMMON.has(fold(w).replace(/s$/, ''));

const bare = (w: string) => w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '');
/** Mot qui a l'allure d'une marque : capitale initiale, inconnu du vocabulaire, sans allure d'adjectif français. */
function brandLike(word: string): boolean {
  const w = bare(word);
  if (w !== word || !/^\p{Lu}[\p{L}\d&.'’-]+$/u.test(w) || !/\p{L}{2}/u.test(w)) return false;
  const f = fold(w);
  if (nounCategory(w) || COMMON.has(f) || COMMON.has(f.replace(/s$/, '')) || /^[dl]['’]/i.test(w)) return false;
  const caps = w === w.toUpperCase();
  if (!caps && (/[^\u0000-\u007f]/.test(w) || /(?:ique|eux|euse|ante|ente|elle|able|ible|ee)s?$/.test(f) && !/[bcdfghjklmnpqrstvwxz]ee$/.test(f))) return false;
  return true;
}

/** Nombre de mots de marque en tête (0 à 2) : suivis d'un mot courant, avec un vêtement nommé dans les 4 mots suivants. */
function brandWords(words: string[]): number {
  let n = 0;
  while (n < 2 && words[n] && brandLike(words[n])) n++;
  // « EMERY ROSE Robe » : second mot de la marque qui est aussi un mot courant, en capitales comme le premier.
  const caps = (w?: string) => !!w && /^[A-Z]{3,}$/.test(w);
  if (n === 1 && caps(words[0]) && caps(words[1]) && !nounCategory(words[1]) && !caps(words[2])) n = 2;
  if (!n || !words[n]) return 0;
  if (words[n] && brandLike(words[n])) return 0; // trois mots inconnus d'affilée : on ne devine pas
  return words.slice(n, n + 4).some((w) => nounCategory(w)) ? n : 0;
}

/** Marques/séries Shein connues (T-039.2) : reconnues même sans vêtement derrière. Les autres le sont par leur place (T-078). */
export const KNOWN_MODELS = ['Firerie', 'Elengza', 'Rafferiza', 'Unadoll', 'Modely', 'Frenchy', 'Aloruh', 'Silquee'];

/** Lignes de Shein vues sans leur préfixe : ce ne sont pas des marques. Tout ce qui est noté « SHEIN X » en est une aussi. */
const SHEIN_LINES = ['Privé', 'EZwear', 'BAE', 'Frenchy', 'Petite', 'Basics', 'SXY', 'Curve', 'Modely', 'LUNE', 'Tall', 'MOD', 'Clasi', 'Essnce', 'ICON', 'VCAY', 'Unity', 'Holidaya', 'Belle', 'Maternity'];
/** « SHEIN Privé » → « Privé », « Frenchy » → « Frenchy », « SHEIN » → « SHEIN », « NOVVYNE » ou '' → ''. */
export function sheinLine(model: string): string {
  const m = model.trim(), sub = m.replace(/^shein\b\s*/i, '');
  if (sub !== m) return sub || 'SHEIN';
  return SHEIN_LINES.find((l) => fold(l) === fold(m)) ?? '';
}

/** « SHEIN EZwear Manteau… » → « SHEIN EZwear » ; « Firerie Robe… » → « Firerie » ; « NOVVYNE Robe… » → « NOVVYNE » ; « Robe… » → ''. */
export function splitModel(name: string): { model: string; article: string } {
  const words = name.trim().split(/\s+/);
  const shein = words[0]?.toUpperCase() === 'SHEIN';
  const at = shein ? 1 : 0;
  const rest = (n: number) => words.slice(at + n).join(' ');
  const known = words.length > at + 1 ? KNOWN_MODELS.find((k) => k.toLowerCase() === words[at].toLowerCase()) : undefined;
  if (known) return { model: known, article: rest(1) };
  if (shein && words.length > 2) {
    const sub = words[1];
    const isCommon = !!nounCategory(sub) || (COMMON.has(fold(sub)) && sub !== sub.toUpperCase());
    // Sous-marque : casse mixte ou capitales (EZwear, PETITE, LUNE…), ou marque inconnue suivie d'un vêtement.
    if (!isCommon && (/^[A-Z0-9]{2,}$/.test(sub) || /^[A-Za-z]+[A-Z][a-z]*$/.test(sub))) return { model: `SHEIN ${sub}`, article: rest(1) };
    const n = brandWords(words.slice(1));
    return n ? { model: `SHEIN ${words.slice(1, 1 + n).join(' ')}`, article: rest(n) } : { model: 'SHEIN', article: rest(0) };
  }
  const n = brandWords(words);
  return n ? { model: words.slice(0, n).join(' '), article: rest(n) } : { model: '', article: name };
}

/** Un vêtement précédé d'un de ces mots est un détail (« col chemise », « avec ceinture »), pas l'article. */
const DETAIL_BEFORE = new Set(['col', 'facon', 'style', 'avec', 'sans', 'a', 'type', 'effet', 'sous', 'et', 'taille', 'pour', 'son', 'sa']);

/** Catégorie du premier vêtement nommé ; « Autre » si le nom n'en contient aucun (nom tronqué : on n'invente pas). */
export function guessCategory(article: string): string {
  const words = article.split(/[\s,;:/()|—«»"]+/).filter(Boolean);
  const f = words.map(fold);
  const at = words.findIndex((w, i) => nounCategory(w) !== '' && !DETAIL_BEFORE.has(f[i - 1] ?? ''));
  if (f.some((w) => /^(?:yoga|fitness|running)$/.test(w)) || f.some((w, i) => w === 'sport' && (f[i - 1] === 'de' || i === 0))) return 'Sport';
  return at < 0 ? 'Autre' : nounCategory(words[at]);
}

/** Catégorie dans une phrase. « 4 ventes, bas » se lisait « prix bas » : la catégorie Bas y devient « jupes et pantalons ». */
export const categoryText = (cat: string): string => (fold(cat) === 'bas' ? 'jupes et pantalons' : cat.toLowerCase());

// ── Bloc vendeur ──
/** Posé à la place du bloc vendeur dans le texte du mail : un nom ne remonte jamais au-dessus. */
export const SELLER_MARK = '\u0002';
const EMAIL = "(?:Contact\\s*[-:]?\\s*)?[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+(?:\\s*<[^>\\n]*>)?";
const PHONE = "\\+\\d{8,15}(?!\\d)|\\+\\d{1,4}(?:[ .()-]{1,2}\\d{1,5}(?!\\d|\\s*pi[eè]ces)){2,6}";
export const CONTACT_RE = new RegExp(`${EMAIL}|${PHONE}`, 'gi');
const SELLER_RE = /(?:\bvendue?s?(?:\s+et\s+exp[eé]di[eé]e?s?)?\s+par\s*:|\bvendeur\s*:|\bsold\s+by\s*:|(?:^|[\n|]\s*)vendu\s+par\s(?!\d|lot))/gi;
/** Fin certaine du bloc : la fiche de l'article, un prix, ou l'en-tête de la commande. */
const STOP_RE = /SKU\s*:|TAILLE\s*:|QT[ÉEée]\s*:|Prix unitaire\s*:|\d\s*€|€\s*\d|num[eé]ro de commande|date de (?:paiement|commande)|(?:sous-)?total\s*:/i;
/** Mots d'une raison sociale ou d'une adresse, jamais une marque. */
const COMPANY = new Set('ltd limited co inc llc gmbh sarl sas bv company ecommerce ireland irlande france china chine hong kong singapore dublin paris germany allemagne'.split(' '));

/** Position du nom dans un texte sans coordonnées : premier vêtement nommé, marque et adjectifs qui le précèdent compris. */
function nameStart(text: string): number {
  const toks = Array.from(text.matchAll(/[^\s|]+/g)).map((m) => ({ w: m[0], i: m.index ?? 0 }));
  const noun = toks.findIndex((t) => nounCategory(t.w) !== '');
  if (noun < 0) return -1;
  let at = noun;
  while (at > 0) {
    const w = toks[at - 1].w;
    const f = fold(bare(w));
    if (bare(w) !== w || COMPANY.has(f)) break;
    if (COMMON.has(f)) { at--; continue; }
    if (brandLike(w)) at--;
    break;
  }
  return toks[at].i;
}

/** Longueur du bloc vendeur au début de `text` (juste après « Vendu par: »). */
function sellerLength(text: string): number {
  let end = 0;
  for (const m of text.matchAll(CONTACT_RE)) end = (m.index ?? 0) + m[0].length;
  const tail = text.slice(end);
  if (end && !/^[\s|]*;/.test(tail)) return end;
  // Pas de coordonnées (ou encore une adresse derrière) : le nom commence au premier vêtement, sinon après le dernier « ; ».
  const start = nameStart(tail);
  if (start >= 0) return end + start;
  const semi = tail.lastIndexOf(';');
  if (semi >= 0) return end + semi + 1;
  if (end) return end;
  const nl = text.replace(/^[\s|]+/, '').indexOf('\n');
  return nl < 0 ? text.length : text.length - text.replace(/^[\s|]+/, '').length + nl;
}

/** Retire les blocs « Vendu par: … » d'un texte de mail ; chacun devient une ligne SELLER_MARK. */
export function stripSellerBlocks(text: string): string {
  let out = '';
  let rest = text;
  for (;;) {
    SELLER_RE.lastIndex = 0;
    const m = SELLER_RE.exec(rest);
    if (!m) return out + rest;
    const from = m.index + m[0].length;
    const stop = rest.slice(from).search(STOP_RE);
    const seg = stop < 0 ? rest.slice(from) : rest.slice(from, from + stop);
    out += `${rest.slice(0, m.index)}\n${SELLER_MARK}\n`;
    rest = rest.slice(from + sellerLength(seg));
  }
}

/** Nom débarrassé d'un bloc vendeur, entier ou coupé (« …Ireland ;Contact-x@y.com ;+353… NOVVYNE Robe »). Inchangé sinon. */
export function cleanName(name: string): string {
  let n = name;
  SELLER_RE.lastIndex = 0;
  if (SELLER_RE.test(n)) n = stripSellerBlocks(n).split(SELLER_MARK).join(' ');
  let end = 0;
  for (const m of n.matchAll(CONTACT_RE)) end = (m.index ?? 0) + m[0].length;
  if (end) n = n.slice(end).replace(/^[\s;,|]+/, '') || n.slice(0, end).replace(CONTACT_RE, '');
  return n === name ? name : n.replace(/\s+/g, ' ').replace(/^[\s;,|—-]+|[\s;|]+$/g, '');
}

/** Nom et modèle propres d'un achat déjà enregistré (le modèle déjà saisi est gardé). */
export function cleanArticle(p: { model: string; article: string }): { model: string; article: string } {
  const article = cleanName(p.article);
  if (p.model) return { model: p.model, article };
  return splitModel(article);
}
