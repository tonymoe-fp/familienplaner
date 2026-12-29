// Familienplaner – Kalendertermine ausblenden, die die Familie nicht betreffen
// Antippen eines Termins aus Familien-, Schulkalender, Feiertagen oder Kita → "Nur diesen" oder "Alle mit diesem Titel".
// Ausgeblendete Kita-Termine verschwinden nur aus den Terminlisten; der Tagesplan zeigt "Kita zu" weiterhin.
// (Ausflüge werden in ihrem eigenen Editor gelöscht, Geburtstage kommen aus "Familie".)
// Gespeichert in Supabase (Tabelle termine_ausgeblendet), gilt auf allen Geräten
// und auch für die Abend-Vorschau. Wieder einblenden: in den Einstellungen.
// Benutzt Helfer aus app.js (el, db, speichere, mitZeitlimit, zeigeHinweis, termine, zeichneTermine)

var ausgeblendeteTermine = [];            // [{ id, quelle, titel, datum (null = alle mit diesem Titel) }]
var terminZumAusblenden = null;

function titelSchluessel(titel) {
  return (titel || '').trim().toLowerCase();
}

function istAusgeblendet(t) {
  if (!ausblendbar(t)) return false;
  var titel = titelSchluessel(t.titel);
  var tag = t.start.slice(0, 10);
  return ausgeblendeteTermine.some(function (a) {
    return a.quelle === t.quelle && titelSchluessel(a.titel) === titel && (!a.datum || a.datum === tag);
  });
}

function ohneAusgeblendete(liste) {
  if (!ausgeblendeteTermine.length) return liste;
  return liste.filter(function (t) { return !istAusgeblendet(t); });
}

// Diese Termine lassen sich antippen (wird von app.js und woche.js aufgerufen)
var AUSBLEND_QUELLEN = { familie: 'Familienkalender', schule: 'Schulkalender', feiertag: 'Feiertag', kita: 'Kita-Kalender' };
function ausblendbar(t) {
  return !t.ausflug && AUSBLEND_QUELLEN.hasOwnProperty(t.quelle);
}

// =====================================================================
// Laden
// =====================================================================

function ladeAusgeblendeteAusSpeicher() {
  try {
    var g = JSON.parse(localStorage.getItem('ausgeblendet-cache') || 'null');
    if (g) ausgeblendeteTermine = g;
  } catch (_) { /* egal */ }
}

async function ladeAusgeblendete() {
  try {
    var r = await mitZeitlimit(db.from('termine_ausgeblendet').select('*').order('erstellt_am', { ascending: false }));
    if (r.error) throw r.error;
    ausgeblendeteTermine = r.data;
    try { localStorage.setItem('ausgeblendet-cache', JSON.stringify(ausgeblendeteTermine)); } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der ausgeblendeten Termine:', fehler);
  }
  zeichneTermine();
  if (!el('einstellungen').hidden) zeichneAusgeblendete();
}

// =====================================================================
// Fenster: Termin ausblenden
// =====================================================================

function gleicheTermineAnzahl(t) {
  var titel = titelSchluessel(t.titel);
  var tage = {};
  var alle = termine.concat(typeof kitaTermine === 'function' ? kitaTermine(true) : []);
  alle.forEach(function (x) {
    if (x.quelle === t.quelle && titelSchluessel(x.titel) === titel) tage[x.start.slice(0, 10)] = true;
  });
  return Object.keys(tage).length;
}

function oeffneTerminAusblenden(t) {
  terminZumAusblenden = t;
  el('ausblenden-titel').textContent = t.titel;
  var tag = textZuDatum(t.start);
  el('ausblenden-wann').textContent = tagLangText(tag) + (t.ganztags ? ' · ganztägig' : ' · ' + t.start.slice(11, 16) + ' Uhr') + ' · ' + AUSBLEND_QUELLEN[t.quelle];
  el('ausblenden-icloud').hidden = t.quelle !== 'familie';
  var anzahl = gleicheTermineAnzahl(t);
  var alle = el('ausblenden-alle');
  alle.hidden = anzahl < 2;
  alle.textContent = 'Alle ' + anzahl + ' Termine mit diesem Titel ausblenden (auch künftige)';
  zeigeHinweis('', 'info', 'ausblenden-hinweis');
  el('termin-ausblenden').hidden = false;
}

function tagLangText(d) {
  var tage = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  return tage[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
}

async function terminAusblenden(alleMitTitel) {
  var t = terminZumAusblenden;
  if (!t) return;
  var daten = { quelle: t.quelle, titel: t.titel.slice(0, 200), datum: alleMitTitel ? null : t.start.slice(0, 10) };
  var geklappt = await speichere(function () { return db.from('termine_ausgeblendet').insert(daten); });
  if (!geklappt) { zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'ausblenden-hinweis'); return; }
  el('termin-ausblenden').hidden = true;
  terminZumAusblenden = null;
  await ladeAusgeblendete();
}

// =====================================================================
// Einstellungen: ausgeblendete Termine wieder einblenden
// =====================================================================

function zeichneAusgeblendete() {
  var liste = el('ausgeblendet-liste');
  if (!liste) return;
  liste.innerHTML = '';
  el('ausgeblendet-leer').hidden = ausgeblendeteTermine.length > 0;
  ausgeblendeteTermine.forEach(function (a) {
    var zeile = document.createElement('div');
    zeile.className = 'ausgeblendet-zeile';
    var text = document.createElement('span');
    text.className = 'ausgeblendet-text';
    var wann = '';
    if (a.datum) {
      var d = textZuTag(a.datum);
      wann = ' · ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
    } else {
      wann = ' · alle';
    }
    text.textContent = a.titel + wann + (a.quelle !== 'schule' && AUSBLEND_QUELLEN[a.quelle] ? ' · ' + AUSBLEND_QUELLEN[a.quelle] : '');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'knopf-leise';
    knopf.textContent = 'Einblenden';
    knopf.addEventListener('click', async function () {
      var geklappt = await speichere(function () { return db.from('termine_ausgeblendet').delete().eq('id', a.id); });
      if (geklappt) ladeAusgeblendete();
    });
    zeile.appendChild(text);
    zeile.appendChild(knopf);
    liste.appendChild(zeile);
  });
}

function richteAusblendenEin() {
  ladeAusgeblendeteAusSpeicher();
  el('ausblenden-nur-dieser').addEventListener('click', function () { terminAusblenden(false); });
  el('ausblenden-alle').addEventListener('click', function () { terminAusblenden(true); });
  el('ausblenden-abbrechen').addEventListener('click', function () { el('termin-ausblenden').hidden = true; });
  el('einstellungen-oeffnen').addEventListener('click', zeichneAusgeblendete);
}
