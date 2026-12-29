// Familienplaner – Dashboard "Heute" und Navigation zwischen den Seiten
// Benutzt Daten und Helfer aus app.js, aufgaben.js, essen.js, personen.js

var aktuelleSeite = 'heute';
var rueckkehrTimer = null;
var HEUTE_MAX_AUFGABEN = 5;

// Auf großen Bildschirmen (Küchen-iPad) kehrt die App nach 60 Sekunden
// ohne Bedienung zur Startseite zurück – auf dem iPhone nicht.
function automatischZurueck() {
  return Math.max(window.screen.width, window.screen.height) >= 1000;
}

// =====================================================================
// Navigation
// =====================================================================

function zeigeSeite(name) {
  aktuelleSeite = name;
  if (name !== 'aufgaben' && typeof aufgabenFilter !== 'undefined' && aufgabenFilter) {
    aufgabenFilter = null;              // Personen-Filter gilt nur, solange man auf der Aufgaben-Seite ist
    zeichneAufgaben();
  }
  Array.prototype.forEach.call(document.querySelectorAll('.seite'), function (s) {
    s.hidden = s.getAttribute('data-seite') !== name;
  });
  Array.prototype.forEach.call(document.querySelectorAll('.nav-knopf'), function (k) {
    var aktiv = k.getAttribute('data-ziel') === name;
    k.classList.toggle('aktiv', aktiv);
    if (aktiv) k.setAttribute('aria-current', 'page');
    else k.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  if (name === 'tagesplan') zeichneTagesplan();
  if (name === 'sterne' && typeof zeichneSterne === 'function') zeichneSterne();       // Spaltenbreite erst bei sichtbarer Seite messbar
  if (name === 'heute') { heuteTermineOffen = false; heuteTermine(); heuteAufgaben(); }   // einpassen, auf dem Handy zugeklappt
  if (name === 'tipps' && typeof tippsGeoeffnet === 'function') tippsGeoeffnet();
  else if (typeof tippsAbzeichen === 'function') tippsAbzeichen();
  bedienung();
}

// Jede Berührung setzt die Uhr für die automatische Rückkehr zurück
function bedienung() {
  clearTimeout(rueckkehrTimer);
  if (!automatischZurueck() || aktuelleSeite === 'heute') return;
  rueckkehrTimer = setTimeout(function () {
    // Nicht mitten in einer Eingabe zurückspringen
    var offenesFenster = document.querySelector('.overlay:not([hidden])');
    if (offenesFenster) { bedienung(); return; }
    zeigeSeite('heute');
  }, 60 * 1000);
}

function richteNavigationEin() {
  Array.prototype.forEach.call(document.querySelectorAll('[data-ziel]'), function (k) {
    k.addEventListener('click', function () { zeigeSeite(k.getAttribute('data-ziel')); });
  });
  ['touchstart', 'mousedown', 'keydown'].forEach(function (art) {
    document.addEventListener(art, bedienung, { passive: true });
  });
  el('heute-einkauf-form').addEventListener('submit', function (ereignis) {
    ereignis.preventDefault();
    eintragen(el('heute-einkauf-eingabe').value, el('heute-einkauf-eingabe'), 'heute-einkauf-hinweis');
  });
  el('heute-aufgabe-neu').addEventListener('click', function () { oeffneAufgabe(null); });
  zeigeSeite('heute');
}

// Kleines rotes/graues Zähler-Abzeichen an einem Navigationsknopf
function setzeAbzeichen(ziel, anzahl, warnung) {
  var abzeichen = document.querySelector('.nav-knopf[data-ziel="' + ziel + '"] .abzeichen');
  if (!abzeichen) return;
  abzeichen.hidden = !anzahl;
  abzeichen.textContent = anzahl;
  abzeichen.classList.toggle('abzeichen-warnung', !!warnung);
}

// =====================================================================
// Dashboard: Termine (heute + morgen)
// =====================================================================

var HEUTE_TERMINE_TAGE = 14;            // so weit schaut die Startseite höchstens voraus
var HANDY_TERMINE_MAX = 6;              // Handy: so viele Termine, bevor "weitere anzeigen" kommt
var heuteTermineOffen = false;          // Handy: Liste aufgeklappt?

function istHandy() {
  return window.innerWidth <= 700;      // gleiche Grenze wie im Stylesheet
}

// Termine auf der Startseite: heute und morgen immer, danach alle Tage mit Terminen
// (bis 14 Tage) – so viele, wie in die Karte passen. Der Rest steckt hinter "weitere Termine".
function heuteTermine() {
  setTimeout(zeichneKacheln, 0);       // Kennzahlen oben mitziehen
  var liste = el('heute-termine');
  if (!liste) return;
  liste.innerHTML = '';
  el('heute-termine-stand').textContent = el('termine-stand').textContent;
  el('heute-termine-stand').className = el('termine-stand').className;
  if (!termineStand) return;

  var jetzt = new Date();
  var heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  var alleTermine = ohneAusflugDoppel(termine).concat(geburtstagsTermine(HEUTE_TERMINE_TAGE)).concat(ausflugTermine()).concat(kitaTermine());

  var vorschau = geburtstagsVorschau();
  if (vorschau) {
    var v = document.createElement('li');
    v.className = 'vorschau';
    v.textContent = vorschau;
    liste.appendChild(v);
  }

  var tage = [];                        // [{ element, anzahl, kuerzbar }]
  for (var i = 0; i < HEUTE_TERMINE_TAGE; i++) {
    var tagBeginn = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i);
    var tagEnde = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i + 1);
    var amTag = termineFuerTag(alleTermine, tagBeginn, tagEnde);
    if (i >= 2 && amTag.length === 0) continue;          // leere spätere Tage überspringen

    var tag = document.createElement('li');
    tag.className = 'tag' + (i === 0 ? ' tag-heute' : '') + (amTag.length === 0 ? ' tag-frei' : '');
    var titel = document.createElement('div');
    titel.className = 'tag-titel';
    titel.textContent = tagesUeberschrift(tagBeginn, i);
    if (amTag.length === 0) {
      var frei = document.createElement('span');
      frei.className = 'tag-frei-text';
      frei.textContent = ' · keine Termine';
      titel.appendChild(frei);
    }
    tag.appendChild(titel);
    amTag.forEach(function (t) {
      tag.appendChild(terminZeile(t, tagBeginn, i === 0, jetzt));
    });
    liste.appendChild(tag);
    tage.push({ element: tag, anzahl: amTag.length, kuerzbar: i >= 2, zeilen: amTag.length });
  }

  // Link zu allen Terminen; zählt, was nicht mehr in die Karte passt
  var handy = istHandy();
  var mehr = document.createElement('li');
  mehr.className = 'mehr-zeile';
  var knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.className = 'mehr-knopf';
  mehr.appendChild(knopf);
  liste.appendChild(mehr);

  var ausgeblendet = 0;
  function mehrText() {
    if (handy) {
      knopf.textContent = heuteTermineOffen ? '▴ Weniger anzeigen'
        : ausgeblendet ? '▾ ' + ausgeblendet + ' weitere anzeigen' : 'Alle Termine →';
    } else {
      knopf.textContent = ausgeblendet
        ? '+ ' + ausgeblendet + (ausgeblendet === 1 ? ' weiterer Termin' : ' weitere Termine') + ' →'
        : 'Alle Termine →';
    }
  }
  knopf.addEventListener('click', function () {
    if (handy && (heuteTermineOffen || ausgeblendet)) {
      heuteTermineOffen = !heuteTermineOffen;      // Handy: auf- und zuklappen
      heuteTermine();
    } else {
      zeigeSeite('termine');
    }
  });
  if (handy && heuteTermineOffen) {                // aufgeklappt: zusätzlich Weg zu allen Terminen
    var alle = document.createElement('button');
    alle.type = 'button';
    alle.className = 'mehr-knopf';
    alle.textContent = 'Alle Termine →';
    alle.addEventListener('click', function () { zeigeSeite('termine'); });
    mehr.appendChild(alle);
  }
  mehrText();

  function zeilenGesamt() {
    return tage.reduce(function (n, t) { return n + t.zeilen; }, 0);
  }
  function zuViel() {
    if (handy) return !heuteTermineOffen && zeilenGesamt() > HANDY_TERMINE_MAX;
    return liste.clientHeight > 0 && liste.scrollHeight > liste.clientHeight + 1;
  }

  // Kürzen: Handy nach Anzahl, sonst nach Platz (nur wenn die Karte sichtbar ist)
  {
    // Erst einzelne Termine vom letzten Tag entfernen, dann den ganzen Tag (Überschrift ohne Termine lohnt nicht)
    while (zuViel()) {
      var letzter = tage[tage.length - 1];
      if (!letzter || !letzter.kuerzbar) break;
      if (letzter.zeilen > 1) {
        letzter.element.removeChild(letzter.element.lastChild);
        letzter.zeilen--;
        ausgeblendet++;
      } else {
        liste.removeChild(letzter.element);
        ausgeblendet += letzter.zeilen;
        tage.pop();
      }
      mehrText();
    }
  }
}

// Beim Drehen oder Zurückkehren zur Startseite neu einpassen
var heuteTermineTimer = null;
window.addEventListener('resize', function () {
  clearTimeout(heuteTermineTimer);
  heuteTermineTimer = setTimeout(function () { heuteTermine(); heuteAufgaben(); }, 200);
});

// =====================================================================
// Dashboard: Aufgaben (überfällig, heute, morgen)
// =====================================================================

function heuteAufgaben() {
  setTimeout(zeichneKacheln, 0);       // Kennzahlen oben mitziehen
  var liste = el('heute-aufgaben');
  if (!liste) return;
  liste.innerHTML = '';

  var offen = aufgaben.filter(function (a) { return !a.erledigt; });
  var faellig = offen.filter(function (a) { return a.faellig && tageBis(a.faellig) <= 1; })
    .sort(aufgabenSortieren);
  // Heute Erledigtes, das heute/überfällig war, bleibt als Erfolg sichtbar
  var erledigt = aufgaben.filter(function (a) {
    return a.erledigt && a.faellig && tageBis(a.faellig) <= 0;
  });

  var ueberfaellig = offen.filter(function (a) { return a.faellig && tageBis(a.faellig) < 0; }).length;
  setzeAbzeichen('aufgaben', offen.length, ueberfaellig > 0);

  if (faellig.length === 0 && erledigt.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = offen.length ? 'Bis morgen nichts fällig 🎉' : 'Nichts zu tun 🎉';
    liste.appendChild(leer);
  }

  var gezeigt = faellig.slice(0, HEUTE_MAX_AUFGABEN);
  gezeigt.concat(erledigt).forEach(function (a) {
    liste.appendChild(aufgabeZeile(a));
  });

  // Freie Plätze mit den nächsten Aufgaben füllen (mit Datum zuerst, dann ohne)
  var frei = HEUTE_MAX_AUFGABEN - gezeigt.length - erledigt.length;
  var demnaechst = offen.filter(function (a) { return gezeigt.indexOf(a) === -1; }).sort(aufgabenSortieren).slice(0, Math.max(0, frei));
  var kopf = null;
  var demnaechstZeilen = [];
  if (demnaechst.length) {
    kopf = document.createElement('li');
    kopf.className = 'aufgaben-demnaechst';
    kopf.textContent = 'Demnächst';
    liste.appendChild(kopf);
    demnaechst.forEach(function (a) { var z = aufgabeZeile(a); demnaechstZeilen.push(z); liste.appendChild(z); });
  }

  var rest = offen.length - gezeigt.length - demnaechst.length;
  var mehr = document.createElement('li');
  var knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.className = 'mehr-knopf';
  knopf.addEventListener('click', function () { zeigeSeite('aufgaben'); });
  mehr.appendChild(knopf);
  function mehrText() {
    knopf.textContent = rest + (rest === 1 ? ' weitere Aufgabe' : ' weitere Aufgaben') + ' →';
    mehr.hidden = rest <= 0;
  }
  mehrText();
  liste.appendChild(mehr);

  // "Demnächst" nur so weit zeigen, wie Platz in der Karte ist (nicht auf dem Handy – dort wächst die Karte)
  if (!istHandy()) {
    while (demnaechstZeilen.length && liste.clientHeight > 0 && liste.scrollHeight > liste.clientHeight + 1) {
      liste.removeChild(demnaechstZeilen.pop());
      rest++;
      mehrText();
    }
    if (kopf && !demnaechstZeilen.length) liste.removeChild(kopf);
  }
}

// =====================================================================
// Dashboard: Einkauf (Schnell-Eingabe + was fehlt)
// =====================================================================

function heuteEinkauf() {
  setTimeout(zeichneKacheln, 0);       // Kennzahlen oben mitziehen
  var box = el('heute-einkauf');
  if (!box) return;
  var offen = einkaufListe.filter(function (e) { return !e.erledigt; });
  setzeAbzeichen('einkauf', offen.length, false);
  el('heute-einkauf-zusatz').textContent = offen.length ? offen.length + ' offen' : '';
  box.textContent = offen.length
    ? einkaufSortiert(offen).map(function (e) { return e.text; }).join(' · ')   // in Ladenreihenfolge
    : 'Alles da.';
  box.className = 'einkauf-kurz' + (offen.length ? '' : ' leer');
}

// =====================================================================
// Dashboard: Essen am Wochenende (kurz)
// =====================================================================

function heuteEssen() {
  setTimeout(zeichneKacheln, 0);       // Kennzahlen oben mitziehen
  var box = el('heute-essen');
  if (!box) return;
  box.innerHTML = '';
  if (!essenGeladen) return;

  var tage = familientage();
  el('heute-essen-zusatz').textContent = tage.length ? 'nächste Familientage' : '';
  if (tage.length === 0) {
    var leer = document.createElement('div');
    leer.className = 'leer';
    leer.textContent = 'Keine Familientage in den nächsten 14 Tagen.';
    box.appendChild(leer);
  }

  tage.slice(0, 2).forEach(function (tag) {
    var zeile = document.createElement('div');
    zeile.className = 'essen-kurz';
    var wann = document.createElement('span');
    wann.className = 'essen-kurz-tag';
    var istHeute = datumText(tag) === datumText(tagPlus(0));
    wann.textContent = istHeute ? 'Heute' : WOCHENTAG_KURZ[tag.getDay()] + ' ' + tag.getDate() + '.';
    var was = document.createElement('span');
    var mahlzeiten = ['mittag', 'abend'].map(function (m) { return planEintrag(datumText(tag), m); });
    if (!mahlzeiten[0] && !mahlzeiten[1]) {
      was.className = 'leer';
      was.textContent = 'noch nichts geplant';
    } else {
      was.textContent = mahlzeiten.map(function (e) { return e ? e.gericht : '–'; }).join(' · ');
    }
    zeile.appendChild(wann);
    zeile.appendChild(was);
    box.appendChild(zeile);
  });

  // Abzeichen: ungeplante Mahlzeiten an Familientagen der nächsten 3 Tage
  var offen = 0;
  familientage(3).forEach(function (tag) {
    ['mittag', 'abend'].forEach(function (m) { if (!planEintrag(datumText(tag), m)) offen++; });
  });
  setzeAbzeichen('essen', offen, false);
}

// =====================================================================
// Kennzahl-Kacheln oben auf der Startseite
// =====================================================================

// Früher vier Kennzahl-Kacheln; geblieben ist der Countdown unter den Terminen (countdown.js)
function zeichneKacheln() {
  if (!el('kachel-countdown')) return;
  zeichneCountdownKachel();
}
