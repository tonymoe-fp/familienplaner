// Familienplaner – Datensicherung (Schritt A4)
// Sichert alle Tabellen des Planers (Einkauf, Essen, Aufgaben, Familie, Routinen, Ausflüge …)
// als JSON-Datei und kann eine solche Datei wieder einspielen.
// Benutzt Helfer aus app.js: el, db, mitZeitlimit, speichere, zeigeHinweis

var SICHERUNG_TABELLEN = ['einkauf', 'gerichte', 'essensplan', 'artikel', 'aufgaben', 'personen', 'routinen', 'routinen_erledigt', 'essenstage',
                          'ausflugsziele', 'ausfluege', 'tipps_status', 'besondere_tage', 'einkauf_bereiche',
                          'stundenplaene', 'kita_termine', 'termine_ausgeblendet',
                          'belohnungs_ziele', 'belohnungs_haken', 'belohnungs_verdient', 'belohnungs_auszahlungen'];
var SICHERUNG_FAELLIG_TAGE = 30;

var sicherungDatei = null;       // vorbereitete Datei (zwischen Schritt 1 und 2)
var einspielDaten = null;        // eingelesene Sicherung (vor dem Bestätigen)
var letzteSicherung = null;      // Datum der letzten Sicherung (aus Tabelle "meta")

function datumKurz(d) {
  return d.getDate() + '. ' + MONAT_KURZ[d.getMonth()] + ' ' + d.getFullYear();
}

function sicherungsHinweis(text, art) {
  zeigeHinweis(text, art, 'sicherung-hinweis');
}

// ---------------------------------------------------------------------
// Sichern – Schritt 1: Daten holen und Datei vorbereiten
// ---------------------------------------------------------------------

async function sicherungVorbereiten() {
  sicherungsHinweis('Lade Daten …', 'info');
  try {
    var abfragen = SICHERUNG_TABELLEN.map(function (t) { return db.from(t).select('*'); });
    var ergebnisse = await mitZeitlimit(Promise.all(abfragen), 20000);

    var inhalt = { app: 'familienplaner', format: 1, erstellt: new Date().toISOString(), tabellen: {} };
    var zusammenfassung = [];
    for (var i = 0; i < SICHERUNG_TABELLEN.length; i++) {
      if (ergebnisse[i].error) throw ergebnisse[i].error;
      inhalt.tabellen[SICHERUNG_TABELLEN[i]] = ergebnisse[i].data;
      zusammenfassung.push(ergebnisse[i].data.length + ' ' + SICHERUNG_TABELLEN[i]);
    }

    var heute = new Date();
    var name = 'familienplaner-sicherung-' + heute.getFullYear() + '-'
      + zweistellig(heute.getMonth() + 1) + '-' + zweistellig(heute.getDate()) + '.json';
    sicherungDatei = new File([JSON.stringify(inhalt, null, 2)], name, { type: 'application/json' });

    el('sicherung-speichern').hidden = false;
    sicherungsHinweis('Bereit: ' + zusammenfassung.join(', ') + '. Jetzt „Datei speichern“ tippen.', 'info');
  } catch (fehler) {
    console.log('Fehler bei der Sicherung:', fehler);
    sicherungsHinweis('Sicherung fehlgeschlagen – keine Internetverbindung?', 'fehler');
  }
}

// ---------------------------------------------------------------------
// Sichern – Schritt 2: Datei weitergeben (eigener Fingertipp nötig,
// weil iPadOS das Teilen-Menü nur direkt nach einem Tippen öffnet)
// ---------------------------------------------------------------------

async function sicherungSpeichern() {
  if (!sicherungDatei) return;
  try {
    if (navigator.canShare && navigator.canShare({ files: [sicherungDatei] })) {
      // iPad/iPhone: Teilen-Menü -> "In Dateien sichern" oder AirDrop
      await navigator.share({ files: [sicherungDatei], title: 'Familienplaner-Sicherung' });
    } else {
      // Mac/PC: normaler Download
      var link = document.createElement('a');
      link.href = URL.createObjectURL(sicherungDatei);
      link.download = sicherungDatei.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  } catch (fehler) {
    if (fehler && fehler.name === 'AbortError') {
      sicherungsHinweis('Abgebrochen – nichts gespeichert', 'info');
      return;
    }
    console.log('Fehler beim Speichern der Datei:', fehler);
    sicherungsHinweis('Datei konnte nicht gespeichert werden', 'fehler');
    return;
  }

  el('sicherung-speichern').hidden = true;
  sicherungDatei = null;
  await speichere(function () {
    return db.from('meta').upsert({ schluessel: 'letzte_sicherung', wert: new Date().toISOString() });
  });
  letzteSicherung = new Date();
  zeichneSicherungStatus();
  sicherungsHinweis('Gesichert', 'info');
}

// ---------------------------------------------------------------------
// Einspielen: Datei wählen, prüfen, nach Bestätigung zurückschreiben.
// Bestehende Einträge bleiben erhalten; gleiche Einträge werden überschrieben.
// ---------------------------------------------------------------------

function sicherungEinlesen(ereignis) {
  var datei = ereignis.target.files && ereignis.target.files[0];
  ereignis.target.value = '';                  // gleiche Datei später erneut wählbar
  if (!datei) return;

  var leser = new FileReader();
  leser.onload = function () {
    try {
      var inhalt = JSON.parse(leser.result);
      if (inhalt.app !== 'familienplaner' || !inhalt.tabellen) throw new Error('keine Planer-Sicherung');
      einspielDaten = inhalt;
      var teile = SICHERUNG_TABELLEN.map(function (t) {
        return (inhalt.tabellen[t] ? inhalt.tabellen[t].length : 0) + ' ' + t;
      });
      el('einspielen-bestaetigen').hidden = false;
      sicherungsHinweis('Sicherung vom ' + datumKurz(new Date(inhalt.erstellt)) + ': ' + teile.join(', ')
        + '. Zum Einspielen bestätigen.', 'info');
    } catch (fehler) {
      einspielDaten = null;
      sicherungsHinweis('Diese Datei ist keine Familienplaner-Sicherung', 'fehler');
    }
  };
  leser.readAsText(datei);
}

async function sicherungEinspielen() {
  if (!einspielDaten) return;
  var t = einspielDaten.tabellen;
  sicherungsHinweis('Spiele ein …', 'info');

  // Lieblingsgerichte: nur Namen ergänzen, die es in der Datenbank noch nicht gibt
  // Ausflugsziele: gleiche ID überschreiben; gleicher Name mit anderer ID (z. B. Startliste) überspringen
  var vorhandeneNamen, vorhandeneZiele;
  try {
    var aktuell = await mitZeitlimit(Promise.all([
      db.from('gerichte').select('name'),
      db.from('ausflugsziele').select('id,name')
    ]));
    if (aktuell[0].error) throw aktuell[0].error;
    if (aktuell[1].error) throw aktuell[1].error;
    vorhandeneNamen = aktuell[0].data.map(function (g) { return g.name.toLowerCase(); });
    vorhandeneZiele = aktuell[1].data;
  } catch (fehler) {
    sicherungsHinweis('Einspielen abgebrochen – keine Internetverbindung?', 'fehler');
    return;
  }
  var neueGerichte = (t.gerichte || []).filter(function (g) {
    return vorhandeneNamen.indexOf(g.name.toLowerCase()) === -1;
  });

  var zieleNachName = {};
  vorhandeneZiele.forEach(function (z) { zieleNachName[z.name.toLowerCase()] = z.id; });
  var ziele = (t.ausflugsziele || []).filter(function (z) {
    var id = zieleNachName[z.name.toLowerCase()];
    return !id || id === z.id;
  });
  var gueltigeZielIds = vorhandeneZiele.map(function (z) { return z.id; })
    .concat(ziele.map(function (z) { return z.id; }));
  var ausfluegeNeu = (t.ausfluege || []).map(function (a) {
    var kopie = {};
    for (var k in a) kopie[k] = a[k];
    if (kopie.ziel_id && gueltigeZielIds.indexOf(kopie.ziel_id) === -1) {
      kopie.ziel_id = null;                               // Ziel gibt es nicht mehr: Verknüpfung lösen
    }
    return kopie;
  });

  // Leere Tabellen überspringen
  var schritte = [];
  if (t.einkauf && t.einkauf.length) schritte.push(function () { return db.from('einkauf').upsert(t.einkauf, { onConflict: 'id' }); });
  if (t.essensplan && t.essensplan.length) schritte.push(function () { return db.from('essensplan').upsert(t.essensplan, { onConflict: 'datum,mahlzeit' }); });
  if (t.artikel && t.artikel.length) schritte.push(function () { return db.from('artikel').upsert(t.artikel, { onConflict: 'schluessel' }); });
  if (t.personen && t.personen.length) schritte.push(function () { return db.from('personen').upsert(t.personen, { onConflict: 'id' }); });
  if (t.essenstage && t.essenstage.length) schritte.push(function () { return db.from('essenstage').upsert(t.essenstage, { onConflict: 'datum' }); });
  if (t.routinen && t.routinen.length) schritte.push(function () { return db.from('routinen').upsert(t.routinen, { onConflict: 'id' }); });
  if (t.routinen_erledigt && t.routinen_erledigt.length) schritte.push(function () { return db.from('routinen_erledigt').upsert(t.routinen_erledigt, { onConflict: 'routine_id,datum,person' }); });
  if (t.aufgaben && t.aufgaben.length) schritte.push(function () { return db.from('aufgaben').upsert(t.aufgaben, { onConflict: 'id' }); });
  if (t.termine_ausgeblendet && t.termine_ausgeblendet.length) schritte.push(function () { return db.from('termine_ausgeblendet').upsert(t.termine_ausgeblendet, { onConflict: 'id' }); });
  if (t.belohnungs_ziele && t.belohnungs_ziele.length) schritte.push(function () { return db.from('belohnungs_ziele').upsert(t.belohnungs_ziele, { onConflict: 'id' }); });
  if (t.belohnungs_haken && t.belohnungs_haken.length) schritte.push(function () { return db.from('belohnungs_haken').upsert(t.belohnungs_haken, { onConflict: 'id' }); });
  if (t.belohnungs_verdient && t.belohnungs_verdient.length) schritte.push(function () { return db.from('belohnungs_verdient').upsert(t.belohnungs_verdient, { onConflict: 'id' }); });
  if (t.belohnungs_auszahlungen && t.belohnungs_auszahlungen.length) schritte.push(function () { return db.from('belohnungs_auszahlungen').upsert(t.belohnungs_auszahlungen, { onConflict: 'id' }); });
  if (t.stundenplaene && t.stundenplaene.length) schritte.push(function () { return db.from('stundenplaene').upsert(t.stundenplaene, { onConflict: 'person' }); });
  if (t.kita_termine && t.kita_termine.length) schritte.push(function () { return db.from('kita_termine').upsert(t.kita_termine, { onConflict: 'id' }); });
  if (t.einkauf_bereiche && t.einkauf_bereiche.length) schritte.push(function () { return db.from('einkauf_bereiche').upsert(t.einkauf_bereiche, { onConflict: 'schluessel' }); });
  if (t.besondere_tage && t.besondere_tage.length) schritte.push(function () { return db.from('besondere_tage').upsert(t.besondere_tage, { onConflict: 'id' }); });
  if (ziele.length) schritte.push(function () { return db.from('ausflugsziele').upsert(ziele, { onConflict: 'id' }); });
  if (ausfluegeNeu.length) schritte.push(function () { return db.from('ausfluege').upsert(ausfluegeNeu, { onConflict: 'id' }); });
  if (t.tipps_status && t.tipps_status.length) schritte.push(function () { return db.from('tipps_status').upsert(t.tipps_status, { onConflict: 'uid' }); });
  if (neueGerichte.length) schritte.push(function () { return db.from('gerichte').insert(neueGerichte); });

  for (var i = 0; i < schritte.length; i++) {
    var geklappt = await speichere(schritte[i]);
    if (!geklappt) {
      sicherungsHinweis('Einspielen abgebrochen – keine Internetverbindung? Einfach nochmal versuchen.', 'fehler');
      return;
    }
  }

  einspielDaten = null;
  el('einspielen-bestaetigen').hidden = true;
  sicherungsHinweis('Sicherung eingespielt', 'info');
  ladeEinkauf();
  ladeEssen();
  ladeAufgaben();
  ladeAusfluege();
  ladeBesondereTage();
  ladeAusgeblendete();
  ladeBelohnungen();
}

// ---------------------------------------------------------------------
// Erinnerung: Wann wurde zuletzt gesichert?
// ---------------------------------------------------------------------

async function pruefeSicherung() {
  try {
    var ergebnis = await mitZeitlimit(
      db.from('meta').select('wert').eq('schluessel', 'letzte_sicherung')
    );
    if (ergebnis.error) throw ergebnis.error;
    letzteSicherung = ergebnis.data.length ? new Date(ergebnis.data[0].wert) : null;
  } catch (fehler) {
    console.log('Fehler beim Prüfen der Sicherung:', fehler);
    return;
  }
  zeichneSicherungStatus();
}

function sicherungFaellig() {
  if (!letzteSicherung) return true;
  return Date.now() - letzteSicherung.getTime() > SICHERUNG_FAELLIG_TAGE * 24 * 60 * 60 * 1000;
}

function zeichneSicherungStatus() {
  el('sicherung-stand').textContent = letzteSicherung
    ? 'Letzte Sicherung: ' + datumKurz(letzteSicherung)
    : 'Noch keine Sicherung erstellt';
  el('sicherung-faellig').hidden = !sicherungFaellig();
}

function richteSicherungEin() {
  el('sicherung-erstellen').addEventListener('click', sicherungVorbereiten);
  el('sicherung-speichern').addEventListener('click', sicherungSpeichern);
  el('sicherung-datei').addEventListener('change', sicherungEinlesen);
  el('einspielen-waehlen').addEventListener('click', function () { el('sicherung-datei').click(); });
  el('einspielen-bestaetigen').addEventListener('click', sicherungEinspielen);
  el('sicherung-faellig').addEventListener('click', oeffneEinstellungen);
  setInterval(pruefeSicherung, 6 * 60 * 60 * 1000);   // alle 6 Stunden nachsehen
}
