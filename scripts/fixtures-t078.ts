// T-078 : mails Shein inventés, dans tous les découpages rencontrés (verif-t078 et verif-chiffres).
export const SUBJ = 'Confirmation de votre commande';
export const FROM = 'SHEIN <noreply@sheinnotice.com>';
export const N1 = "Robe élégante et romantique pour femme, printemps/été, couleur abricot, col en V, taille cintrée, coupe trapèze";
export const N2 = "Ensemble 2 pièces femme élégant et professionnel, composé d'un Top à manches longues et d'une jupe, pour l'automne.";
export const S = ['Vendu par: ACME STYLES ECOMMERCE CO., LIMITED', 'The Mills, 4th Floor,Grand Quay, Dublin 2, D02 X0X0, Ireland', 'Contact-TEST@example.com', '+35310000000'];
export const HEAD = ['Bonjour,', 'Numéro de commande: GSO1TEST0000AB1', 'Date de paiement : 21 Déc 2026'];
export const D1 = 'SKU: sz2400000001 TAILLE: Abricot-M QTÉ: 2 Prix unitaire: 15.50€';
export const D2 = 'SKU: sz2400000002 TAILLE: Noir-L QTÉ: 1 Prix unitaire: 22.10€';
export const one = S.join(' ;');
export const A = `NOVVYNE ${N1}`, B = `Elenzga ${N2}`;
export const cut = (s: string, w: string) => s.replace(` ${w}`, `\n${w}`);

export const LAYOUTS: Record<string, string> = {
  'bloc sur une ligne, collé au nom': [...HEAD, `${one} ${A} ${D1}`, `${one} ${B} ${D2}`].join('\n'),
  'bloc sur une ligne, nom à la ligne': [...HEAD, one, A, D1, one, B, D2].join('\n'),
  'une ligne par champ': [...HEAD, ...S, A, D1, ...S, B, D2].join('\n'),
  'une ligne par champ, nom collé au téléphone': [...HEAD, ...S.slice(0, 3), `${S[3]} ${A}`, D1, ...S.slice(0, 3), `${S[3]} ${B}`, D2].join('\n'),
  'champs « ; » en début de ligne': [...HEAD, S.join('\n;'), A, D1, S.join('\n;'), B, D2].join('\n'),
  'cellules « | »': [...HEAD, `| | ${one} | ${A} | ${D1} |`, `| | ${one} | ${B} | ${D2} |`].join('\n'),
  'chaque champ dans sa cellule': [...HEAD, `| ${S.join(' | ')} | ${A} | ${D1}`, `| ${S.join(' | ')} | ${B} | ${D2}`].join('\n'),
  'un seul bloc, avant le premier article': [...HEAD, one, A, D1, B, D2].join('\n'),
  "un seul bloc, avant le numéro de commande": ['Bonjour,', ...S, ...HEAD.slice(1), A, D1, B, D2].join('\n'),
  'nom coupé sur plusieurs lignes après le bloc': [...HEAD, one, cut(cut(A, 'couleur'), 'taille'), D1, one, cut(B, 'composé'), D2].join('\n'),
  'adresse coupée sur 9 lignes': [...HEAD, 'Vendu par:', 'ACME STYLES', 'ECOMMERCE CO.,', 'LIMITED', ';The Mills,', '4th Floor,Grand Quay,', 'Dublin 2,', 'D02 X0X0, Ireland', ';Contact-TEST@example.com', ';+35310000000', A, D1, one, B, D2].join('\n'),
  'marque seule sur sa ligne': [...HEAD, one, cut(A, 'Robe'), D1, one, cut(B, 'Ensemble'), D2].join('\n'),
  'bloc entre le nom et le SKU': [...HEAD, A, one, D1, B, one, D2].join('\n'),
  'téléphone espacé, courriel en dernier': [...HEAD, `${S[0]} ;${S[1]} ;+353 1 000 0000 ;${S[2]} ${A}`, D1, `${S[0]} ;+353 1 000 0000 ${B}`, D2].join('\n'),
  'sans coordonnées, adresse puis nom': [...HEAD, `${S[0]} ;${S[1]} ${A}`, D1, `${S[0]} ;${S[1]}`, B, D2].join('\n'),
  'sans coordonnées, société seule': [...HEAD, S[0], A, D1, `${S[0]} ${B}`, D2].join('\n'),
  'sans bloc vendeur (ancien format)': [...HEAD, A, D1, B, D2].join('\n'),
};
