// Familienplaner – Aufgaben (To-dos) mit Fälligkeit
// Benutzt Helfer aus app.js: el, db, speichere, mitZeitlimit, zeigeHinweis,
// zweistellig, WOCHENTAG_KURZ, MONAT_KURZ; aus essen.js: datumText

var aufgaben = [];
var aufgabenGeladen = false;
var aufgabeImEditor = null;      // null = neue Aufgabe, sonst die bearbeitete
var aufgabeFaellig = null;       // im Editor gewähltes Datum "2026-12-05" oder null
var aufgabeTimer = null;
var aufgabeWer = [];             // im Editor gewählte zuständige Personen (IDs)
var aufgabenFilter = null;       // Aufgaben-Seite: nur Aufgaben dieser Person (ID) oder null = alle

// =====================================================================
// Datum-Helfer
// =====================================================================

function heuteBeginn() {
  var j = new Date();
  return new Date(j.getFullYear(), j.getMonth(), j.getDate());
}

function textZuTag(text) {                    // "2026-12-05" -> Date (Gerätezeit, 00:00)
  var t = text.split('-').map(Number);
  return new Date(t[0], t[1] - 1, t[2]);
}

function tageBis(text) {                      // negativ = überfällig
  return Math.round((textZuTag(text) - heuteBeginn()) / (24 * 60 * 60 * 1000));
}

// Fälligkeit als kurzer Text + Art (für die Farbe)
function faelligAnzeige(aufgabe) {
  if (!aufgabe.faellig) return { text: '', art: '' };
  var tage = tageBis(aufgabe.faellig);
  var tag = textZuTag(aufgabe.faellig);
  if (tage < -1) return { text: 'seit ' + WOCHENTAG_KURZ[tag.getDay()] + ', ' + tag.getDate() + '. ' + MONAT_KURZ[tag.getMonth()], art: 'ueberfaellig' };
  if (tage === -1) return { text: 'seit gestern', art: 'ueberfaellig' };
  if (tage === 0) return { text: 'heute', art: 'heute' };
  if (tage === 1) return { text: 'morgen', art: 'bald' };
  if (tage < 7) return { text: WOCHENTAG_KURZ[tag.getDay()] + ', ' + tag.getDate() + '.', art: '' };
  return { text: tag.getDate() + '. ' + MONAT_KURZ[tag.getMonth()], art: '' };
}

function naechsterSamstag() {
  var h = heuteBeginn();
  var bis = (6 - h.getDay() + 7) % 7 || 7;    // heute Samstag -> nächster Samstag
  return new Date(h.getFullYear(), h.getMonth(), h.getDate() + bis);
}

// =====================================================================
// Laden und Anzeigen
// =====================================================================

async function ladeAufgaben() {
  try {
    var ergebnisse = await mitZeitlimit(Promise.all([
      db.from('aufgaben').select('*').eq('erledigt', false),
      // Erledigtes nur von heute (bleibt bis Mitternacht ausgegraut sichtbar)
      db.from('aufgaben').select('*').eq('erledigt', true).gte('erledigt_am', heuteBeginn().toISOString())
    ]));
    if (ergebnisse[0].error || ergebnisse[1].error) throw ergebnisse[0].error || ergebnisse[1].error;
    aufgaben = ergebnisse[0].data.concat(ergebnisse[1].data);
    aufgabenGeladen = true;
  } catch (fehler) {
    console.log('Fehler beim Laden der Aufgaben:', fehler);
  }
  zeichneAufgaben();
}

function aufgabenSortieren(a, b) {
  if (a.erledigt !== b.erledigt) return a.erledigt ? 1 : -1;     // Offenes zuerst
  if (!a.faellig !== !b.faellig) return a.faellig ? -1 : 1;      // ohne Datum ans Ende
  if (a.faellig !== b.faellig) return a.faellig < b.faellig ? -1 : 1;
  return a.erstellt_am < b.erstellt_am ? -1 : 1;
}

function zeichneAufgaben() {
  var liste = el('aufgaben-liste');
  if (!liste) return;
  liste.innerHTML = '';
  if (!aufgabenGeladen) return;

  zeichneAufgabenFilter();
  var sichtbar = aufgaben.filter(function (a) {
    // Erledigtes von gestern ausblenden (falls die App über Mitternacht offen ist)
    if (a.erledigt && new Date(a.erledigt_am) < heuteBeginn()) return false;
    // Filter nach Person
    return !aufgabenFilter || (a.zustaendig || []).indexOf(aufgabenFilter) !== -1;
  }).sort(aufgabenSortieren);

  if (sichtbar.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = aufgabenFilter ? 'Für ' + personName(aufgabenFilter) + ' gibt es gerade nichts zu tun 🎉' : 'Nichts zu tun 🎉';
    liste.appendChild(leer);
  }

  var ueberfaellig = 0;
  sichtbar.forEach(function (aufgabe) {
    if (!aufgabe.erledigt && faelligAnzeige(aufgabe).art === 'ueberfaellig') ueberfaellig++;
    liste.appendChild(aufgabeZeile(aufgabe));
  });

  // Zähler im Titel: wie viele sind noch offen?
  var offen = sichtbar.filter(function (a) { return !a.erledigt; }).length;
  el('aufgaben-zusatz').textContent = offen ? offen + ' offen' + (ueberfaellig ? ' · ' + ueberfaellig + ' überfällig' : '') : '';
  el('aufgaben-zusatz').className = 'titel-zusatz' + (ueberfaellig ? ' titel-warnung' : '');
  heuteAufgaben();                      // Dashboard mitziehen
  if (typeof zeichneTagesplan === 'function') zeichneTagesplan();   // Aufgaben erscheinen auch im Tagesplan
  if (typeof zeichneWoche === 'function') zeichneWoche();           // … und in der Wochenübersicht
}

// Eine Aufgaben-Zeile (Aufgaben-Seite und Dashboard)
function aufgabeZeile(aufgabe) {
  var zeile = document.createElement('li');
  zeile.className = 'aufgabe' + (aufgabe.erledigt ? ' erledigt' : '');

  var kreis = document.createElement('button');
  kreis.type = 'button';
  kreis.className = 'aufgabe-kreis';
  kreis.setAttribute('aria-label', aufgabe.erledigt ? 'Wieder offen' : 'Erledigt');
  kreis.textContent = aufgabe.erledigt ? '✓' : '';
  kreis.addEventListener('click', function () { aufgabeUmschalten(aufgabe); });

  var text = document.createElement('button');
  text.type = 'button';
  text.className = 'aufgabe-text';
  var titel = document.createElement('span');
  titel.className = 'aufgabe-titel';
  titel.textContent = aufgabe.titel;
  text.appendChild(titel);

  // Wer ist zuständig? Kleine Familien-Symbole
  var wer = zustaendigePersonen(aufgabe);
  if (wer.length) {
    var gruppe = document.createElement('span');
    gruppe.className = 'zustaendig';
    wer.forEach(function (p) {
      var a = document.createElement('span');
      a.className = 'avatar avatar-mini';
      a.style.background = p.farbe;
      a.textContent = p.symbol;
      a.title = p.name;
      gruppe.appendChild(a);
    });
    text.appendChild(gruppe);
  }

  var f = faelligAnzeige(aufgabe);
  if (f.text && !aufgabe.erledigt) {
    var faellig = document.createElement('span');
    faellig.className = 'faellig' + (f.art ? ' faellig-' + f.art : '');
    faellig.textContent = f.text;
    text.appendChild(faellig);
  }
  text.addEventListener('click', function () { oeffneAufgabe(aufgabe); });

  zeile.appendChild(kreis);
  zeile.appendChild(text);
  return zeile;
}

// =====================================================================
// Abhaken
// =====================================================================

async function aufgabeUmschalten(aufgabe) {
  var neu = !aufgabe.erledigt;
  var vorher = aufgabe.erledigt_am;
  aufgabe.erledigt = neu;
  aufgabe.erledigt_am = neu ? new Date().toISOString() : null;
  zeichneAufgaben();

  var geklappt = await speichere(function () {
    return db.from('aufgaben').update({ erledigt: neu, erledigt_am: aufgabe.erledigt_am }).eq('id', aufgabe.id);
  });
  if (!geklappt) {
    aufgabe.erledigt = !neu;               // Anzeige zurücksetzen
    aufgabe.erledigt_am = vorher;
    zeichneAufgaben();
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler',
      aktuelleSeite === 'heute' ? 'heute-aufgaben-hinweis' : 'aufgaben-karten-hinweis');
    return;
  }
  ladeAufgaben();
}

// =====================================================================
// Editor: neue Aufgabe oder bestehende ändern
// =====================================================================

function oeffneAufgabe(aufgabe) {
  aufgabeImEditor = aufgabe || null;
  el('aufgabe-editor-titel').textContent = aufgabe ? 'Aufgabe bearbeiten' : 'Neue Aufgabe';
  el('aufgabe-eingabe').value = aufgabe ? aufgabe.titel : '';
  el('aufgabe-loeschen').hidden = !aufgabe;
  waehleFaellig(aufgabe ? aufgabe.faellig : null);
  // Neue Aufgabe aus einer gefilterten Ansicht: Person schon vorwählen
  aufgabeWer = aufgabe ? (aufgabe.zustaendig || []).slice() : (aufgabenFilter ? [aufgabenFilter] : []);
  zeichneWerAuswahl();
  zeigeHinweis('', 'info', 'aufgabe-hinweis');
  el('aufgabe-editor').hidden = false;
  if (!aufgabe) el('aufgabe-eingabe').focus();
  aufgabeAktivitaet();
}

function schliesseAufgabe() {
  aufgabeImEditor = null;
  el('aufgabe-editor').hidden = true;
  el('aufgabe-eingabe').blur();
  clearTimeout(aufgabeTimer);
}

// Nach 60 Sekunden ohne Bedienung zurück zur Übersicht
function aufgabeAktivitaet() {
  clearTimeout(aufgabeTimer);
  aufgabeTimer = setTimeout(schliesseAufgabe, 60 * 1000);
}

// Fälligkeit wählen und die passende Schaltfläche hervorheben
function waehleFaellig(text) {
  aufgabeFaellig = text || null;
  var h = heuteBeginn();
  var werte = {
    heute: datumText(h),
    morgen: datumText(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1)),
    samstag: datumText(naechsterSamstag()),
    ohne: null
  };
  var passt = false;
  Array.prototype.forEach.call(document.querySelectorAll('#faellig-auswahl [data-faellig]'), function (k) {
    var gewaehlt = werte[k.getAttribute('data-faellig')] === aufgabeFaellig;
    k.classList.toggle('gewaehlt', gewaehlt);
    if (gewaehlt) passt = true;
  });
  el('aufgabe-datum').value = aufgabeFaellig || '';
  el('aufgabe-datum').classList.toggle('gewaehlt', !passt && !!aufgabeFaellig);
}

async function aufgabeSpeichern(ereignis) {
  ereignis.preventDefault();
  var titel = el('aufgabe-eingabe').value.trim();
  if (!titel) {
    zeigeHinweis('Bitte eintragen, was zu tun ist', 'info', 'aufgabe-hinweis');
    return;
  }
  var daten = { titel: titel, faellig: aufgabeFaellig, zustaendig: aufgabeWer };
  var bestehend = aufgabeImEditor;

  zeigeHinweis('Speichere …', 'info', 'aufgabe-hinweis');
  var geklappt = await speichere(function () {
    return bestehend
      ? db.from('aufgaben').update(daten).eq('id', bestehend.id)
      : db.from('aufgaben').insert(daten);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'aufgabe-hinweis');
    return;
  }
  schliesseAufgabe();
  ladeAufgaben();
}

async function aufgabeLoeschen() {
  if (!aufgabeImEditor) return;
  var id = aufgabeImEditor.id;
  var geklappt = await speichere(function () {
    return db.from('aufgaben').delete().eq('id', id);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'aufgabe-hinweis');
    return;
  }
  schliesseAufgabe();
  ladeAufgaben();
}

function richteAufgabenEin() {
  el('aufgabe-neu').addEventListener('click', function () { oeffneAufgabe(null); });
  el('aufgabe-form').addEventListener('submit', aufgabeSpeichern);
  el('aufgabe-schliessen').addEventListener('click', schliesseAufgabe);
  el('aufgabe-loeschen').addEventListener('click', aufgabeLoeschen);
  el('aufgabe-eingabe').addEventListener('input', aufgabeAktivitaet);
  el('aufgabe-editor').addEventListener('click', function (ereignis) {
    if (ereignis.target === el('aufgabe-editor')) schliesseAufgabe();
  });

  Array.prototype.forEach.call(document.querySelectorAll('#faellig-auswahl [data-faellig]'), function (k) {
    k.addEventListener('click', function () {
      aufgabeAktivitaet();
      var h = heuteBeginn();
      var art = k.getAttribute('data-faellig');
      if (art === 'heute') waehleFaellig(datumText(h));
      if (art === 'morgen') waehleFaellig(datumText(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1)));
      if (art === 'samstag') waehleFaellig(datumText(naechsterSamstag()));
      if (art === 'ohne') waehleFaellig(null);
    });
  });
  el('aufgabe-datum').addEventListener('change', function () {
    aufgabeAktivitaet();
    waehleFaellig(el('aufgabe-datum').value || null);
  });
}

// =====================================================================
// Zuständigkeit
// =====================================================================

function haushalt() {
  return (typeof personen !== 'undefined' ? personen : []).filter(function (p) { return p.im_haushalt; });
}

function personName(id) {
  var p = haushalt().filter(function (x) { return x.id === id; })[0];
  return p ? p.name : '';
}

// Zuständige Personen einer Aufgabe (gelöschte Personen werden ignoriert)
function zustaendigePersonen(aufgabe) {
  var ids = aufgabe.zustaendig || [];
  return haushalt().filter(function (p) { return ids.indexOf(p.id) !== -1; });
}

// Auswahl im Editor: Familien-Symbole zum An- und Abwählen (mehrere möglich)
function zeichneWerAuswahl() {
  var box = el('wer-auswahl');
  box.innerHTML = '';
  var leute = haushalt();
  if (leute.length === 0) {
    var hinweis = document.createElement('p');
    hinweis.className = 'einstellung-info';
    hinweis.textContent = 'Tragt unter „Familie“ eure Familienmitglieder ein, dann könnt ihr hier zuweisen.';
    box.appendChild(hinweis);
    return;
  }
  leute.forEach(function (p) {
    var k = document.createElement('button');
    k.type = 'button';
    var gewaehlt = aufgabeWer.indexOf(p.id) !== -1;
    k.className = 'chip wer-chip' + (gewaehlt ? ' gewaehlt' : '');
    var a = document.createElement('span');
    a.className = 'avatar avatar-mini';
    a.style.background = p.farbe;
    a.textContent = p.symbol;
    k.appendChild(a);
    k.appendChild(document.createTextNode(p.name));
    k.addEventListener('click', function () {
      aufgabeAktivitaet();
      if (gewaehlt) aufgabeWer = aufgabeWer.filter(function (id) { return id !== p.id; });
      else aufgabeWer.push(p.id);
      zeichneWerAuswahl();
    });
    box.appendChild(k);
  });
}

// Filter-Reihe oben auf der Aufgaben-Seite: Alle | Personen
function zeichneAufgabenFilter() {
  var box = el('aufgaben-filter');
  if (!box) return;
  var leute = haushalt();
  box.hidden = leute.length === 0;
  box.innerHTML = '';
  if (box.hidden) return;

  function knopf(id, inhalt, avatarPerson) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'chip wer-chip' + (aufgabenFilter === id ? ' gewaehlt' : '');
    if (avatarPerson) {
      var a = document.createElement('span');
      a.className = 'avatar avatar-mini';
      a.style.background = avatarPerson.farbe;
      a.textContent = avatarPerson.symbol;
      k.appendChild(a);
    }
    k.appendChild(document.createTextNode(inhalt));
    k.addEventListener('click', function () { setzeAufgabenFilter(id, true); });
    box.appendChild(k);
  }
  knopf(null, 'Alle');
  leute.forEach(function (p) { knopf(p.id, p.name, p); });
}

function setzeAufgabenFilter(id, umschalten) {
  // in der Filterzeile hebt ein erneuter Klick auf dieselbe Person den Filter wieder auf ("Alle")
  aufgabenFilter = (umschalten && id && id === aufgabenFilter) ? null : id;
  zeichneAufgaben();
}
