// Familienplaner – häufige Artikel per Fingertipp (Schritt A3)
// Die App zählt mit, was wie oft auf die Einkaufsliste kommt, und zeigt
// die häufigsten Artikel als Knöpfe unter dem Eingabefeld.
// Benutzt Helfer aus app.js: el, db, speichere, mitZeitlimit, eintragen, einkaufListe

var artikel = [];                // [{ schluessel, name, anzahl, zuletzt, ausgeblendet }]
var haeufigBearbeiten = false;
var HAEUFIG_ANZAHL = 8;          // so viele Knöpfe höchstens

async function ladeArtikel() {
  try {
    var ergebnis = await mitZeitlimit(
      db.from('artikel').select('*').eq('ausgeblendet', false)
        .order('anzahl', { ascending: false })
        .order('zuletzt', { ascending: false })
        .limit(40)
    );
    if (ergebnis.error) throw ergebnis.error;
    artikel = ergebnis.data;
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
      else eintragen(a.name, false);
    });
    box.appendChild(knopf);
  });

}
