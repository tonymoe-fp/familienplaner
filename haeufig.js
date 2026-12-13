// Familienplaner – häufige Artikel per Fingertipp (Schritt A3)
// Die App zählt mit, was wie oft auf die Einkaufsliste kommt, und zeigt
// die häufigsten Artikel als Knöpfe unter dem Eingabefeld.
// Benutzt Helfer aus app.js: el, db, speichere, mitZeitlimit, eintragen, einkaufListe

var artikel = [];                // [{ schluessel, name, anzahl, zuletzt, ausgeblendet }] – für die Schnellauswahl
var artikelAlle = [];            // alles, was je eingekauft wurde – für die Auto-Vervollständigung
var VORSCHLAEGE_ANZAHL = 5;
var haeufigBearbeiten = false;
var HAEUFIG_ANZAHL = 8;          // so viele Knöpfe höchstens

async function ladeArtikel() {
  try {
    var ergebnis = await mitZeitlimit(
      db.from('artikel').select('*')
        .order('anzahl', { ascending: false })
        .order('zuletzt', { ascending: false })
        .limit(500)
    );
    if (ergebnis.error) throw ergebnis.error;
    artikelAlle = ergebnis.data;
    artikel = artikelAlle.filter(function (a) { return !a.ausgeblendet; }).slice(0, 40);
  } catch (fehler) {
    console.log('Fehler beim Laden der häufigen Artikel:', fehler);
  }
  zeichneHaeufig();
}

// Zählt einen Artikel hoch (oder legt ihn neu an) – über eine Datenbank-Funktion
function artikelMerken(text) {
  return speichere(function () {
    return db.rpc('artikel_merken', { p_name: text });
  });
}

async function artikelAusblenden(eintrag) {
  var geklappt = await speichere(function () {
    return db.from('artikel').update({ ausgeblendet: true }).eq('schluessel', eintrag.schluessel);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler');
    return;
  }
  artikel = artikel.filter(function (a) { return a.schluessel !== eintrag.schluessel; });
  zeichneHaeufig();
}

function zeichneHaeufig() {
  var box = el('haeufig');
  if (!box) return;

  // Was schon offen auf der Liste steht, braucht keinen Knopf
  var offen = einkaufListe
    .filter(function (e) { return !e.erledigt; })
    .map(function (e) { return e.text.toLowerCase(); });
  var auswahl = artikel
    .filter(function (a) { return offen.indexOf(a.name.toLowerCase()) === -1; })
    .slice(0, HAEUFIG_ANZAHL);

  box.innerHTML = '';
  box.hidden = auswahl.length === 0 && !haeufigBearbeiten;
  if (box.hidden) return;

  // Runder Stift-Knopf vorne: schaltet zwischen Hinzufügen und Ausblenden um
  var bearbeiten = document.createElement('button');
  bearbeiten.type = 'button';
  bearbeiten.className = 'knopf-symbol' + (haeufigBearbeiten ? ' an' : '');
  bearbeiten.textContent = haeufigBearbeiten ? '✓' : '✎';
  bearbeiten.setAttribute('aria-label', haeufigBearbeiten ? 'Fertig' : 'Bearbeiten');
  bearbeiten.addEventListener('click', function () {
    haeufigBearbeiten = !haeufigBearbeiten;
    zeichneHaeufig();
  });
  box.appendChild(bearbeiten);

  auswahl.forEach(function (a) {
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'chip' + (haeufigBearbeiten ? ' chip-loeschen' : '');
    knopf.textContent = haeufigBearbeiten ? '✕  ' + a.name : '+ ' + a.name;
    knopf.addEventListener('click', function () {
      if (haeufigBearbeiten) artikelAusblenden(a);
      else eintragen(a.name, null);
    });
    box.appendChild(knopf);
  });

}

// =====================================================================
// Auto-Vervollständigung beim Tippen (Einkaufsseite und Startseite)
// =====================================================================

// Passende frühere Artikel: erst Wortanfänge ("Ba" -> Bananen, Bio-Bananen), dann enthaltene Teile
function vorschlaegeFuer(text) {
  var suche = text.trim().toLowerCase();
  if (suche.length < 2) return [];
  var offen = einkaufListe
    .filter(function (e) { return !e.erledigt; })
    .map(function (e) { return e.text.toLowerCase(); });
  var anfang = [], teil = [];
  artikelAlle.forEach(function (a) {
    var name = a.name.toLowerCase();
    if (name === suche || offen.indexOf(name) !== -1) return;
    var woerter = name.split(/[\s\-]+/);
    if (name.indexOf(suche) === 0 || woerter.some(function (w) { return w.indexOf(suche) === 0; })) anfang.push(a);
    else if (name.indexOf(suche) !== -1) teil.push(a);
  });
  return anfang.concat(teil).slice(0, VORSCHLAEGE_ANZAHL);   // jeweils schon nach Häufigkeit sortiert
}

function zeigeVorschlaege(eingabe, box, hinweisZiel) {
  var treffer = vorschlaegeFuer(eingabe.value);
  box.innerHTML = '';
  box.hidden = treffer.length === 0;
  treffer.forEach(function (a) {
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'chip chip-vorschlag';
    knopf.textContent = a.name;
    // Fokus im Eingabefeld behalten (Tastatur bleibt offen)
    knopf.addEventListener('mousedown', function (e) { e.preventDefault(); });
    knopf.addEventListener('touchstart', function (e) { e.preventDefault(); knopf.click(); }, { passive: false });
    knopf.addEventListener('click', function () {
      box.hidden = true;
      box.innerHTML = '';
      eintragen(a.name, eingabe, hinweisZiel);
    });
    box.appendChild(knopf);
  });
}

function richteVorschlaegeEin(eingabeId, boxId, hinweisZiel) {
  var eingabe = el(eingabeId), box = el(boxId);
  if (!eingabe || !box) return;
  eingabe.addEventListener('input', function () { zeigeVorschlaege(eingabe, box, hinweisZiel); });
  eingabe.addEventListener('blur', function () { setTimeout(function () { box.hidden = true; }, 200); });
  eingabe.addEventListener('focus', function () { zeigeVorschlaege(eingabe, box, hinweisZiel); });
  eingabe.form && eingabe.form.addEventListener('submit', function () { box.hidden = true; });
}
