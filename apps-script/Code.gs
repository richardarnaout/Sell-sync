/**
 * SellSync — import automatique des commandes Shein vers l'onglet Stock.
 * Depuis le 20/11/2026 : Shein seulement ; les prix de vente sont saisis à la main dans SellSync.
 * À coller dans https://script.google.com (nouveau projet), CONNECTÉ AU GMAIL qui achète sur Shein.
 * Seules les lignes CONFIG sont à remplir.
 *
 * Fonctionnement : toutes les 15 min, cherche les mails sans libellé « SellSync » :
 *  - Shein « Confirmation de votre commande » → un article par unité dans l'onglet Stock.
 * Rattrapage : lancer UNE fois rattraperShein() pour les commandes depuis le 30/10/2026.
 * Chaque mail est envoyé au webhook SellSync, puis le fil reçoit le libellé « SellSync »
 * (=> jamais renvoyé). En cas d'erreur, pas de libellé : nouvel essai 15 min plus tard.
 */

// ── CONFIG (à remplir) ──
var WEBHOOK_URL = 'https://VOTRE-APP.vercel.app/api/import/mail';
var IMPORT_SECRET = 'COLLER_ICI_LA_VALEUR_IMPORT_SECRET';
var IMPORTER_SHEIN = true; // laisser true : c'est le Gmail du compte qui achète sur Shein

// ── Réglages ──
var LABEL_NAME = 'SellSync';
var WINDOW = ' -label:' + LABEL_NAME + ' newer_than:30d';
var SEARCHES = [
  // Mails Vinted plus cherchés depuis le 20/11/2026 (le serveur les ignorerait de toute façon).
  // Sujet volontairement large (« Confirmation de votre / ta commande … ») : le tri fin est fait par correspond().
  { kind: 'shein', query: 'from:(sheinnotice.com OR shein.com) subject:confirmation subject:commande' + WINDOW },
];
var MAX_THREADS = 30; // par recherche et par passage
var DEPUIS = null;     // date minimale des mails (utilisée seulement par rattraperShein)

/**
 * À lancer UNE fois à la main : renvoie TOUS les mails de commande Shein reçus depuis le
 * 30/10/2026, même ceux qui ont déjà le libellé « SellSync ». Sans risque de doublon :
 * le serveur ignore un article déjà en stock (même commande + SKU + n° d'unité).
 * Les prix de vente restent à saisir à la main dans SellSync.
 */
function rattraperShein() {
  if (!IMPORTER_SHEIN) throw new Error('Mets IMPORTER_SHEIN = true (Gmail du compte qui achète sur Shein) puis relance.');
  DEPUIS = new Date(2026, 9, 30); // 30 octobre 2026, 00:00 heure du script
  MAX_THREADS = 500;
  SEARCHES = [{ kind: 'shein', query: 'from:(sheinnotice.com OR shein.com) subject:confirmation subject:commande after:2026/10/29' }];
  importerVentes();
}

/** À lancer UNE fois à la main : autorise le script et crée le déclencheur de 15 min. */
function installer() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'importerVentes') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('importerVentes').timeBased().everyMinutes(15).create();
  importerVentes(); // premier passage tout de suite
}

/**
 * HTML envoyé pour les photos (limite serveur : 400 000 caractères). Un mail plus long était coupé et les photos des
 * articles, placées après la coupure, perdues (T-042). Dans ce cas seulement, on n'envoie que les balises <img> et les
 * images Shein en « url(…) » : c'est tout ce que le serveur lit. Mail normal : HTML complet, comme avant.
 */
function htmlPourPhotos(html) {
  if (html.length <= 400000) return html;
  var bouts = html.match(/<img\b[^>]*>|url\([^)]*ltwebstatic[^)]*\)/gi) || [];
  console.log('SellSync : HTML Shein de ' + html.length + ' caractères, ' + bouts.length + ' image(s) gardée(s).');
  return bouts.join('\n').slice(0, 400000);
}

/** Le message correspond-il à la recherche ? (évite d'envoyer les autres mails du fil) */
function correspond(kind, subject, body) {
  var t = subject + '\n' + body;
  if (kind === 'finalise') return /finalis/i.test(t);
  if (kind === 'vendu') return /s['’]est vendu|a été vendu/i.test(t) && !/finalis/i.test(t);
  // Sans exiger « SKU: » : un format inattendu arrive au serveur, qui le note dans « Mails à vérifier ».
  if (kind === 'shein') return /confirmation de (votre|ta) commande/i.test(t);
  return false;
}

/** Appelée par le déclencheur. (Nom gardé pour les déclencheurs déjà installés.) */
function importerVentes() {
  var label = GmailApp.getUserLabelByName(LABEL_NAME) || GmailApp.createLabel(LABEL_NAME);
  var account = Session.getActiveUser().getEmail();
  var tz = Session.getScriptTimeZone() || 'Europe/Paris';
  var bilan = { fils: 0, envoyes: 0, erreurs: 0 };

  SEARCHES.forEach(function (s) {
    if (s.kind === 'shein' && !IMPORTER_SHEIN) {
      console.log('SellSync : recherche Shein désactivée (IMPORTER_SHEIN = false).');
      return;
    }
    var threads = GmailApp.search(s.query, 0, MAX_THREADS);
    console.log('SellSync : recherche « ' + s.kind + ' » → ' + threads.length + ' fil(s).');
    bilan.fils += threads.length;
    threads.forEach(function (thread) {
      var okThread = true;
      thread.getMessages().forEach(function (msg) {
        if (DEPUIS && msg.getDate() < DEPUIS) return;
        var subject = msg.getSubject() || '';
        var body = msg.getPlainBody() || '';
        if (!correspond(s.kind, subject, body)) {
          if (s.kind === 'shein') console.log('SellSync : mail Shein écarté (sujet différent) : « ' + subject + ' »');
          return;
        }
        var payload = {
          account: account,
          messageId: msg.getId(),
          subject: subject,
          from: msg.getFrom() || '',
          hint: s.kind, // le serveur note en « à vérifier » un mail Shein qu'il ne reconnaît pas
          body: body.slice(0, 50000),
          receivedDate: Utilities.formatDate(msg.getDate(), tz, 'yyyy-MM-dd'),
        };
        if (s.kind === 'shein') payload.html = htmlPourPhotos(msg.getBody() || ''); // photos des articles
        var res = UrlFetchApp.fetch(WEBHOOK_URL, {
          method: 'post',
          contentType: 'application/json',
          headers: { 'x-import-secret': IMPORT_SECRET },
          muteHttpExceptions: true,
          payload: JSON.stringify(payload),
        });
        var code = res.getResponseCode();
        if (code === 200) {
          bilan.envoyes++;
        } else {
          okThread = false;
          bilan.erreurs++;
          console.warn('SellSync ' + code + ' pour « ' + subject + ' » : ' + res.getContentText().slice(0, 300));
        }
      });
      if (okThread) thread.addLabel(label);
    });
  });
  console.log('SellSync : ' + bilan.fils + ' fil(s), ' + bilan.envoyes + ' envoyé(s), ' + bilan.erreurs + ' erreur(s).');
}
