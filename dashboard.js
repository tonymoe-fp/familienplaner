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
  if (name === 'tagesplan') zeichneTagesplan();       // Spaltenbreite erst bei sichtbarer Seite messbar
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
  var alleTermine = ohneAusflugDoppel(termine).concat(geburtstagsTermine(7)).concat(ausflugTermine());

  var vorschau = geburtstagsVorschau();
  if (vorschau) {
    var v = document.createElement('li');
    v.className = 'vorschau';
    v.textContent = vorschau;
    liste.appendChild(v);
  }

  var weitere = 0;
  for (var i = 0; i < 7; i++) {
    var tagBeginn = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i);
    var tagEnde = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i + 1);
    var amTag = termineFuerTag(alleTermine, tagBeginn, tagEnde);

    if (i >= 2) { weitere += amTag.length; continue; }   // Dashboard: nur heute und morgen

    var tag = document.createElement('li');
    tag.className = 'tag' + (i === 0 ? ' tag-heute' : '');
    var titel = document.createElement('div');
    titel.className = 'tag-titel';
    titel.textContent = tagesUeberschrift(tagBeginn, i);
    tag.appendChild(titel);

    if (amTag.length === 0) {
      var leer = document.createElement('div');
      leer.className = 'termin termin-leer';
      leer.textContent = i === 0 ? 'Heute keine Termine' : 'Keine Termine';
      tag.appendChild(leer);
    }
    amTag.forEach(function (t) {
      tag.appendChild(terminZeile(t, tagBeginn, i === 0, jetzt));
    });
    liste.appendChild(tag);
  }

  if (weitere) {
    var mehr = document.createElement('li');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'mehr-knopf';
    knopf.textContent = weitere + (weitere === 1 ? ' weiterer Termin' : ' weitere Termine') + ' diese Woche →';
    knopf.addEventListener('click', function () { zeigeSeite('termine'); });
    mehr.appendChild(knopf);
    liste.appendChild(mehr);
  }
}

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
    leer.textContent = offen.length ? 'Heute und morgen nichts fällig 🎉' : 'Nichts zu tun 🎉';
    liste.appendChild(leer);
  }

  faellig.slice(0, HEUTE_MAX_AUFGABEN).concat(erledigt).forEach(function (a) {
    liste.appendChild(aufgabeZeile(a));
  });

  var rest = offen.length - Math.min(faellig.length, HEUTE_MAX_AUFGABEN);
  if (rest > 0) {
    var mehr = document.createElement('li');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'mehr-knopf';
    knopf.textContent = rest + (rest === 1 ? ' weitere Aufgabe' : ' weitere Aufgaben') + ' →';
    knopf.addEventListener('click', function () { zeigeSeite('aufgaben'); });
    mehr.appendChild(knopf);
    liste.appendChild(mehr);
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
    ? offen.map(function (e) { return e.text; }).join(' · ')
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
    was.textContent = ['mittag', 'abend'].map(function (m) {
      var e = planEintrag(datumText(tag), m);
      return e ? e.gericht : '–';
    }).join(' · ');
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

function zeichneKacheln() {
  if (!el('kachel-termine')) return;
  var jetzt = new Date();
  var heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  var morgen = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + 1);

  // 1. Termine heute (inkl. Geburtstage und Feiertage)
  el('kachel-termine').textContent = termineStand
    ? termineFuerTag(ohneAusflugDoppel(termine).concat(geburtstagsTermine(1)).concat(ausflugTermine()), heute, morgen).length
    : '–';

  // 2. Heute geschafft: Aufgaben (heute erledigt / heute fällig oder überfällig) + heutige Routinen
  var erledigtHeute = aufgaben.filter(function (a) {
    return a.erledigt && a.erledigt_am && new Date(a.erledigt_am) >= heute;
  }).length;
  var offenHeute = aufgaben.filter(function (a) {
    return !a.erledigt && a.faellig && tageBis(a.faellig) <= 0;
  }).length;
  if (typeof heutigeRoutinenKarten === 'function') {
    heutigeRoutinenKarten().forEach(function (k) {
      if (k.erledigt) erledigtHeute++;
      else offenHeute++;
    });
  }
  var gesamt = erledigtHeute + offenHeute;
  var anteil = gesamt ? Math.round(erledigtHeute / gesamt * 100) : 100;
  el('kachel-geschafft').textContent = gesamt ? erledigtHeute + '/' + gesamt : '✓';
  el('kachel-geschafft-text').textContent = gesamt
    ? (offenHeute ? 'heute geschafft' : 'alles geschafft!')
    : 'heute nichts fällig';
  el('kachel-ring').style.background =
    'conic-gradient(var(--senf) 0 ' + anteil + '%, rgba(255, 255, 255, 0.18) ' + anteil + '% 100%)';

  // 3. Einkauf
  el('kachel-einkauf').textContent = einkaufListe.filter(function (e) { return !e.erledigt; }).length;

  // 4. Countdown: nächster Geburtstag (bis 60 Tage), sonst Stand des Wochenendplans
  var g = naechsterGeburtstagInfo(60);
  var kachel = el('kachel-countdown');
  if (g) {
    el('kachel-countdown-zahl').textContent = g.tage === 0 ? 'Heute' : g.tage;
    el('kachel-countdown-text').textContent = g.tage === 0
      ? g.person.name + ' wird ' + g.alter + '!'
      : (g.tage === 1 ? 'Tag' : 'Tage') + ' bis ' + g.person.name + ' ' + g.alter + ' wird';
    kachel.setAttribute('data-ziel', 'termine');
    el('kachel-countdown-ikon').innerHTML = '<use href="#i-torte"/>';
  } else {
    var geplant = 0;
    var tage = familientage();
    tage.forEach(function (tag) {
      ['mittag', 'abend'].forEach(function (m) { if (planEintrag(datumText(tag), m)) geplant++; });
    });
    el('kachel-countdown-zahl').textContent = geplant + '/' + tage.length * 2;
    el('kachel-countdown-text').textContent = 'Mahlzeiten an Familientagen geplant';
    kachel.setAttribute('data-ziel', 'essen');
    el('kachel-countdown-ikon').innerHTML = '<use href="#i-essen"/>';
  }
}
