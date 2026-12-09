// Familienplaner – Essensplan fürs Wochenende (Etappe 4)
// Benutzt Helfer aus app.js: el, db, speichere, mitZeitlimit, zeigeHinweis

var gerichte = [];               // Lieblingsgerichte
var essensplan = [];             // Einträge vom aktuellen Wochenende + 3 Wochen davor
var essenGeladen = false;
var editorSlot = null;           // gerade bearbeitete Mahlzeit: { datum, mahlzeit }
var editorTimer = null;
var gerichteBearbeiten = false;

var TAGNAME_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
var MAHLZEIT_NAME = { mittag: 'Mittag', abend: 'Abend' };

// =====================================================================
// Datum-Helfer
// =====================================================================

// "Das" Wochenende: Mo–Fr das kommende, Sa/So das laufende
function aktuellesWochenende() {
  var heute = new Date();
  var wochentag = heute.getDay();                     // 0 = Sonntag, 6 = Samstag
  var bisSamstag = wochentag === 0 ? -1 : 6 - wochentag;
  var samstag = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + bisSamstag);
  var sonntag = new Date(samstag.getFullYear(), samstag.getMonth(), samstag.getDate() + 1);
  return [samstag, sonntag];
}

function datumText(d) {                               // Date -> "2026-12-05"
  return d.getFullYear() + '-' + zweistellig(d.getMonth() + 1) + '-' + zweistellig(d.getDate());
}

function planEintrag(datum, mahlzeit) {
  for (var i = 0; i < essensplan.length; i++) {
    if (essensplan[i].datum === datum && essensplan[i].mahlzeit === mahlzeit) return essensplan[i];
  }
  return null;
}

// =====================================================================
// Laden und Anzeigen
// =====================================================================

async function ladeEssen() {
  var wochenende = aktuellesWochenende();
  var ab = new Date(wochenende[0].getTime());
  ab.setDate(ab.getDate() - 21);                      // 3 Wochen zurück, für Abwechslung

  try {
    var ergebnisse = await mitZeitlimit(Promise.all([
      db.from('gerichte').select('*').order('name', { ascending: true }),
      db.from('essensplan').select('*').gte('datum', datumText(ab)).lte('datum', datumText(wochenende[1]))
    ]));
    if (ergebnisse[0].error || ergebnisse[1].error) throw ergebnisse[0].error || ergebnisse[1].error;
    gerichte = ergebnisse[0].data;
    essensplan = ergebnisse[1].data;
    essenGeladen = true;
  } catch (fehler) {
    console.log('Fehler beim Laden des Essensplans:', fehler);
  }
  zeichneEssen();
  if (editorSlot) zeichneGerichte();
}

function zeichneEssen() {
  var liste = el('essen-liste');
  if (!liste) return;
  var wochenende = aktuellesWochenende();
  var sa = wochenende[0], so = wochenende[1];

  el('essen-zusatz').textContent = sa.getDate() + '.–' + so.getDate() + '. ' + MONAT_KURZ[so.getMonth()];
  liste.innerHTML = '';
  if (!essenGeladen) return;

  var luecken = 0;
  wochenende.forEach(function (tag) {
    ['mittag', 'abend'].forEach(function (mahlzeit) {
      var eintrag = planEintrag(datumText(tag), mahlzeit);
      if (!eintrag) luecken++;

      var knopf = document.createElement('button');
      knopf.type = 'button';
      knopf.className = 'mahlzeit' + (eintrag ? '' : ' mahlzeit-leer');

      var wann = document.createElement('span');
      wann.className = 'mahlzeit-wann';
      wann.textContent = WOCHENTAG_KURZ[tag.getDay()] + ' ' + MAHLZEIT_NAME[mahlzeit];

      var was = document.createElement('span');
      was.className = 'mahlzeit-was';
      was.textContent = eintrag ? eintrag.gericht : '+ eintragen';

      knopf.appendChild(wann);
      knopf.appendChild(was);
      knopf.addEventListener('click', function () { oeffneEditor(datumText(tag), mahlzeit, tag); });

      var zeile = document.createElement('li');
      zeile.appendChild(knopf);
      liste.appendChild(zeile);
    });
  });

  el('luecken-fuellen').hidden = luecken === 0 || gerichte.length === 0;
  heuteEssen();                         // Dashboard mitziehen
  if (typeof zeichneWoche === 'function') zeichneWoche();     // Essen am Wochenende in der Wochenübersicht
}

// =====================================================================
// Vorschläge
// =====================================================================

// Wählt zufällig ein Gericht, das an diesem Wochenende und in den
// letzten 3 Wochen noch nicht dran war (wenn möglich)
function vorschlag(zusaetzlichAusschliessen) {
  if (gerichte.length === 0) return null;
  var schonDa = essensplan.map(function (e) { return e.gericht.toLowerCase(); })
    .concat((zusaetzlichAusschliessen || []).map(function (n) { return n.toLowerCase(); }));

  var kandidaten = gerichte.filter(function (g) { return schonDa.indexOf(g.name.toLowerCase()) === -1; });
  if (kandidaten.length === 0) kandidaten = gerichte;      // alles schon mal dran: dann eben trotzdem
  return kandidaten[Math.floor(Math.random() * kandidaten.length)].name;
}

async function lueckenFuellen() {
  var neu = [];
  aktuellesWochenende().forEach(function (tag) {
    ['mittag', 'abend'].forEach(function (mahlzeit) {
      if (!planEintrag(datumText(tag), mahlzeit)) {
        var name = vorschlag(neu.map(function (n) { return n.gericht; }));
        if (name) neu.push({ datum: datumText(tag), mahlzeit: mahlzeit, gericht: name });
      }
    });
  });
  if (neu.length === 0) return;

  var geklappt = await speichere(function () {
    return db.from('essensplan').upsert(neu, { onConflict: 'datum,mahlzeit' });
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'essen-karten-hinweis');
    return;
  }
  ladeEssen();
}

// =====================================================================
// Bearbeiten einer Mahlzeit
// =====================================================================

function oeffneEditor(datum, mahlzeit, tag) {
  editorSlot = { datum: datum, mahlzeit: mahlzeit };
  gerichteBearbeiten = false;
  var eintrag = planEintrag(datum, mahlzeit);

  el('essen-editor-titel').textContent =
    TAGNAME_LANG[tag.getDay()] + ', ' + tag.getDate() + '. ' + MONAT_KURZ[tag.getMonth()] + ' · ' + MAHLZEIT_NAME[mahlzeit];
  el('essen-eingabe').value = eintrag ? eintrag.gericht : '';
  el('essen-leeren').hidden = !eintrag;
  zeigeHinweis('', 'info', 'essen-hinweis');
  zeichneGerichte();
  el('essen-editor').hidden = false;
  editorAktivitaet();
}

function schliesseEditor() {
  editorSlot = null;
  el('essen-editor').hidden = true;
  el('essen-eingabe').blur();
  clearTimeout(editorTimer);
}

// Nach 60 Sekunden ohne Bedienung zurück zur Übersicht (das iPad hängt an der Wand)
function editorAktivitaet() {
  clearTimeout(editorTimer);
  editorTimer = setTimeout(schliesseEditor, 60 * 1000);
}

function zeichneGerichte() {
  var box = el('gerichte-liste');
  box.innerHTML = '';
  el('gerichte-bearbeiten').textContent = gerichteBearbeiten ? 'Fertig' : 'Bearbeiten';

  if (gerichte.length === 0) {
    var leer = document.createElement('p');
    leer.className = 'leer';
    leer.textContent = 'Noch keine Lieblingsgerichte. Alles, was ihr oben eintragt, landet automatisch hier.';
    box.appendChild(leer);
    return;
  }

  gerichte.forEach(function (g) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (gerichteBearbeiten ? ' chip-loeschen' : '');
    chip.textContent = gerichteBearbeiten ? '✕  ' + g.name : g.name;
    chip.addEventListener('click', function () {
      editorAktivitaet();
      if (gerichteBearbeiten) gerichtLoeschen(g);
      else mahlzeitSpeichern(g.name);
    });
    box.appendChild(chip);
  });
}

async function mahlzeitSpeichern(name) {
  name = name.trim();
  if (!name || !editorSlot) return;
  var slot = editorSlot;

  zeigeHinweis('Speichere …', 'info', 'essen-hinweis');
  var geklappt = await speichere(function () {
    return db.from('essensplan').upsert(
      { datum: slot.datum, mahlzeit: slot.mahlzeit, gericht: name, geaendert_am: new Date().toISOString() },
      { onConflict: 'datum,mahlzeit' }
    );
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'essen-hinweis');
    return;
  }

  // Neue Gerichte automatisch in die Sammlung aufnehmen
  var bekannt = gerichte.some(function (g) { return g.name.toLowerCase() === name.toLowerCase(); });
  if (!bekannt) {
    await speichere(function () { return db.from('gerichte').insert({ name: name }); });
  }

  schliesseEditor();
  ladeEssen();
}

async function mahlzeitLeeren() {
  if (!editorSlot) return;
  var slot = editorSlot;
  var geklappt = await speichere(function () {
    return db.from('essensplan').delete().eq('datum', slot.datum).eq('mahlzeit', slot.mahlzeit);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'essen-hinweis');
    return;
  }
  schliesseEditor();
  ladeEssen();
}

async function gerichtLoeschen(gericht) {
  var geklappt = await speichere(function () {
    return db.from('gerichte').delete().eq('id', gericht.id);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'essen-hinweis');
    return;
  }
  gerichte = gerichte.filter(function (g) { return g.id !== gericht.id; });
  zeichneGerichte();
  zeichneEssen();
}

function wuerfeln() {
  editorAktivitaet();
  var name = vorschlag([el('essen-eingabe').value]);
  if (!name) {
    zeigeHinweis('Erst ein paar Lieblingsgerichte eintragen', 'info', 'essen-hinweis');
    return;
  }
  el('essen-eingabe').value = name;
  zeigeHinweis('Vorschlag – mit ✓ übernehmen oder nochmal würfeln', 'info', 'essen-hinweis');
}

// =====================================================================
// Bedienelemente verbinden (wird von start() in app.js aufgerufen)
// =====================================================================

function richteEssenEin() {
  el('luecken-fuellen').addEventListener('click', lueckenFuellen);
  el('essen-schliessen').addEventListener('click', schliesseEditor);
  el('essen-vorschlag').addEventListener('click', wuerfeln);
  el('essen-leeren').addEventListener('click', mahlzeitLeeren);
  el('gerichte-bearbeiten').addEventListener('click', function () {
    editorAktivitaet();
    gerichteBearbeiten = !gerichteBearbeiten;
    zeichneGerichte();
  });
  el('essen-form').addEventListener('submit', function (ereignis) {
    ereignis.preventDefault();
    mahlzeitSpeichern(el('essen-eingabe').value);
  });
  el('essen-eingabe').addEventListener('input', editorAktivitaet);

  // Tippen auf den abgedunkelten Hintergrund schließt den Editor
  el('essen-editor').addEventListener('click', function (ereignis) {
    if (ereignis.target === el('essen-editor')) schliesseEditor();
  });
}
