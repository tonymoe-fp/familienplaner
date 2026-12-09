// Familienplaner – Nachtmodus und Geräte-Einstellungen (Etappe 5)
// Benutzt Helfer aus app.js: el, zweistellig
//
// Die Einstellungen gelten nur für das jeweilige Gerät (gespeichert im
// Gerätespeicher). So schaltet nur das Küchen-iPad nachts ab, nicht das iPhone.

var nachtEinstellungen = null;
var wachBis = 0;                          // nach Antippen bleibt die Übersicht kurz sichtbar
var testBis = 0;                          // "Nachtmodus testen"
var seiteGeladenUm = Date.now();

// Standard: großer Bildschirm (iPad) = Nachtmodus an, Handy = aus
function standardEinstellungen() {
  var grosserBildschirm = Math.max(window.screen.width, window.screen.height) >= 1000;
  return { aktiv: grosserBildschirm, von: '21:30', bis: '06:30' };
}

function ladeNachtEinstellungen() {
  nachtEinstellungen = standardEinstellungen();
  try {
    var gespeichert = JSON.parse(localStorage.getItem('nacht-einstellungen') || 'null');
    if (gespeichert) nachtEinstellungen = gespeichert;
  } catch (_) { /* Speicher nicht verfügbar – Standard benutzen */ }
}

function speichereNachtEinstellungen() {
  try {
    localStorage.setItem('nacht-einstellungen', JSON.stringify(nachtEinstellungen));
  } catch (_) { /* egal */ }
}

function minutenVon(text) {                // "21:30" -> 1290
  var t = text.split(':');
  return Number(t[0]) * 60 + Number(t[1]);
}

function istNacht(jetzt) {
  if (!nachtEinstellungen.aktiv) return false;
  var m = jetzt.getHours() * 60 + jetzt.getMinutes();
  var von = minutenVon(nachtEinstellungen.von);
  var bis = minutenVon(nachtEinstellungen.bis);
  if (von === bis) return false;
  return von > bis ? (m >= von || m < bis) : (m >= von && m < bis);   // über Mitternacht oder nicht
}

// Wird jede Sekunde von der Uhr in app.js aufgerufen
function pruefeNacht(jetzt) {
  var zeigen = Date.now() < testBis || (istNacht(jetzt) && Date.now() > wachBis);
  var nacht = el('nacht');
  if (zeigen) {
    el('nacht-uhr').textContent = zweistellig(jetzt.getHours()) + ':' + zweistellig(jetzt.getMinutes());
    if (nacht.hidden) {
      nacht.hidden = false;
      if (typeof schliesseEditor === 'function' && editorSlot) schliesseEditor();
      if (typeof schliesseAufgabe === 'function') schliesseAufgabe();
      if (typeof schliesseFamilie === 'function') { schliesseFamilie(); schliessePerson(false); }
      if (typeof schliesseRoutinenVerwaltung === 'function') { schliesseRoutinenVerwaltung(); schliesseRoutine(false); }
      if (typeof schliesseZutatenEinkauf === 'function') {
        schliesseZutatenEinkauf(); schliesseGerichteVerwaltung(); schliesseFamilientage();
        if (!el('gericht-editor').hidden) schliesseGericht();
      }
      schliesseEinstellungen();
    }
  } else if (!nacht.hidden) {
    nacht.hidden = true;
  }

  // Einmal pro Nacht zwischen 3:00 und 3:05 neu laden: holt neue Versionen
  // automatisch aufs iPad und hält die App über Wochen frisch
  if (jetzt.getHours() === 3 && jetzt.getMinutes() < 5 &&
      Date.now() - seiteGeladenUm > 60 * 60 * 1000 && navigator.onLine !== false) {
    window.location.reload();
  }
}

// =====================================================================
// Einstellungen-Fenster
// =====================================================================

function oeffneEinstellungen() {
  el('nacht-aktiv').checked = nachtEinstellungen.aktiv;
  el('nacht-von').value = nachtEinstellungen.von;
  el('nacht-bis').value = nachtEinstellungen.bis;
  el('einstellungen').hidden = false;
}

function schliesseEinstellungen() {
  el('einstellungen').hidden = true;
}

function einstellungenUebernehmen() {
  nachtEinstellungen.aktiv = el('nacht-aktiv').checked;
  if (el('nacht-von').value) nachtEinstellungen.von = el('nacht-von').value;
  if (el('nacht-bis').value) nachtEinstellungen.bis = el('nacht-bis').value;
  speichereNachtEinstellungen();
}

function richteNachtEin() {
  ladeNachtEinstellungen();

  // Antippen im Nachtmodus: Übersicht für 60 Sekunden zeigen
  el('nacht').addEventListener('click', function () {
    testBis = 0;
    wachBis = Date.now() + 60 * 1000;
    el('nacht').hidden = true;
  });

  el('einstellungen-oeffnen').addEventListener('click', oeffneEinstellungen);
  el('einstellungen-schliessen').addEventListener('click', schliesseEinstellungen);
  el('einstellungen').addEventListener('click', function (ereignis) {
    if (ereignis.target === el('einstellungen')) schliesseEinstellungen();
  });
  ['nacht-aktiv', 'nacht-von', 'nacht-bis'].forEach(function (id) {
    el(id).addEventListener('change', einstellungenUebernehmen);
  });
  el('nacht-testen').addEventListener('click', function () {
    schliesseEinstellungen();
    wachBis = 0;
    testBis = Date.now() + 10 * 1000;     // 10 Sekunden Nachtansicht
  });
}
