// Familienplaner – Aufgaben (To-dos) mit Fälligkeit
// Benutzt Helfer aus app.js: el, db, speichere, mitZeitlimit, zeigeHinweis,
// zweistellig, WOCHENTAG_KURZ, MONAT_KURZ; aus essen.js: datumText

var aufgaben = [];
var aufgabenGeladen = false;
var aufgabeImEditor = null;      // null = neue Aufgabe, sonst die bearbeitete
var aufgabeFaellig = null;       // im Editor gewähltes Datum "2026-12-05" oder null
var aufgabeTimer = null;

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

  var sichtbar = aufgaben.filter(function (a) {
    // Erledigtes von gestern ausblenden (falls die App über Mitternacht offen ist)
    return !a.erledigt || new Date(a.erledigt_am) >= heuteBeginn();
  }).sort(aufgabenSortieren);

  if (sichtbar.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'Nichts zu tun 🎉';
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
  var daten = { titel: titel, faellig: aufgabeFaellig };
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
