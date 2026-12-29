// Familienplaner – Essensplan an Familientagen
// Familientage = Wochenenden + Feiertage (automatisch) + selbst markierte Tage (Urlaub, Brückentage …),
// abzüglich selbst abgewählter Tage (z. B. Wochenende auswärts). Geplant werden die nächsten 14 Tage.
// Benutzt Helfer aus app.js: el, db, speichere, mitZeitlimit, zeigeHinweis, zweistellig,
// WOCHENTAG_KURZ, MONAT_KURZ, termine, textZuDatum

var gerichte = [];               // Lieblingsgerichte (mit Zutaten)
var essensplan = [];             // Einträge der letzten 3 Wochen bis 14 Tage voraus
var essenstage = [];             // eigene Festlegungen: { datum, aktiv }
var essenGeladen = false;
var editorSlot = null;           // gerade bearbeitete Mahlzeit: { datum, mahlzeit }
var editorTimer = null;
var gerichteBearbeiten = false;

var PLAN_TAGE = 14;
var TAGNAME_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
var MAHLZEIT_NAME = { mittag: 'Mittag', abend: 'Abend' };

// =====================================================================
// Datum-Helfer
// =====================================================================

function datumText(d) {                               // Date -> "2026-12-05"
  return d.getFullYear() + '-' + zweistellig(d.getMonth() + 1) + '-' + zweistellig(d.getDate());
}

function tagPlus(n) {
  var h = new Date();
  return new Date(h.getFullYear(), h.getMonth(), h.getDate() + n);
}

function planEintrag(datum, mahlzeit) {
  for (var i = 0; i < essensplan.length; i++) {
    if (essensplan[i].datum === datum && essensplan[i].mahlzeit === mahlzeit) return essensplan[i];
  }
  return null;
}

// Ganztägiger Termin bestimmter Quelle an diesem Tag? (Feiertage, Schulferien)
function ganztagsTermin(tag, quelle, muster) {
  var ende = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() + 1);
  for (var i = 0; i < (termine || []).length; i++) {
    var t = termine[i];
    if (t.quelle !== quelle || !t.ganztags) continue;
    if (muster && !muster.test(t.titel)) continue;
    if (textZuDatum(t.start) < ende && textZuDatum(t.ende) > tag) return t.titel;
  }
  return '';
}

function feiertagAm(tag) { return ganztagsTermin(tag, 'feiertag'); }
function ferienAm(tag) { return ganztagsTermin(tag, 'schule', /ferien/i); }

function istAutoFamilientag(tag) {
  return tag.getDay() === 0 || tag.getDay() === 6 || !!feiertagAm(tag);
}

function eigeneFestlegung(tag) {
  var text = datumText(tag);
  for (var i = 0; i < essenstage.length; i++) {
    if (essenstage[i].datum === text) return essenstage[i];
  }
  return null;
}

function istFamilientag(tag) {
  var f = eigeneFestlegung(tag);
  return f ? f.aktiv : istAutoFamilientag(tag);
}

// Alle Familientage ab heute (Standard: die nächsten 14 Tage)
function familientage(anzahlTage) {
  var tage = [];
  for (var i = 0; i < (anzahlTage || PLAN_TAGE); i++) {
    var tag = tagPlus(i);
    if (istFamilientag(tag)) tage.push(tag);
  }
  return tage;
}

function tagKurz(tag) {                               // "Sa 12.12."
  return WOCHENTAG_KURZ[tag.getDay()] + ' ' + tag.getDate() + '.' + (tag.getMonth() + 1) + '.';
}

// =====================================================================
// Laden und Anzeigen
// =====================================================================

async function ladeEssen() {
  try {
    var ergebnisse = await mitZeitlimit(Promise.all([
      db.from('gerichte').select('*').order('name', { ascending: true }),
      db.from('essensplan').select('*').gte('datum', datumText(tagPlus(-21))).lte('datum', datumText(tagPlus(PLAN_TAGE))),
      db.from('essenstage').select('*').gte('datum', datumText(tagPlus(-1)))
    ]));
    for (var i = 0; i < 3; i++) if (ergebnisse[i].error) throw ergebnisse[i].error;
    gerichte = ergebnisse[0].data;
    essensplan = ergebnisse[1].data;
    essenstage = ergebnisse[2].data;
    essenGeladen = true;
  } catch (fehler) {
    console.log('Fehler beim Laden des Essensplans:', fehler);
  }
  zeichneEssen();
  if (editorSlot) zeichneGerichte();
  if (typeof zeichneGerichteVerwaltung === 'function') zeichneGerichteVerwaltung();
  if (!el('familientage-editor').hidden) zeichneFamilientageAuswahl();
  if (typeof zeichneTipps === 'function') zeichneTipps();   // Familientage filtern die Tipps
}

function zeichneEssen() {
  var liste = el('essen-liste');
  if (!liste) return;
  liste.innerHTML = '';
  if (!essenGeladen) return;

  var tage = familientage();
  el('essen-zusatz').textContent = tage.length + (tage.length === 1 ? ' Familientag' : ' Familientage') + ' in 14 Tagen';

  if (tage.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'In den nächsten 14 Tagen ist kein Familientag markiert. Unter „Familientage“ könnt ihr Tage hinzufügen.';
    liste.appendChild(leer);
  }

  var luecken = 0;
  tage.forEach(function (tag) {
    var zeile = document.createElement('li');
    zeile.className = 'essen-zeile';

    var kopf = document.createElement('div');
    kopf.className = 'essen-tag-kopf';
    var name = document.createElement('span');
    name.className = 'essen-tag-name';
    name.textContent = WOCHENTAG_KURZ[tag.getDay()];
    var datum = document.createElement('span');
    datum.className = 'essen-tag-datum';
    datum.textContent = tag.getDate() + '. ' + MONAT_KURZ[tag.getMonth()];
    kopf.appendChild(name);
    kopf.appendChild(datum);
    var grund = feiertagAm(tag) || (eigeneFestlegung(tag) ? 'Familientag' : '') || ferienAm(tag);
    if (grund) {
      var etikett = document.createElement('span');
      etikett.className = 'essen-tag-grund';
      etikett.textContent = grund;
      kopf.appendChild(etikett);
    }
    zeile.appendChild(kopf);

    ['mittag', 'abend'].forEach(function (mahlzeit) {
      var eintrag = planEintrag(datumText(tag), mahlzeit);
      if (!eintrag) luecken++;

      var knopf = document.createElement('button');
      knopf.type = 'button';
      knopf.className = 'mahlzeit' + (eintrag ? '' : ' mahlzeit-leer');
      var wann = document.createElement('span');
      wann.className = 'mahlzeit-wann';
      wann.textContent = MAHLZEIT_NAME[mahlzeit];
      var was = document.createElement('span');
      was.className = 'mahlzeit-was';
      was.textContent = eintrag ? eintrag.gericht : '+ eintragen';
      knopf.appendChild(wann);
      knopf.appendChild(was);
      knopf.dataset.datum = datumText(tag);
      knopf.dataset.mahlzeit = mahlzeit;
      knopf.addEventListener('click', function () {
        if (typeof ziehenKlickSperre !== 'undefined' && ziehenKlickSperre) return;   // gerade gezogen
        oeffneEditor(datumText(tag), mahlzeit, tag);
      });
      if (eintrag && typeof ziehbarMachen === 'function') {
        knopf.classList.add('mahlzeit-ziehbar');
        ziehbarMachen(knopf);                 // per Ziehen verschieben (essen-ziehen.js)
      }
      zeile.appendChild(knopf);
    });

    liste.appendChild(zeile);
  });

  el('luecken-fuellen').hidden = luecken === 0 || gerichte.length === 0;
  heuteEssen();                         // Dashboard mitziehen
  if (typeof zeichneWoche === 'function') zeichneWoche();
}

// =====================================================================
// Vorschläge
// =====================================================================

// Wählt zufällig eines der Gerichte, die im Plan (inkl. der letzten 3 Wochen) am seltensten
// vorkommen – so gibt es möglichst viel Abwechslung, auch wenn es wenige Lieblingsgerichte gibt
// vermeiden: Gerichte, die auf keinen Fall gewählt werden sollen (z. B. die andere Mahlzeit am selben Tag)
function vorschlag(zusaetzlichAusschliessen, vermeiden) {
  if (gerichte.length === 0) return null;
  var schonDa = essensplan.map(function (e) { return e.gericht.toLowerCase(); })
    .concat((zusaetzlichAusschliessen || []).map(function (n) { return n.toLowerCase(); }));

  function anzahl(g) {
    return schonDa.filter(function (n) { return n === g.name.toLowerCase(); }).length;
  }
  var tabu = (vermeiden || []).map(function (n) { return n.toLowerCase(); });
  var auswahl = gerichte.filter(function (g) { return tabu.indexOf(g.name.toLowerCase()) === -1; });
  if (auswahl.length === 0) auswahl = gerichte;
  var wenigste = Math.min.apply(null, auswahl.map(anzahl));
  var kandidaten = auswahl.filter(function (g) { return anzahl(g) === wenigste; });
  return kandidaten[Math.floor(Math.random() * kandidaten.length)].name;
}

async function lueckenFuellen() {
  var neu = [];
  familientage().forEach(function (tag) {
    ['mittag', 'abend'].forEach(function (mahlzeit) {
      if (!planEintrag(datumText(tag), mahlzeit)) {
        // Nicht zweimal dasselbe an einem Tag
        var amTag = ['mittag', 'abend'].map(function (m) {
          var e = planEintrag(datumText(tag), m);
          var n = neu.filter(function (x) { return x.datum === datumText(tag) && x.mahlzeit === m; })[0];
          return e ? e.gericht : (n ? n.gericht : '');
        }).filter(Boolean);
        var name = vorschlag(neu.map(function (n) { return n.gericht; }), amTag);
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
// Familientage festlegen (Kalender für 3 Wochen, nur die nächsten 14 Tage antippbar)
// =====================================================================

function oeffneFamilientage() {
  zeichneFamilientageAuswahl();
  el('familientage-editor').hidden = false;
}

function schliesseFamilientage() {
  el('familientage-editor').hidden = true;
}

function zeichneFamilientageAuswahl() {
  var raster = el('familientage-raster');
  raster.innerHTML = '';
  ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].forEach(function (n) {
    var k = document.createElement('div');
    k.className = 'ft-kopf';
    k.textContent = n;
    raster.appendChild(k);
  });

  var heute = tagPlus(0);
  var montag = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - ((heute.getDay() + 6) % 7));
  var letzter = tagPlus(PLAN_TAGE - 1);

  for (var i = 0; i < 21; i++) {
    (function (tag) {
      var waehlbar = tag >= heute && tag <= letzter;
      var zelle = document.createElement('button');
      zelle.type = 'button';
      var an = istFamilientag(tag);
      zelle.className = 'ft-tag' + (an ? ' ft-an' : '') + (waehlbar ? '' : ' ft-aus')
        + (eigeneFestlegung(tag) ? ' ft-eigen' : '');
      zelle.disabled = !waehlbar;

      var nr = document.createElement('span');
      nr.className = 'ft-nr';
      nr.textContent = tag.getDate() + '.';
      zelle.appendChild(nr);

      var info = feiertagAm(tag) ? 'Feiertag' : (ferienAm(tag) ? 'Ferien' : '');
      if (info) {
        var hinweis = document.createElement('span');
        hinweis.className = 'ft-info';
        hinweis.textContent = info;
        zelle.appendChild(hinweis);
      }
      zelle.addEventListener('click', function () { familientagUmschalten(tag); });
      raster.appendChild(zelle);
    })(new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + i));
  }
}

async function familientagUmschalten(tag) {
  var wunsch = !istFamilientag(tag);
  var text = datumText(tag);
  var vorher = essenstage.slice();

  // Entspricht der Wunsch dem Automatik-Wert, braucht es keine eigene Festlegung mehr
  essenstage = essenstage.filter(function (e) { return e.datum !== text; });
  if (wunsch !== istAutoFamilientag(tag)) essenstage.push({ datum: text, aktiv: wunsch });
  zeichneFamilientageAuswahl();
  zeichneEssen();

  var geklappt = await speichere(function () {
    return wunsch === istAutoFamilientag(tag)
      ? db.from('essenstage').delete().eq('datum', text)
      : db.from('essenstage').upsert({ datum: text, aktiv: wunsch }, { onConflict: 'datum' });
  });
  if (!geklappt) {
    essenstage = vorher;
    zeichneFamilientageAuswahl();
    zeichneEssen();
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'familientage-hinweis');
  }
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
    chip.className = 'chip' + (gerichteBearbeiten ? ' chip-bearbeiten' : '');
    chip.textContent = gerichteBearbeiten ? '✎  ' + g.name : g.name;
    chip.addEventListener('click', function () {
      editorAktivitaet();
      if (gerichteBearbeiten) oeffneGericht(g);          // Name, Zutaten, Löschen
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

function wuerfeln() {
  editorAktivitaet();
  var andere = editorSlot ? planEintrag(editorSlot.datum, editorSlot.mahlzeit === 'mittag' ? 'abend' : 'mittag') : null;
  var name = vorschlag([], [el('essen-eingabe').value].concat(andere ? [andere.gericht] : []));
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

  el('familientage-oeffnen').addEventListener('click', oeffneFamilientage);
  el('familientage-schliessen').addEventListener('click', schliesseFamilientage);

  // Tippen auf den abgedunkelten Hintergrund schließt das jeweilige Fenster
  el('essen-editor').addEventListener('click', function (ereignis) {
    if (ereignis.target === el('essen-editor')) schliesseEditor();
  });
  el('familientage-editor').addEventListener('click', function (ereignis) {
    if (ereignis.target === el('familientage-editor')) schliesseFamilientage();
  });
}
