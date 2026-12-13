// Familienplaner – Familienmitglieder und Geburtstage
// Benutzt Helfer aus app.js: el, db, speichere, mitZeitlimit, zeigeHinweis, zweistellig,
// WOCHENTAG_KURZ, MONAT_KURZ; aus essen.js: datumText; aus aufgaben.js: heuteBeginn, textZuTag

var personen = [];
var personImEditor = null;
var personAuswahl = { symbol: '🙂', farbe: '#3d7bfd' };
var personTimer = null;

var SYMBOLE = ['👩', '👨', '👧', '👦', '👶', '👵', '👴', '🦊', '🐻', '🐼', '🐨', '🦁',
               '🐯', '🐸', '🐶', '🐱', '🐰', '🦄', '🐢', '🐳', '🦋', '🌻', '⭐', '🚀'];
var FARBEN = ['#3d7bfd', '#1fa971', '#ff8a3d', '#8b5cf6', '#ec4899', '#14b8a6', '#eab308', '#ef4444'];

// =====================================================================
// Laden (mit Zwischenspeicher, damit Geburtstage auch offline erscheinen)
// =====================================================================

function ladePersonenAusSpeicher() {
  try {
    var gespeichert = JSON.parse(localStorage.getItem('personen-cache') || 'null');
    if (gespeichert) personen = gespeichert;
  } catch (_) { /* egal */ }
}

async function ladePersonen() {
  try {
    var ergebnis = await mitZeitlimit(db.from('personen').select('*').order('erstellt_am', { ascending: true }));
    if (ergebnis.error) throw ergebnis.error;
    personen = ergebnis.data;
    try { localStorage.setItem('personen-cache', JSON.stringify(personen)); } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der Familie:', fehler);
  }
  zeichneFamilie();
  zeichneLeisteFamilie();
  zeichneTermine();                     // Geburtstage erscheinen bei den Terminen
  if (typeof zeichneTipps === 'function') zeichneTipps();   // Alter der Kinder für die Tipps
  if (typeof zeichneCountdowns === 'function') zeichneCountdowns();   // Geburtstags-Countdown
  if (typeof zeichneAufgaben === 'function') zeichneAufgaben();   // Symbole an den Aufgaben (zeichnet auch den Tagesplan)
}

// Familien-Symbole unten in der Seitenleiste (nur Haushalt)
function zeichneLeisteFamilie() {
  var box = el('leiste-avatare');
  if (!box) return;
  box.innerHTML = '';
  var haushalt = personen.filter(function (p) { return p.im_haushalt; });
  if (haushalt.length === 0) {
    box.textContent = 'Noch niemand eingetragen';
    box.className = 'avatare avatare-leer';
    return;
  }
  box.className = 'avatare';
  haushalt.forEach(function (p) {
    var a = document.createElement('button');
    a.type = 'button';
    a.className = 'avatar avatar-leiste';
    a.setAttribute('aria-label', 'Aufgaben von ' + p.name);
    a.addEventListener('click', function () {
      zeigeSeite('aufgaben');
      setzeAufgabenFilter(p.id);
    });
    a.style.background = p.farbe;
    a.textContent = p.symbol;
    a.title = p.name;
    box.appendChild(a);
  });
}

// Nächster Geburtstag innerhalb von "maxTage" (0 = heute) – für die Countdown-Kachel
function naechsterGeburtstagInfo(maxTage) {
  var heute = heuteBeginn();
  var beste = null;
  personen.forEach(function (p) {
    if (!p.geburtstag) return;
    var n = naechsterGeburtstag(p, heute);
    var tage = Math.round((n.tag - heute) / (24 * 60 * 60 * 1000));
    if (tage <= maxTage && (!beste || tage < beste.tage)) beste = { person: p, tage: tage, alter: n.alter };
  });
  return beste;
}

// =====================================================================
// Geburtstage
// =====================================================================

// Nächster Geburtstag ab "ab" (Date, 00:00) – 29. Februar wird in Nicht-Schaltjahren am 28. gefeiert
function naechsterGeburtstag(person, ab) {
  var g = textZuTag(person.geburtstag);
  function amJahr(jahr) {
    var d = new Date(jahr, g.getMonth(), g.getDate());
    if (d.getMonth() !== g.getMonth()) d = new Date(jahr, g.getMonth() + 1, 0);
    return d;
  }
  var tag = amJahr(ab.getFullYear());
  if (tag < ab) tag = amJahr(ab.getFullYear() + 1);
  return { tag: tag, alter: tag.getFullYear() - g.getFullYear() };
}

// Geburtstage der nächsten "anzahlTage" Tage als ganztägige Termine
function geburtstagsTermine(anzahlTage) {
  var heute = heuteBeginn();
  var bis = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + (anzahlTage || 7));
  var ergebnis = [];
  personen.forEach(function (p) {
    if (!p.geburtstag) return;
    var n = naechsterGeburtstag(p, heute);
    if (n.tag >= bis) return;
    var ende = new Date(n.tag.getFullYear(), n.tag.getMonth(), n.tag.getDate() + 1);
    ergebnis.push({
      titel: '🎂 ' + p.name + ' wird ' + n.alter,
      ort: '',
      start: datumText(n.tag) + 'T00:00',
      ende: datumText(ende) + 'T00:00',
      ganztags: true,
      quelle: 'geburtstag'
    });
  });
  return ergebnis;
}

// Nächster Geburtstag in 8–30 Tagen als Vorschau ("noch 12 Tage")
function geburtstagsVorschau() {
  var heute = heuteBeginn();
  var naechste = null;
  personen.forEach(function (p) {
    if (!p.geburtstag) return;
    var n = naechsterGeburtstag(p, heute);
    var tage = Math.round((n.tag - heute) / (24 * 60 * 60 * 1000));
    if (tage >= 7 && tage <= 30 && (!naechste || tage < naechste.tage)) {
      naechste = { person: p, tage: tage, alter: n.alter };
    }
  });
  if (!naechste) return '';
  return '🎂 ' + naechste.person.name + ' wird ' + naechste.alter + ' – noch ' + naechste.tage + ' Tage';
}

// =====================================================================
// Fenster "Familie": Liste der Personen
// =====================================================================

function oeffneFamilie() {
  zeichneFamilie();
  el('familie').hidden = false;
}

function schliesseFamilie() {
  el('familie').hidden = true;
}

function zeichneFamilie() {
  var liste = el('familie-liste');
  if (!liste) return;
  liste.innerHTML = '';

  if (personen.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'Noch niemand eingetragen. Fangt mit euch selbst an!';
    liste.appendChild(leer);
  }

  var sortiert = personen.slice().sort(function (a, b) {
    if (a.im_haushalt !== b.im_haushalt) return a.im_haushalt ? -1 : 1;  // Haushalt zuerst
    return 0;
  });

  sortiert.forEach(function (p) {
    var zeile = document.createElement('li');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'person-zeile';

    var avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.style.background = p.farbe;
    avatar.textContent = p.symbol;

    var name = document.createElement('span');
    name.className = 'person-name';
    name.textContent = p.name;

    var info = document.createElement('span');
    info.className = 'person-info';
    var teile = [];
    if (!p.im_haushalt) teile.push('nur Geburtstag');
    else teile.push(p.rolle === 'kind' ? 'Kind' : 'Erwachsen');
    if (p.geburtstag) {
      var g = textZuTag(p.geburtstag);
      teile.push('🎂 ' + g.getDate() + '. ' + MONAT_KURZ[g.getMonth()]);
    }
    info.textContent = teile.join(' · ');

    knopf.appendChild(avatar);
    knopf.appendChild(name);
    knopf.appendChild(info);
    knopf.addEventListener('click', function () { oeffnePerson(p); });
    zeile.appendChild(knopf);
    liste.appendChild(zeile);
  });
}

// =====================================================================
// Fenster "Person": anlegen oder bearbeiten
// =====================================================================

function oeffnePerson(person) {
  personImEditor = person || null;
  el('person-titel').textContent = person ? person.name : 'Neue Person';
  el('person-name').value = person ? person.name : '';
  el('person-geburtstag').value = person && person.geburtstag ? person.geburtstag : '';
  el('person-kind').checked = person ? person.rolle === 'kind' : false;
  el('person-haushalt').checked = person ? person.im_haushalt : true;
  el('person-loeschen').hidden = !person;
  el('person-stundenplan').hidden = !person;
  personAuswahl = {
    symbol: person ? person.symbol : SYMBOLE[0],
    farbe: person ? person.farbe : FARBEN[personen.length % FARBEN.length]
  };
  zeichnePersonAuswahl();
  zeigeHinweis('', 'info', 'person-hinweis');
  el('familie').hidden = true;
  el('person').hidden = false;
  personAktivitaet();
}

function schliessePerson(zurueckZurFamilie) {
  personImEditor = null;
  el('person').hidden = true;
  el('person-name').blur();
  clearTimeout(personTimer);
  if (zurueckZurFamilie) oeffneFamilie();
}

function personAktivitaet() {
  clearTimeout(personTimer);
  personTimer = setTimeout(function () { schliessePerson(false); }, 120 * 1000);
}

function zeichnePersonAuswahl() {
  var symbole = el('person-symbole');
  symbole.innerHTML = '';
  SYMBOLE.forEach(function (s) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'symbol-wahl' + (s === personAuswahl.symbol ? ' gewaehlt' : '');
    k.textContent = s;
    k.addEventListener('click', function () {
      personAuswahl.symbol = s;
      personAktivitaet();
      zeichnePersonAuswahl();
    });
    symbole.appendChild(k);
  });

  var farben = el('person-farben');
  farben.innerHTML = '';
  FARBEN.forEach(function (f) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'farb-wahl' + (f === personAuswahl.farbe ? ' gewaehlt' : '');
    k.style.background = f;
    k.setAttribute('aria-label', 'Farbe ' + f);
    k.addEventListener('click', function () {
      personAuswahl.farbe = f;
      personAktivitaet();
      zeichnePersonAuswahl();
    });
    farben.appendChild(k);
  });

  el('person-vorschau').textContent = personAuswahl.symbol;
  el('person-vorschau').style.background = personAuswahl.farbe;
}

async function personSpeichern(ereignis) {
  ereignis.preventDefault();
  var name = el('person-name').value.trim();
  if (!name) {
    zeigeHinweis('Bitte einen Namen eintragen', 'info', 'person-hinweis');
    return;
  }
  var daten = {
    name: name,
    symbol: personAuswahl.symbol,
    farbe: personAuswahl.farbe,
    rolle: el('person-kind').checked ? 'kind' : 'erwachsen',
    geburtstag: el('person-geburtstag').value || null,
    im_haushalt: el('person-haushalt').checked
  };
  var bestehend = personImEditor;

  zeigeHinweis('Speichere …', 'info', 'person-hinweis');
  var geklappt = await speichere(function () {
    return bestehend
      ? db.from('personen').update(daten).eq('id', bestehend.id)
      : db.from('personen').insert(daten);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'person-hinweis');
    return;
  }
  schliessePerson(true);
  ladePersonen();
}

async function personLoeschen() {
  if (!personImEditor) return;
  var id = personImEditor.id;
  var geklappt = await speichere(function () {
    return db.from('personen').delete().eq('id', id);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'person-hinweis');
    return;
  }
  schliessePerson(true);
  ladePersonen();
}

function richtePersonenEin() {
  ladePersonenAusSpeicher();
  el('familie-oeffnen').addEventListener('click', oeffneFamilie);
  el('leiste-familie').addEventListener('click', oeffneFamilie);
  zeichneLeisteFamilie();
  el('familie-schliessen').addEventListener('click', schliesseFamilie);
  el('person-neu').addEventListener('click', function () { oeffnePerson(null); });
  el('person-form').addEventListener('submit', personSpeichern);
  el('person-abbrechen').addEventListener('click', function () { schliessePerson(true); });
  el('person-loeschen').addEventListener('click', personLoeschen);
  el('person-name').addEventListener('input', personAktivitaet);
  ['familie', 'person'].forEach(function (id) {
    el(id).addEventListener('click', function (ereignis) {
      if (ereignis.target !== el(id)) return;
      if (id === 'familie') schliesseFamilie();
      else schliessePerson(false);
    });
  });
}
