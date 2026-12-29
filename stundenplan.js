// Familienplaner – Stundenplan, Kita und Kita-Termine pro Kind (K3)
// Schulkinder: Stunden mit Fächern pro Wochentag, danach Hort.
// Kita-Kinder: Betreuungszeiten pro Wochentag, Gruppe (Krippe/Kindergarten).
// Kita-Termine und Schließtage (aus dem Jahresplan) erscheinen im Kalender als "Kita".
// Schul-Schließtage kommen weiter aus dem abonnierten Schulkalender (Ferien, Feiertage).
// Benutzt Helfer aus app.js, essen.js (datumText, feiertagAm, ferienAm), aufgaben.js (textZuTag),
// personen.js (personen, haushalt), routinen.js (zeichneTagesplan)

var stundenplaene = {};          // person-id -> { person, art, einrichtung, gruppe, plan }
var kitaTermineListe = [];
var stundenplanPerson = null;    // Person im Fenster "Stundenplan"
var stundenplanBearbeiten = false;
var kitaTerminImEditor = null;
var kitaTerminAuswahl = { schliesstag: false, fuer: 'alle' };

var WOCHENTAGE_SCHULE = [1, 2, 3, 4, 5];
var WOCHENTAG_NAME = { 1: 'Montag', 2: 'Dienstag', 3: 'Mittwoch', 4: 'Donnerstag', 5: 'Freitag' };
var GRUPPE_TEXT = { krippe: 'Krippe', kindergarten: 'Kindergarten' };
var ABEND_AB_STUNDE = 16;        // ab dann zeigt der Tagesplan schon den nächsten Tag

// Fach -> Symbol (erstes passendes Stichwort gewinnt)
var FACH_SYMBOLE = [
  [/deutsch|lesen|schreib/i, '✏️'], [/mathe/i, '🔢'], [/sport|schwimm|turn/i, '🏃'],
  [/musik/i, '🎵'], [/kunst/i, '🎨'], [/sachunterricht|zuk|\bsu\b/i, '🌍'],
  [/werken/i, '🔨'], [/ethik|reli/i, '💬'], [/miteinander|\bmit\b/i, '🤝'],
  [/englisch/i, '🇬🇧'], [/grundunterricht/i, '📘']
];

function fachSymbol(fach) {
  for (var i = 0; i < FACH_SYMBOLE.length; i++) if (FACH_SYMBOLE[i][0].test(fach)) return FACH_SYMBOLE[i][1];
  return '📗';
}

// isoWochentag(tag) kommt aus routinen.js (Montag = 1 … Sonntag = 7)

// =====================================================================
// Laden
// =====================================================================

function ladeStundenplaeneAusSpeicher() {
  try {
    var g = JSON.parse(localStorage.getItem('stundenplan-cache') || 'null');
    if (g) { stundenplaene = g.plaene || {}; kitaTermineListe = g.kita || []; }
  } catch (_) { /* egal */ }
}

async function ladeStundenplaene() {
  try {
    var r = await mitZeitlimit(Promise.all([
      db.from('stundenplaene').select('*'),
      db.from('kita_termine').select('*').order('datum', { ascending: true })
    ]));
    if (r[0].error) throw r[0].error;
    if (r[1].error) throw r[1].error;
    var plaene = {};
    r[0].data.forEach(function (s) { plaene[s.person] = s; });
    stundenplaene = plaene;
    kitaTermineListe = r[1].data;
    try { localStorage.setItem('stundenplan-cache', JSON.stringify({ plaene: stundenplaene, kita: kitaTermineListe })); } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der Stundenpläne:', fehler);
  }
  if (typeof zeichneTagesplan === 'function') zeichneTagesplan();
  zeichneTermine();                 // Kita-Termine erscheinen im Kalender
  if (stundenplanPerson && !el('stundenplan').hidden) zeichneStundenplan();
}

// =====================================================================
// Kita-Termine als Kalender-Einträge
// =====================================================================

// Kinder einer Kita-Gruppe ('alle' = alle Kita-Kinder)
function kinderDerGruppe(fuer) {
  return personen.filter(function (p) {
    var s = stundenplaene[p.id];
    return s && s.art === 'kita' && p.im_haushalt !== false && (fuer === 'alle' || s.gruppe === fuer);
  });
}

function kitaTerminTitel(k) {
  var titel = (k.schliesstag ? 'Kita zu: ' : 'Kita: ') + k.titel;
  if (k.fuer !== 'alle') {
    var namen = kinderDerGruppe(k.fuer).map(function (p) { return p.name; });
    if (namen.length) titel += ' (' + namen.join(', ') + ')';
  }
  return titel;
}

function kitaTermine(ungefiltert) {
  var liste = [];
  kitaTermineListe.forEach(function (k) {
    if (!kinderDerGruppe(k.fuer).length) return;      // betrifft kein Kind im Haushalt
    var ende = textZuTag(k.bis || k.datum);
    liste.push({
      titel: kitaTerminTitel(k),
      ort: k.hinweis || '',
      start: k.datum + 'T00:00',
      ende: datumText(new Date(ende.getFullYear(), ende.getMonth(), ende.getDate() + 1)) + 'T00:00',
      ganztags: true,
      quelle: 'kita'
    });
  });
  // ausgeblendete Kita-Termine nur in den Terminlisten weglassen – der Tagesplan zeigt "Kita zu" weiter
  if (!ungefiltert && typeof ohneAusgeblendete === 'function') liste = ohneAusgeblendete(liste);
  return liste;
}

// Kita-Termine eines Tages für ein Kind
function kitaTermineAm(person, tag) {
  var s = stundenplaene[person.id];
  var text = datumText(tag);
  return kitaTermineListe.filter(function (k) {
    return (k.fuer === 'alle' || (s && k.fuer === s.gruppe)) && k.datum <= text && (k.bis || k.datum) >= text;
  });
}

// =====================================================================
// Was steht an einem Tag an?
// Ergebnis: null (nichts) oder { art, zeile, faecher[], frei, termine[] }
// =====================================================================

function schulZeiten(plan, wt) {
  var faecher = (plan.faecher && plan.faecher[wt]) || [];
  var stunden = plan.stunden || [];
  var belegt = [];
  stunden.forEach(function (st, i) { if ((faecher[i] || '').trim()) belegt.push({ stunde: st, fach: faecher[i].trim() }); });
  return belegt;
}

function tagInfo(person, tag) {
  var s = stundenplaene[person.id];
  if (!s) return null;
  var wt = isoWochentag(tag);
  var plan = s.plan || {};

  if (s.art === 'schule') {
    if (wt > 5) return null;
    var frei = feiertagAm(tag) || ferienAm(tag);
    if (frei) return { art: 'schule', frei: true, zeile: '🏫 Heute keine Schule – ' + frei, faecher: [], termine: [] };
    var belegt = schulZeiten(plan, wt);
    if (!belegt.length) return null;
    var zeile = '🏫 Schule ' + belegt[0].stunde.von + '–' + belegt[belegt.length - 1].stunde.bis;
    return { art: 'schule', frei: false, zeile: zeile, faecher: belegt.map(function (b) { return b.fach; }), termine: [] };
  }

  if (s.art === 'kita') {
    if (wt > 5) return null;
    var termine = kitaTermineAm(person, tag);
    var zu = termine.filter(function (k) { return k.schliesstag; })[0];
    if (zu) return { art: 'kita', frei: true, zeile: '🧸 Kita zu – ' + zu.titel, faecher: [], termine: [] };
    var feiertag = feiertagAm(tag);
    if (feiertag) return { art: 'kita', frei: true, zeile: '🧸 Keine Kita – ' + feiertag, faecher: [], termine: [] };
    var zeit = plan.tage && plan.tage[wt];
    var kzeile = '🧸 ' + (s.gruppe ? GRUPPE_TEXT[s.gruppe] : 'Kita');
    if (zeit && zeit.von) kzeile += ' ' + zeit.von + (zeit.bis ? '–' + zeit.bis : '');
    return { art: 'kita', frei: false, zeile: kzeile, faecher: [], termine: termine.map(function (k) { return k.titel + (k.hinweis ? ' – ' + k.hinweis : ''); }) };
  }
  return null;
}

// Für den Tagesplan: heute – oder ab 16 Uhr schon morgen (zum Taschepacken)
function tagesplanInfo(person) {
  var jetzt = new Date();
  var heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  if (jetzt.getHours() >= ABEND_AB_STUNDE) {
    var morgen = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + 1);
    var m = tagInfo(person, morgen);
    if (m) { m.morgen = true; return m; }
    return null;
  }
  return tagInfo(person, heute);
}

// Kasten oben in der Spalte eines Kindes (wird von routinen.js eingefügt)
function stundenplanKasten(person) {
  var info = tagesplanInfo(person);
  if (!info) return null;
  var kasten = document.createElement('button');
  kasten.type = 'button';
  kasten.className = 'plan-schule' + (info.frei ? ' plan-schule-frei' : '');
  var wann = document.createElement('div');
  wann.className = 'plan-schule-wann';
  wann.textContent = info.morgen ? 'Morgen' : 'Heute';
  kasten.appendChild(wann);
  var zeile = document.createElement('div');
  zeile.className = 'plan-schule-zeile';
  zeile.textContent = info.zeile;
  kasten.appendChild(zeile);
  if (info.faecher.length) {
    var faecher = document.createElement('div');
    faecher.className = 'plan-faecher';
    info.faecher.forEach(function (f) {
      var chip = document.createElement('span');
      chip.className = 'fach-chip';
      chip.textContent = fachSymbol(f) + ' ' + f;
      faecher.appendChild(chip);
    });
    kasten.appendChild(faecher);
  }
  info.termine.forEach(function (t) {
    var z = document.createElement('div');
    z.className = 'plan-schule-termin';
    z.textContent = '⭐ ' + t;
    kasten.appendChild(z);
  });
  kasten.addEventListener('click', function () { oeffneStundenplan(person); });
  return kasten;
}

// =====================================================================
// Fenster "Stundenplan"
// =====================================================================

function oeffneStundenplan(person) {
  stundenplanPerson = person;
  stundenplanBearbeiten = false;
  zeichneStundenplan();
  el('stundenplan').hidden = false;
}

function schliesseStundenplan() {
  if (stundenplanBearbeiten) { stundenplanBearbeiten = false; }
  el('stundenplan').hidden = true;
  stundenplanPerson = null;
}

function leererPlan(art) {
  if (art === 'schule') {
    return {
      stunden: [{ von: '08:00', bis: '08:45' }, { von: '08:55', bis: '09:40' }, { von: '10:00', bis: '10:45' }, { von: '10:55', bis: '11:40' }, { von: '11:50', bis: '12:35' }],
      pausen: [],
      faecher: { 1: ['', '', '', '', ''], 2: ['', '', '', '', ''], 3: ['', '', '', '', ''], 4: ['', '', '', '', ''], 5: ['', '', '', '', ''] },
      danach: { titel: 'Hort', bis: '' }
    };
  }
  return { tage: { 1: { von: '', bis: '' }, 2: { von: '', bis: '' }, 3: { von: '', bis: '' }, 4: { von: '', bis: '' }, 5: { von: '', bis: '' } } };
}

function zeichneStundenplan() {
  var p = stundenplanPerson;
  var s = stundenplaene[p.id];
  el('stundenplan-titel').textContent = p.symbol + ' ' + p.name;
  el('stundenplan-zusatz').textContent = s ? (s.einrichtung || (s.art === 'schule' ? 'Schule' : 'Kita')) : '';
  el('stundenplan-bearbeiten').textContent = stundenplanBearbeiten ? 'Fertig' : 'Bearbeiten';
  el('stundenplan-bearbeiten').hidden = !s;
  var inhalt = el('stundenplan-inhalt');
  inhalt.innerHTML = '';
  zeigeHinweis('', 'info', 'stundenplan-hinweis');

  if (!s) {
    // Noch nichts angelegt: Art wählen
    var frage = document.createElement('p');
    frage.className = 'einstellung-info';
    frage.textContent = 'Geht ' + p.name + ' in die Schule oder in die Kita?';
    inhalt.appendChild(frage);
    var chips = document.createElement('div');
    chips.className = 'chips';
    [['schule', '🏫 Schule'], ['kita', '🧸 Kita']].forEach(function (a) {
      var k = document.createElement('button');
      k.type = 'button';
      k.className = 'chip';
      k.textContent = a[1];
      k.addEventListener('click', function () { stundenplanAnlegen(a[0]); });
      chips.appendChild(k);
    });
    inhalt.appendChild(chips);
    return;
  }

  if (stundenplanBearbeiten) inhalt.appendChild(stammdatenFelder(s));
  if (s.art === 'schule') inhalt.appendChild(stundenplanTabelle(s));
  else {
    inhalt.appendChild(kitaZeitenTabelle(s));
    inhalt.appendChild(kitaTermineBereich(s));
  }
  if (stundenplanBearbeiten) {
    var weg = document.createElement('button');
    weg.type = 'button';
    weg.className = 'knopf-zweit knopf-warnung abstand-oben';
    weg.textContent = (s.art === 'schule' ? 'Stundenplan' : 'Kita-Angaben') + ' von ' + p.name + ' löschen';
    weg.addEventListener('click', stundenplanLoeschen);
    inhalt.appendChild(weg);
  }
}

function stammdatenFelder(s) {
  var box = document.createElement('div');
  box.className = 'stundenplan-stamm';
  var feld = document.createElement('input');
  feld.type = 'text';
  feld.maxLength = 60;
  feld.className = 'feld-voll';
  feld.placeholder = s.art === 'schule' ? 'Schule und Klasse, z. B. Kurt-Masur-Schule · 1d' : 'Name der Kita';
  feld.value = s.einrichtung || '';
  feld.setAttribute('aria-label', 'Einrichtung');
  feld.addEventListener('change', function () { s.einrichtung = feld.value.trim(); stundenplanSpeichern(s); });
  box.appendChild(feld);
  if (s.art === 'kita') {
    var chips = document.createElement('div');
    chips.className = 'chips abstand-oben';
    ['krippe', 'kindergarten'].forEach(function (g) {
      var k = document.createElement('button');
      k.type = 'button';
      k.className = 'chip' + (s.gruppe === g ? ' gewaehlt' : '');
      k.textContent = GRUPPE_TEXT[g];
      k.addEventListener('click', function () { s.gruppe = g; stundenplanSpeichern(s); zeichneStundenplan(); });
      chips.appendChild(k);
    });
    box.appendChild(chips);
  }
  return box;
}

function zeitFeld(wert, aendern, label) {
  var f = document.createElement('input');
  f.type = 'time';
  f.className = 'zeit zeit-klein';
  f.value = wert || '';
  f.setAttribute('aria-label', label);
  f.addEventListener('change', function () { aendern(f.value); });
  return f;
}

// Stundenplan als Tabelle: Zeilen = Stunden und Pausen (nach Uhrzeit), Spalten = Mo–Fr
function stundenplanTabelle(s) {
  var plan = s.plan;
  var heuteWt = isoWochentag(new Date());
  var tabelle = document.createElement('table');
  tabelle.className = 'stundenplan-tabelle' + (stundenplanBearbeiten ? ' stundenplan-bearbeiten' : '');
  var kopf = document.createElement('tr');
  var leer = document.createElement('th');
  leer.textContent = '';
  kopf.appendChild(leer);
  WOCHENTAGE_SCHULE.forEach(function (wt) {
    var th = document.createElement('th');
    th.textContent = WOCHENTAG_NAME[wt].slice(0, 2);
    if (wt === heuteWt) th.className = 'heute';
    kopf.appendChild(th);
  });
  tabelle.appendChild(kopf);

  var zeilen = [];
  (plan.stunden || []).forEach(function (st, i) { zeilen.push({ art: 'stunde', i: i, von: st.von }); });
  if (!stundenplanBearbeiten) (plan.pausen || []).forEach(function (pa) { zeilen.push({ art: 'pause', pause: pa, von: pa.von }); });
  zeilen.sort(function (a, b) { return a.von < b.von ? -1 : a.von > b.von ? 1 : 0; });

  zeilen.forEach(function (z) {
    var tr = document.createElement('tr');
    var zeit = document.createElement('th');
    zeit.className = 'stundenplan-zeit';
    if (z.art === 'pause') {
      tr.className = 'stundenplan-pause';
      zeit.textContent = z.pause.von + '–' + z.pause.bis;
      tr.appendChild(zeit);
      var td = document.createElement('td');
      td.colSpan = 5;
      td.textContent = z.pause.titel;
      tr.appendChild(td);
    } else {
      var st = plan.stunden[z.i];
      if (stundenplanBearbeiten) {
        zeit.appendChild(zeitFeld(st.von, function (v) { st.von = v; stundenplanSpeichern(s); }, (z.i + 1) + '. Stunde Beginn'));
        zeit.appendChild(zeitFeld(st.bis, function (v) { st.bis = v; stundenplanSpeichern(s); }, (z.i + 1) + '. Stunde Ende'));
      } else {
        zeit.innerHTML = '<b>' + (z.i + 1) + '</b> ';
        zeit.appendChild(document.createTextNode(st.von + '–' + st.bis));
      }
      tr.appendChild(zeit);
      WOCHENTAGE_SCHULE.forEach(function (wt) {
        var td = document.createElement('td');
        if (wt === heuteWt) td.className = 'heute';
        var faecher = plan.faecher[wt] = plan.faecher[wt] || [];
        var fach = faecher[z.i] || '';
        if (stundenplanBearbeiten) {
          var f = document.createElement('input');
          f.type = 'text';
          f.maxLength = 30;
          f.className = 'fach-feld';
          f.value = fach;
          f.setAttribute('aria-label', WOCHENTAG_NAME[wt] + ', ' + (z.i + 1) + '. Stunde');
          f.addEventListener('change', function () { faecher[z.i] = f.value.trim(); stundenplanSpeichern(s); });
          td.appendChild(f);
        } else if (fach) {
          td.textContent = fachSymbol(fach) + ' ' + fach;
        }
        tr.appendChild(td);
      });
    }
    tabelle.appendChild(tr);
  });

  // Danach (Hort)
  var danach = plan.danach || (plan.danach = { titel: '', bis: '' });
  var tr = document.createElement('tr');
  tr.className = 'stundenplan-pause';
  var zeit = document.createElement('th');
  zeit.className = 'stundenplan-zeit';
  var td = document.createElement('td');
  td.colSpan = 5;
  if (stundenplanBearbeiten) {
    zeit.textContent = 'danach';
    var titel = document.createElement('input');
    titel.type = 'text';
    titel.maxLength = 20;
    titel.className = 'fach-feld fach-feld-kurz';
    titel.placeholder = 'z. B. Hort';
    titel.value = danach.titel || '';
    titel.addEventListener('change', function () { danach.titel = titel.value.trim(); stundenplanSpeichern(s); });
    td.appendChild(titel);
    td.appendChild(document.createTextNode(' bis '));
    td.appendChild(zeitFeld(danach.bis, function (v) { danach.bis = v; stundenplanSpeichern(s); }, 'Ende'));
  } else {
    if (!danach.titel) return tabelle;
    zeit.textContent = 'danach';
    td.textContent = danach.titel + (danach.bis ? ' bis ca. ' + danach.bis : '');
  }
  tr.appendChild(zeit);
  tr.appendChild(td);
  tabelle.appendChild(tr);
  return tabelle;
}

function kitaZeitenTabelle(s) {
  var plan = s.plan;
  plan.tage = plan.tage || {};
  var box = document.createElement('div');
  var h = document.createElement('h3');
  h.textContent = 'Betreuungszeiten' + (s.gruppe ? ' · ' + GRUPPE_TEXT[s.gruppe] : '');
  box.appendChild(h);
  var heuteWt = isoWochentag(new Date());
  WOCHENTAGE_SCHULE.forEach(function (wt) {
    var tag = plan.tage[wt] = plan.tage[wt] || { von: '', bis: '' };
    var zeile = document.createElement('div');
    zeile.className = 'einstellung kita-zeile' + (wt === heuteWt ? ' heute' : '');
    var name = document.createElement('span');
    name.className = 'kita-tag';
    name.textContent = WOCHENTAG_NAME[wt];
    zeile.appendChild(name);
    if (stundenplanBearbeiten) {
      zeile.appendChild(zeitFeld(tag.von, function (v) { tag.von = v; stundenplanSpeichern(s); }, WOCHENTAG_NAME[wt] + ' von'));
      zeile.appendChild(document.createTextNode('–'));
      zeile.appendChild(zeitFeld(tag.bis, function (v) { tag.bis = v; stundenplanSpeichern(s); }, WOCHENTAG_NAME[wt] + ' bis'));
    } else {
      var zeit = document.createElement('span');
      zeit.textContent = tag.von ? tag.von + (tag.bis ? '–' + tag.bis : '') : '–';
      zeile.appendChild(zeit);
    }
    box.appendChild(zeile);
  });
  if (!stundenplanBearbeiten && !WOCHENTAGE_SCHULE.some(function (wt) { return plan.tage[wt] && plan.tage[wt].von; })) {
    var info = document.createElement('p');
    info.className = 'einstellung-info';
    info.textContent = 'Noch keine Zeiten eingetragen – über „Bearbeiten“ ergänzen.';
    box.appendChild(info);
  }
  return box;
}

// Liste der kommenden Kita-Termine (für alle Kita-Kinder gemeinsam)
function kitaTermineBereich() {
  var box = document.createElement('div');
  var h = document.createElement('h3');
  h.textContent = 'Kita-Termine & Schließtage';
  box.appendChild(h);
  var heute = datumText(new Date());
  var kommende = kitaTermineListe.filter(function (k) { return (k.bis || k.datum) >= heute; });
  var liste = document.createElement('div');
  liste.className = 'kita-termine';
  kommende.forEach(function (k) {
    var z = document.createElement('button');
    z.type = 'button';
    z.className = 'kita-termin' + (k.schliesstag ? ' kita-zu' : '');
    var wann = document.createElement('span');
    wann.className = 'kita-wann';
    var a = textZuTag(k.datum);
    wann.textContent = a.getDate() + '. ' + MONAT_KURZ[a.getMonth()] + (a.getFullYear() !== new Date().getFullYear() ? ' ' + a.getFullYear() : '');
    if (k.bis && k.bis !== k.datum) {
      var b = textZuTag(k.bis);
      wann.textContent += ' – ' + b.getDate() + '. ' + MONAT_KURZ[b.getMonth()] + (b.getFullYear() !== a.getFullYear() ? ' ' + b.getFullYear() : '');
    }
    var titel = document.createElement('span');
    titel.className = 'kita-titel';
    titel.textContent = (k.schliesstag ? 'Geschlossen: ' : '') + k.titel + (k.fuer !== 'alle' ? ' · ' + GRUPPE_TEXT[k.fuer] : '') + (k.hinweis ? ' – ' + k.hinweis : '');
    z.appendChild(wann);
    z.appendChild(titel);
    z.addEventListener('click', function () { oeffneKitaTermin(k); });
    liste.appendChild(z);
  });
  if (!kommende.length) {
    var leer = document.createElement('p');
    leer.className = 'einstellung-info';
    leer.textContent = 'Keine kommenden Kita-Termine.';
    liste.appendChild(leer);
  }
  box.appendChild(liste);
  var neu = document.createElement('button');
  neu.type = 'button';
  neu.className = 'knopf-zweit abstand-oben';
  neu.textContent = '+ Kita-Termin';
  neu.addEventListener('click', function () { oeffneKitaTermin(null); });
  box.appendChild(neu);
  return box;
}

async function stundenplanAnlegen(art) {
  var p = stundenplanPerson;
  var daten = { person: p.id, art: art, einrichtung: '', gruppe: '', plan: leererPlan(art) };
  var geklappt = await speichere(function () { return db.from('stundenplaene').insert(daten); });
  if (!geklappt) { zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'stundenplan-hinweis'); return; }
  stundenplaene[p.id] = daten;
  stundenplanBearbeiten = true;
  zeichneStundenplan();
  ladeStundenplaene();
}

var stundenplanTimer = null;

// Änderungen gesammelt speichern (Eingaben lösen viele kleine Änderungen aus)
function stundenplanSpeichern(s) {
  clearTimeout(stundenplanTimer);
  stundenplanTimer = setTimeout(async function () {
    var geklappt = await speichere(function () {
      return db.from('stundenplaene').update({ einrichtung: s.einrichtung, gruppe: s.gruppe, plan: s.plan, geaendert_am: new Date().toISOString() }).eq('person', s.person);
    });
    zeigeHinweis(geklappt ? '✓ Gespeichert' : 'Nicht gespeichert – keine Internetverbindung?', geklappt ? 'info' : 'fehler', 'stundenplan-hinweis');
    if (geklappt && typeof zeichneTagesplan === 'function') zeichneTagesplan();
  }, 400);
}

async function stundenplanLoeschen() {
  var p = stundenplanPerson;
  var geklappt = await speichere(function () { return db.from('stundenplaene').delete().eq('person', p.id); });
  if (!geklappt) { zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'stundenplan-hinweis'); return; }
  delete stundenplaene[p.id];
  stundenplanBearbeiten = false;
  zeichneStundenplan();
  ladeStundenplaene();
}

// =====================================================================
// Fenster: Kita-Termin
// =====================================================================

function oeffneKitaTermin(k) {
  kitaTerminImEditor = k || null;
  kitaTerminAuswahl = { schliesstag: k ? k.schliesstag : false, fuer: k ? k.fuer : 'alle' };
  el('kita-termin-kopf').textContent = k ? 'Kita-Termin' : 'Neuer Kita-Termin';
  el('kita-termin-titel').value = k ? k.titel : '';
  el('kita-termin-datum').value = k ? k.datum : '';
  el('kita-termin-bis').value = k && k.bis ? k.bis : '';
  el('kita-termin-hinweis-feld').value = k ? (k.hinweis || '') : '';
  el('kita-termin-loeschen').hidden = !k;
  zeigeHinweis('', 'info', 'kita-termin-hinweis');
  zeichneKitaTerminAuswahl();
  el('kita-termin-editor').hidden = false;
}

function zeichneKitaTerminAuswahl() {
  var art = el('kita-termin-art');
  art.innerHTML = '';
  [[false, '⭐ Termin'], [true, '🔒 Schließtag']].forEach(function (a) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'chip' + (kitaTerminAuswahl.schliesstag === a[0] ? ' gewaehlt' : '');
    k.textContent = a[1];
    k.addEventListener('click', function () { kitaTerminAuswahl.schliesstag = a[0]; zeichneKitaTerminAuswahl(); });
    art.appendChild(k);
  });
  var fuer = el('kita-termin-fuer');
  fuer.innerHTML = '';
  [['alle', 'Alle'], ['krippe', 'Krippe'], ['kindergarten', 'Kindergarten']].forEach(function (a) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'chip' + (kitaTerminAuswahl.fuer === a[0] ? ' gewaehlt' : '');
    k.textContent = a[1];
    k.addEventListener('click', function () { kitaTerminAuswahl.fuer = a[0]; zeichneKitaTerminAuswahl(); });
    fuer.appendChild(k);
  });
}

async function kitaTerminSpeichern() {
  var titel = el('kita-termin-titel').value.trim();
  var datum = el('kita-termin-datum').value;
  var bis = el('kita-termin-bis').value;
  if (!titel) { zeigeHinweis('Bitte einen Namen eingeben', 'fehler', 'kita-termin-hinweis'); return; }
  if (!datum) { zeigeHinweis('Bitte ein Datum wählen', 'fehler', 'kita-termin-hinweis'); return; }
  if (bis && bis < datum) { zeigeHinweis('„bis“ liegt vor dem Beginn', 'fehler', 'kita-termin-hinweis'); return; }
  var daten = {
    titel: titel.slice(0, 80), datum: datum, bis: bis && bis !== datum ? bis : null,
    schliesstag: kitaTerminAuswahl.schliesstag, fuer: kitaTerminAuswahl.fuer,
    hinweis: el('kita-termin-hinweis-feld').value.trim().slice(0, 120)
  };
  var k = kitaTerminImEditor;
  var geklappt = await speichere(function () {
    return k ? db.from('kita_termine').update(daten).eq('id', k.id) : db.from('kita_termine').insert(daten);
  });
  if (!geklappt) { zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'kita-termin-hinweis'); return; }
  el('kita-termin-editor').hidden = true;
  await ladeStundenplaene();
}

async function kitaTerminLoeschen() {
  var k = kitaTerminImEditor;
  if (!k) return;
  var geklappt = await speichere(function () { return db.from('kita_termine').delete().eq('id', k.id); });
  if (!geklappt) { zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'kita-termin-hinweis'); return; }
  el('kita-termin-editor').hidden = true;
  await ladeStundenplaene();
}

// =====================================================================
// Einrichten
// =====================================================================

function richteStundenplanEin() {
  ladeStundenplaeneAusSpeicher();
  el('stundenplan-schliessen').addEventListener('click', schliesseStundenplan);
  el('stundenplan-bearbeiten').addEventListener('click', function () {
    stundenplanBearbeiten = !stundenplanBearbeiten;
    zeichneStundenplan();
  });
  el('person-stundenplan').addEventListener('click', function () {
    if (personImEditor) oeffneStundenplan(personImEditor);
  });
  el('kita-termin-schliessen').addEventListener('click', function () { el('kita-termin-editor').hidden = true; });
  el('kita-termin-speichern').addEventListener('click', kitaTerminSpeichern);
  el('kita-termin-loeschen').addEventListener('click', kitaTerminLoeschen);
}
