// Familienplaner – Routinen und Tagesplan (pro Person eine Spalte, Bildkarten für die Kinder)
// Benutzt Helfer aus app.js (el, db, speichere, mitZeitlimit, zeigeHinweis, zweistellig, WOCHENTAG_KURZ),
// essen.js (datumText), aufgaben.js (aufgaben, heuteBeginn, tageBis, aufgabeUmschalten, haushalt, zustaendigePersonen),
// dashboard.js (setzeAbzeichen, zeichneKacheln)

var routinen = [];
var routinenErledigt = [];       // Einträge von heute: { routine_id, datum, person }
var routinenGeladen = false;
var routineImEditor = null;
var routineAuswahl = null;       // { symbol, tageszeit, wochentage, zustaendig }
var routineTimer = null;

var TAGESZEITEN = [
  { wert: 'morgen', name: 'Morgens' },
  { wert: 'mittag', name: 'Mittags' },
  { wert: 'abend', name: 'Abends' },
  { wert: 'jederzeit', name: 'Jederzeit' }
];
var WOCHENTAGE = [
  { wert: 1, name: 'Mo' }, { wert: 2, name: 'Di' }, { wert: 3, name: 'Mi' }, { wert: 4, name: 'Do' },
  { wert: 5, name: 'Fr' }, { wert: 6, name: 'Sa' }, { wert: 7, name: 'So' }
];
var ROUTINE_SYMBOLE = ['🪥', '👕', '🎒', '🛏️', '🍽️', '🧸', '🚿', '🛁', '📚', '🧹', '🗑️', '🌱',
                       '🐱', '🥛', '🧦', '👟', '🧥', '💧', '🎹', '⚽', '✏️', '🧺', '🍎', '😴',
                       '🚽', '🧴', '🪴', '🧽', '🎨', '⭐'];
var ROUTINE_VORSCHLAEGE = [
  { titel: 'Zähne putzen', symbol: '🪥', tageszeit: 'morgen' },
  { titel: 'Anziehen', symbol: '👕', tageszeit: 'morgen' },
  { titel: 'Ranzen packen', symbol: '🎒', tageszeit: 'abend' },
  { titel: 'Bett machen', symbol: '🛏️', tageszeit: 'morgen' },
  { titel: 'Tisch decken', symbol: '🍽️', tageszeit: 'abend' },
  { titel: 'Spielzeug aufräumen', symbol: '🧸', tageszeit: 'abend' },
  { titel: 'Hände waschen', symbol: '🧴', tageszeit: 'mittag' },
  { titel: 'Lesen üben', symbol: '📚', tageszeit: 'jederzeit' }
];

// =====================================================================
// Hilfen
// =====================================================================

function heuteText() {
  return datumText(heuteBeginn());
}

function isoWochentag(datum) {                // Montag = 1 … Sonntag = 7
  return (datum.getDay() + 6) % 7 + 1;
}

function istHeuteDran(routine) {
  return (routine.wochentage || []).indexOf(isoWochentag(new Date())) !== -1;
}

function istRoutineErledigt(routine, personId) {
  var heute = heuteText();
  return routinenErledigt.some(function (e) {
    return e.routine_id === routine.id && e.datum === heute && e.person === personId;
  });
}

// Alle heutigen "Karten": je Routine und zuständiger Person eine
function heutigeRoutinenKarten() {
  var leute = haushalt();
  var karten = [];
  routinen.forEach(function (r) {
    if (!istHeuteDran(r)) return;
    (r.zustaendig || []).forEach(function (id) {
      if (!leute.some(function (p) { return p.id === id; })) return;   // gelöschte Person
      karten.push({ routine: r, personId: id, erledigt: istRoutineErledigt(r, id) });
    });
  });
  return karten;
}

function wochentageText(tage) {
  var t = (tage || []).slice().sort();
  if (t.length === 7) return 'täglich';
  if (t.join() === '1,2,3,4,5') return 'Mo–Fr';
  if (t.join() === '6,7') return 'Wochenende';
  return t.map(function (w) { return WOCHENTAGE[w - 1].name; }).join(', ');
}

// =====================================================================
// Laden
// =====================================================================

async function ladeRoutinen() {
  try {
    var ergebnisse = await mitZeitlimit(Promise.all([
      db.from('routinen').select('*').order('erstellt_am', { ascending: true }),
      db.from('routinen_erledigt').select('*').eq('datum', heuteText())
    ]));
    if (ergebnisse[0].error || ergebnisse[1].error) throw ergebnisse[0].error || ergebnisse[1].error;
    routinen = ergebnisse[0].data;
    routinenErledigt = ergebnisse[1].data;
    routinenGeladen = true;
  } catch (fehler) {
    console.log('Fehler beim Laden der Routinen:', fehler);
  }
  zeichneTagesplan();
  if (!el('routinen-verwaltung').hidden) zeichneRoutinenListe();
}

// =====================================================================
// Tagesplan: eine Spalte pro Person
// =====================================================================

// Beim Drehen des iPads Spalten neu verteilen
var tagesplanDrehTimer = null;
window.addEventListener('resize', function () {
  clearTimeout(tagesplanDrehTimer);
  tagesplanDrehTimer = setTimeout(zeichneTagesplan, 200);
});

function zeichneTagesplan() {
  var box = el('tagesplan-spalten');
  if (!box) return;
  box.innerHTML = '';
  var heute = new Date();
  el('tagesplan-zusatz').textContent = TAGNAME_LANG[heute.getDay()];
  if (typeof zeichneTagesplanVorfreude === 'function') zeichneTagesplanVorfreude();

  var karten = heutigeRoutinenKarten();
  var offenGesamt = 0;

  // Kinder zuerst, dann Erwachsene
  var leute = haushalt().slice().sort(function (a, b) {
    if (a.rolle !== b.rolle) return a.rolle === 'kind' ? -1 : 1;
    return 0;
  });

  var spalten = 0;
  leute.forEach(function (p) {
    var meineRoutinen = karten.filter(function (k) { return k.personId === p.id; });
    var meineAufgaben = aufgaben.filter(function (a) {
      if ((a.zustaendig || []).indexOf(p.id) === -1) return false;
      if (a.erledigt) return a.erledigt_am && new Date(a.erledigt_am) >= heuteBeginn();
      return a.faellig && tageBis(a.faellig) <= 0;
    });
    var gesamt = meineRoutinen.length + meineAufgaben.length;
    var schulKasten = typeof stundenplanKasten === 'function' ? stundenplanKasten(p) : null;
    var zielKasten = typeof belohnungsKasten === 'function' ? belohnungsKasten(p) : null;   // Wochenziele (belohnungen.js)
    if (gesamt === 0 && !schulKasten && !zielKasten) return;         // wer heute nichts hat, bekommt keine Spalte
    spalten++;

    var geschafft = meineRoutinen.filter(function (k) { return k.erledigt; }).length
      + meineAufgaben.filter(function (a) { return a.erledigt; }).length;
    offenGesamt += gesamt - geschafft;

    var spalte = document.createElement('section');
    spalte.className = 'plan-spalte' + (p.rolle === 'kind' ? ' plan-kind' : '');

    // Kopf: großes Symbol, Name, Sterne
    var kopf = document.createElement('div');
    kopf.className = 'plan-kopf';
    var avatar = document.createElement('span');
    avatar.className = 'avatar avatar-plan';
    avatar.style.background = p.farbe;
    avatar.textContent = p.symbol;
    var name = document.createElement('div');
    name.className = 'plan-name';
    name.textContent = p.name;
    var sterne = document.createElement('div');
    sterne.className = 'plan-sterne' + (geschafft === gesamt ? ' plan-fertig' : '');
    sterne.textContent = geschafft === gesamt ? 'Alles geschafft! 🎉' : '⭐ ' + geschafft + ' / ' + gesamt;
    if (gesamt === 0) sterne.textContent = '';
    var balken = document.createElement('div');
    balken.className = 'plan-balken';
    var fuellung = document.createElement('span');
    fuellung.style.width = (gesamt ? Math.round(geschafft / gesamt * 100) : 0) + '%';
    fuellung.style.background = p.farbe;
    balken.appendChild(fuellung);
    kopf.appendChild(avatar);
    kopf.appendChild(name);
    kopf.appendChild(sterne);
    if (gesamt) kopf.appendChild(balken);
    spalte.appendChild(kopf);

    var liste = document.createElement('div');
    liste.className = 'plan-liste';
    if (schulKasten) liste.appendChild(schulKasten);    // Schule / Kita (stundenplan.js) – scrollt mit
    if (zielKasten) liste.appendChild(zielKasten);

    TAGESZEITEN.forEach(function (z) {
      var teil = meineRoutinen.filter(function (k) { return k.routine.tageszeit === z.wert; });
      if (teil.length === 0) return;
      var titel = document.createElement('div');
      titel.className = 'plan-zeit';
      titel.textContent = z.name;
      liste.appendChild(titel);
      teil.forEach(function (k) {
        liste.appendChild(bildKarte(k.routine.symbol, k.routine.titel, k.erledigt, function () {
          routineUmschalten(k.routine, p.id, !k.erledigt);
        }));
      });
    });

    if (meineAufgaben.length) {
      var titelA = document.createElement('div');
      titelA.className = 'plan-zeit';
      titelA.textContent = 'Aufgaben';
      liste.appendChild(titelA);
      meineAufgaben.forEach(function (a) {
        liste.appendChild(bildKarte('📌', a.titel, a.erledigt, function () { aufgabeUmschalten(a); }));
      });
    }

    spalte.appendChild(liste);
    box.appendChild(spalte);
  });

  el('tagesplan-leer').hidden = spalten > 0;
  // So viele Spalten nebeneinander, wie bei mind. 128 px Breite passen (höchstens 6).
  // Reicht der Platz nicht für alle, scrollt die ganze Seite statt jeder einzelnen Spalte.
  var breite = box.clientWidth || (window.innerWidth - 320);
  var maxSpalten = Math.max(1, Math.min(6, Math.floor((breite + 12) / (128 + 12))));
  var anzahl = Math.max(1, Math.min(spalten, maxSpalten));
  box.style.setProperty('--spalten', anzahl);
  box.classList.toggle('plan-mehrzeilig', spalten > anzahl);
  setzeAbzeichen('tagesplan', offenGesamt, false);
  setTimeout(zeichneKacheln, 0);
}

// Große, kindgerechte Karte: Bild, Text, Haken
function bildKarte(symbol, text, erledigt, beiTipp) {
  var karte = document.createElement('button');
  karte.type = 'button';
  karte.className = 'bild-karte' + (erledigt ? ' erledigt' : '');
  var bild = document.createElement('span');
  bild.className = 'bild-symbol';
  bild.textContent = symbol;
  var titel = document.createElement('span');
  titel.className = 'bild-text';
  titel.textContent = text;
  var haken = document.createElement('span');
  haken.className = 'bild-haken';
  haken.textContent = erledigt ? '✓' : '';
  karte.appendChild(bild);
  karte.appendChild(titel);
  karte.appendChild(haken);
  karte.addEventListener('click', function () {
    if (!erledigt) feiern(karte);
    beiTipp();
  });
  return karte;
}

// Kleine Belohnung: Karte hüpft, ein Stern fliegt hoch
function feiern(karte) {
  var stern = document.createElement('span');
  stern.className = 'flug-stern';
  stern.textContent = '⭐';
  var r = karte.getBoundingClientRect();
  stern.style.left = (r.left + r.width - 40) + 'px';
  stern.style.top = (r.top + 4) + 'px';
  document.body.appendChild(stern);
  setTimeout(function () { stern.remove(); }, 1000);
}

async function routineUmschalten(routine, personId, erledigt) {
  var eintrag = { routine_id: routine.id, datum: heuteText(), person: personId };

  // Sofort anzeigen, dann speichern
  if (erledigt) routinenErledigt.push(eintrag);
  else routinenErledigt = routinenErledigt.filter(function (e) {
    return !(e.routine_id === routine.id && e.datum === eintrag.datum && e.person === personId);
  });
  zeichneTagesplan();

  var geklappt = await speichere(function () {
    return erledigt
      ? db.from('routinen_erledigt').upsert(eintrag, { onConflict: 'routine_id,datum,person' })
      : db.from('routinen_erledigt').delete()
          .eq('routine_id', routine.id).eq('datum', eintrag.datum).eq('person', personId);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'tagesplan-hinweis');
  }
  ladeRoutinen();
}

// =====================================================================
// Routinen verwalten (Liste + Editor)
// =====================================================================

function oeffneRoutinenVerwaltung() {
  zeichneRoutinenListe();
  el('routinen-verwaltung').hidden = false;
}

function schliesseRoutinenVerwaltung() {
  el('routinen-verwaltung').hidden = true;
}

function zeichneRoutinenListe() {
  var liste = el('routinen-liste');
  liste.innerHTML = '';
  if (routinen.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'Noch keine Routinen. Legt die erste an – z. B. „Zähne putzen“.';
    liste.appendChild(leer);
  }
  var leute = haushalt();
  TAGESZEITEN.forEach(function (z) {
    routinen.filter(function (r) { return r.tageszeit === z.wert; }).forEach(function (r) {
      var zeile = document.createElement('li');
      var knopf = document.createElement('button');
      knopf.type = 'button';
      knopf.className = 'routine-zeile';
      var bild = document.createElement('span');
      bild.className = 'routine-symbol';
      bild.textContent = r.symbol;
      var text = document.createElement('span');
      text.className = 'routine-text';
      text.textContent = r.titel;
      var info = document.createElement('span');
      info.className = 'person-info';
      info.textContent = z.name + ' · ' + wochentageText(r.wochentage);
      var wer = document.createElement('span');
      wer.className = 'zustaendig';
      leute.filter(function (p) { return (r.zustaendig || []).indexOf(p.id) !== -1; }).forEach(function (p) {
        var a = document.createElement('span');
        a.className = 'avatar avatar-mini';
        a.style.background = p.farbe;
        a.textContent = p.symbol;
        wer.appendChild(a);
      });
      knopf.appendChild(bild);
      knopf.appendChild(text);
      knopf.appendChild(info);
      knopf.appendChild(wer);
      knopf.addEventListener('click', function () { oeffneRoutine(r); });
      zeile.appendChild(knopf);
      liste.appendChild(zeile);
    });
  });
}

function oeffneRoutine(routine) {
  routineImEditor = routine || null;
  routineAuswahl = {
    symbol: routine ? routine.symbol : '⭐',
    tageszeit: routine ? routine.tageszeit : 'morgen',
    wochentage: routine ? (routine.wochentage || []).slice() : [1, 2, 3, 4, 5, 6, 7],
    zustaendig: routine ? (routine.zustaendig || []).slice() : []
  };
  el('routine-titel').textContent = routine ? 'Routine bearbeiten' : 'Neue Routine';
  el('routine-eingabe').value = routine ? routine.titel : '';
  el('routine-loeschen').hidden = !routine;
  el('routine-vorschlaege-bereich').hidden = !!routine;
  zeigeHinweis('', 'info', 'routine-hinweis');
  zeichneRoutineAuswahl();
  el('routinen-verwaltung').hidden = true;
  el('routine-editor').hidden = false;
  routineAktivitaet();
}

function schliesseRoutine(zurueck) {
  routineImEditor = null;
  el('routine-editor').hidden = true;
  el('routine-eingabe').blur();
  clearTimeout(routineTimer);
  if (zurueck) oeffneRoutinenVerwaltung();
}

function routineAktivitaet() {
  clearTimeout(routineTimer);
  routineTimer = setTimeout(function () { schliesseRoutine(false); }, 120 * 1000);
}

// Hilfsfunktion: eine Reihe von Auswahl-Knöpfen zeichnen
function auswahlReihe(boxId, eintraege, istGewaehlt, beiTipp, klasse) {
  var box = el(boxId);
  box.innerHTML = '';
  eintraege.forEach(function (e) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = (klasse || 'chip') + (istGewaehlt(e) ? ' gewaehlt' : '');
    if (e.avatar) {
      var a = document.createElement('span');
      a.className = 'avatar avatar-mini';
      a.style.background = e.avatar.farbe;
      a.textContent = e.avatar.symbol;
      k.appendChild(a);
      k.classList.add('wer-chip');
    }
    k.appendChild(document.createTextNode(e.name));
    k.addEventListener('click', function () {
      routineAktivitaet();
      beiTipp(e);
      zeichneRoutineAuswahl();
    });
    box.appendChild(k);
  });
}

function zeichneRoutineAuswahl() {
  var a = routineAuswahl;
  el('routine-vorschau').textContent = a.symbol;

  // Vorschläge
  auswahlReihe('routine-vorschlaege',
    ROUTINE_VORSCHLAEGE.map(function (v) { return { name: v.symbol + ' ' + v.titel, v: v }; }),
    function () { return false; },
    function (e) {
      el('routine-eingabe').value = e.v.titel;
      a.symbol = e.v.symbol;
      a.tageszeit = e.v.tageszeit;
    });

  // Bilder
  auswahlReihe('routine-symbole', ROUTINE_SYMBOLE.map(function (s) { return { name: s }; }),
    function (e) { return e.name === a.symbol; },
    function (e) { a.symbol = e.name; }, 'symbol-wahl');

  // Tageszeit
  auswahlReihe('routine-tageszeit', TAGESZEITEN.map(function (z) { return { name: z.name, wert: z.wert }; }),
    function (e) { return e.wert === a.tageszeit; },
    function (e) { a.tageszeit = e.wert; });

  // Wochentage + Schnellwahl
  auswahlReihe('routine-tage', WOCHENTAGE.concat([{ name: 'Täglich', alle: true }, { name: 'Mo–Fr', werktags: true }]),
    function (e) {
      if (e.alle) return a.wochentage.length === 7;
      if (e.werktags) return a.wochentage.slice().sort().join() === '1,2,3,4,5';
      return a.wochentage.indexOf(e.wert) !== -1;
    },
    function (e) {
      if (e.alle) a.wochentage = [1, 2, 3, 4, 5, 6, 7];
      else if (e.werktags) a.wochentage = [1, 2, 3, 4, 5];
      else if (a.wochentage.indexOf(e.wert) !== -1) a.wochentage = a.wochentage.filter(function (w) { return w !== e.wert; });
      else a.wochentage.push(e.wert);
    });

  // Wer?
  var leute = haushalt();
  el('routine-wer-leer').hidden = leute.length > 0;
  auswahlReihe('routine-wer', leute.map(function (p) { return { name: p.name, id: p.id, avatar: p }; }),
    function (e) { return a.zustaendig.indexOf(e.id) !== -1; },
    function (e) {
      if (a.zustaendig.indexOf(e.id) !== -1) a.zustaendig = a.zustaendig.filter(function (id) { return id !== e.id; });
      else a.zustaendig.push(e.id);
    });
}

async function routineSpeichern(ereignis) {
  ereignis.preventDefault();
  var titel = el('routine-eingabe').value.trim();
  var a = routineAuswahl;
  if (!titel) { zeigeHinweis('Bitte eintragen, was zu tun ist', 'info', 'routine-hinweis'); return; }
  if (a.wochentage.length === 0) { zeigeHinweis('Bitte mindestens einen Wochentag wählen', 'info', 'routine-hinweis'); return; }
  if (a.zustaendig.length === 0) { zeigeHinweis('Bitte auswählen, wer die Routine macht', 'info', 'routine-hinweis'); return; }

  var daten = { titel: titel, symbol: a.symbol, tageszeit: a.tageszeit, wochentage: a.wochentage.sort(), zustaendig: a.zustaendig };
  var bestehend = routineImEditor;
  zeigeHinweis('Speichere …', 'info', 'routine-hinweis');
  var geklappt = await speichere(function () {
    return bestehend
      ? db.from('routinen').update(daten).eq('id', bestehend.id)
      : db.from('routinen').insert(daten);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'routine-hinweis');
    return;
  }
  schliesseRoutine(true);
  ladeRoutinen();
}

async function routineLoeschen() {
  if (!routineImEditor) return;
  var id = routineImEditor.id;
  var geklappt = await speichere(function () { return db.from('routinen').delete().eq('id', id); });
  if (!geklappt) {
    zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'routine-hinweis');
    return;
  }
  schliesseRoutine(true);
  ladeRoutinen();
}

function richteRoutinenEin() {
  el('routinen-verwalten').addEventListener('click', oeffneRoutinenVerwaltung);
  el('routinen-schliessen').addEventListener('click', schliesseRoutinenVerwaltung);
  el('routine-neu').addEventListener('click', function () { oeffneRoutine(null); });
  el('routine-form').addEventListener('submit', routineSpeichern);
  el('routine-zurueck').addEventListener('click', function () { schliesseRoutine(true); });
  el('routine-loeschen').addEventListener('click', routineLoeschen);
  el('routine-eingabe').addEventListener('input', routineAktivitaet);
  ['routinen-verwaltung', 'routine-editor'].forEach(function (id) {
    el(id).addEventListener('click', function (ereignis) {
      if (ereignis.target !== el(id)) return;
      if (id === 'routine-editor') schliesseRoutine(false);
      else schliesseRoutinenVerwaltung();
    });
  });
}
