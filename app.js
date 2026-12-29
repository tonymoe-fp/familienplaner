// Familienplaner – App-Logik
// Etappe 1: Uhr, Datum, Technik-Check
// Etappe 2: Anmeldung + gemeinsame Einkaufsliste mit Live-Abgleich
// Etappe 4: Essensplan fürs Wochenende (Logik in essen.js)
// Etappe 5: Nachtmodus und Geräte-Einstellungen (Logik in nacht.js)
// Paket A: Feiertage + Schulkalender, Wetter (wetter.js), häufige Artikel (haeufig.js),
//          Datensicherung (sicherung.js)
// Zusatz:  Aufgaben mit Fälligkeit (aufgaben.js)
// Ausbau:  Familienmitglieder und Geburtstage (personen.js),
//          Dashboard "Heute" und Untermenüs (dashboard.js),
//          Routinen und Tagesplan (routinen.js), Wochenübersicht (woche.js),
//          Familientage (essen.js) und Zutaten (zutaten.js),
//          Ausflüge und Veranstaltungstipps (tipps.js)
// Etappe 3: Termine aus dem iCloud-Kalender (über die Supabase-Funktion "kalender")

var APP_VERSION = '1.19.1';

// Unerwartete Fehler in der Fußzeile anzeigen, damit man sie sieht (und per Screenshot melden kann)
window.addEventListener('error', function (e) {
  try {
    var datei = (e.filename || '').split('/').pop().split('?')[0];
    var ziel = document.getElementById('status');
    if (ziel) {
      ziel.textContent = '⚠ Fehler: ' + e.message + (datei ? ' (' + datei + ':' + e.lineno + ')' : '');
      ziel.className = 'stand-fehler';
    }
  } catch (_) { /* nichts weiter tun */ }
});

var db = null;               // Verbindung zu Supabase
var einkaufListe = [];       // aktueller Stand der Einkaufsliste
var liveAbgleichLaeuft = false;
var speichertGerade = false;     // verhindert doppeltes Speichern bei Doppel-Tippen
var letzterStand = '–';          // Uhrzeit des letzten erfolgreichen Ladens
var hinweisTimer = {};           // pro Hinweis-Feld ein eigener Timer
var termine = [];                // Termine der nächsten Tage (aus der Funktion "kalender")
var termineStand = null;         // Zeitpunkt des letzten erfolgreichen Abrufs
var termineFehler = false;
var termineWarnung = false;      // z. B. Schulkalender gerade nicht erreichbar
var letzteMinute = -1;

// =====================================================================
// Uhr und Datum
// =====================================================================

function aktualisiereUhr() {
  var jetzt = new Date();
  document.getElementById('uhr').textContent =
    jetzt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  document.getElementById('datum').textContent =
    jetzt.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

  pruefeNacht(jetzt);

  // Einmal pro Minute die Termine neu zeichnen (vergangene ausgrauen, Tageswechsel)
  if (jetzt.getMinutes() !== letzteMinute) {
    letzteMinute = jetzt.getMinutes();
    zeichneTermine();
    zeichneEssen();                     // springt montags aufs nächste Wochenende
    zeichneAufgaben();                  // "heute"/"überfällig" nach Mitternacht aktualisieren
    if (jetzt.getHours() === 0 && jetzt.getMinutes() === 0) ladeRoutinen();   // neuer Tag = frische Routinen
  }
}

// =====================================================================
// Kleine Helfer
// =====================================================================

function el(id) {
  return document.getElementById(id);
}

function setzeStatus(text) {
  el('status').textContent = text;
}

// Zeigt eine Meldung direkt dort, wo die Aktion passiert; verschwindet nach 5 Sekunden
// ziel: id des Hinweis-Felds (Standard: Einkaufsliste)
function zeigeHinweis(text, art, ziel) {
  ziel = ziel || 'einkauf-hinweis';
  var hinweis = el(ziel);
  hinweis.textContent = text;
  hinweis.className = 'hinweis ' + (art === 'fehler' ? 'hinweis-fehler' : '');
  clearTimeout(hinweisTimer[ziel]);
  if (text && text !== 'Speichere …') {
    hinweisTimer[ziel] = setTimeout(function () { hinweis.textContent = ''; }, 5000);
  }
}

// Bricht eine Anfrage ab, wenn sie zu lange dauert (Standard 8 Sekunden, z. B. im Flugmodus)
function mitZeitlimit(anfrage, millisekunden) {
  var zeitlimit = new Promise(function (_, ablehnen) {
    setTimeout(function () { ablehnen(new Error('Zeitüberschreitung')); }, millisekunden || 8000);
  });
  return Promise.race([anfrage, zeitlimit]);
}

function uhrzeitJetzt() {
  return new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function zeigeTechnikCheck() {
  var teile = [];
  var supabaseOk = window.supabase && typeof window.supabase.createClient === 'function';
  teile.push(supabaseOk ? 'Supabase ✓' : 'Supabase ✗');
  teile.push(window.navigator.standalone === true ? 'Home-Bildschirm-App' : 'Safari-Tab');
  el('technik-check').textContent = teile.join(' · ');
}

// =====================================================================
// Anmeldung
// =====================================================================

async function pruefeAnmeldung() {
  var ergebnis = await db.auth.getSession();
  if (ergebnis.data && ergebnis.data.session) {
    nachAnmeldung();
  } else {
    el('login').hidden = false;
  }
}

async function anmelden(ereignis) {
  ereignis.preventDefault();
  el('login-fehler').textContent = '';

  var ergebnis = await db.auth.signInWithPassword({
    email: el('login-email').value.trim(),
    password: el('login-passwort').value
  });

  if (ergebnis.error) {
    el('login-fehler').textContent = 'Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.';
    return;
  }
  el('login').hidden = true;
  el('login-passwort').value = '';
  nachAnmeldung();
}

async function abmelden() {
  await db.auth.signOut();
  window.location.reload();
}

function nachAnmeldung() {
  el('abmelden').hidden = false;
  ladeTermine();
  ladeEinkauf();
  ladeEssen();
  ladeAufgaben();
  ladePersonen();
  ladeRoutinen();
  ladeAusfluege();
  ladeBesondereTage();
  ladeBereiche();
  ladeStundenplaene();
  ladeAusgeblendete();
  ladeBelohnungen();
  ladeTipps(false);                     // für das Abzeichen „neue Tipps“
  pruefeSicherung();
  starteLiveAbgleich();
}

// =====================================================================
// Einkaufsliste
// =====================================================================

async function ladeEinkauf() {
  var ergebnis;
  try {
    ergebnis = await mitZeitlimit(
      db.from('einkauf').select('*').order('erstellt_am', { ascending: true })
    );
  } catch (fehler) {
    ergebnis = { error: fehler };
  }

  if (ergebnis.error) {
    setzeStatus('Keine Verbindung · letzter Stand ' + letzterStand);
    console.log('Fehler beim Laden:', ergebnis.error);
    return;
  }
  einkaufListe = ergebnis.data;
  zeichneEinkauf();
  ladeArtikel();                        // häufige Artikel auffrischen
  letzterStand = uhrzeitJetzt();
  setzeStatus('Aktuell · ' + letzterStand);
}

function zeichneEinkauf() {
  var liste = el('einkauf-liste');
  liste.innerHTML = '';
  heuteEinkauf();                       // Dashboard mitziehen
  zeichneHaeufig();                     // Schnellauswahl ohne Artikel, die schon offen sind

  var offen = einkaufListe.filter(function (e) { return !e.erledigt; });
  var erledigt = einkaufListe.filter(function (e) { return e.erledigt; });

  if (offen.length === 0 && erledigt.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'Alles da. Neues oben eintippen.';
    liste.appendChild(leer);
  }

  function zeileFuer(eintrag) {
    var zeile = document.createElement('li');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'eintrag' + (eintrag.erledigt ? ' erledigt' : '') + (einkaufSortieren && !eintrag.erledigt ? ' eintrag-sortieren' : '');
    knopf.textContent = eintrag.text;   // Abhak-Kreis kommt aus der Gestaltung; textContent = sicher gegen eingeschleusten Code
    knopf.addEventListener('click', function () {
      if (einkaufSortieren && !eintrag.erledigt) oeffneBereichWahl(eintrag);   // Bereich ändern
      else umschalten(eintrag);
    });
    zeile.appendChild(knopf);
    liste.appendChild(zeile);
  }

  // Offene Einträge nach Bereichen in Ladenreihenfolge (einkauf-bereiche.js)
  var gruppen = einkaufNachBereichen(offen);
  gruppen.forEach(function (g, i) {
    liste.appendChild(bereichKopf(g.bereich, g.eintraege.length, i === 0, i === gruppen.length - 1));
    g.eintraege.forEach(zeileFuer);
  });
  if (erledigt.length) {
    var kopf = document.createElement('li');
    kopf.className = 'bereich-kopf bereich-erledigt';
    kopf.textContent = 'Erledigt';
    liste.appendChild(kopf);
    erledigt.forEach(zeileFuer);
  }
  el('einkauf-sortieren').hidden = offen.length === 0 && !einkaufSortieren;

  el('aufraeumen').hidden = erledigt.length === 0;
}

// Führt eine Datenbank-Aktion aus und liefert true (geklappt) oder false (Fehler/offline/zu langsam)
async function speichere(aktion) {
  if (navigator.onLine === false) return false;   // offline: gar nicht erst versuchen
  try {
    var ergebnis = await mitZeitlimit(aktion());
    if (ergebnis.error) {
      console.log('Fehler beim Speichern:', ergebnis.error);
      return false;
    }
    return true;
  } catch (fehler) {
    console.log('Fehler beim Speichern:', fehler);
    return false;
  }
}

// Eintrag aus dem Eingabefeld der Einkaufsseite
function hinzufuegen(ereignis) {
  ereignis.preventDefault();
  eintragen(el('einkauf-eingabe').value, el('einkauf-eingabe'), 'einkauf-hinweis');
}

// Gemeinsamer Weg für Eingabefelder (Einkaufsseite, Dashboard) und Schnellauswahl
// eingabe: Eingabefeld, das nach Erfolg geleert wird (oder null)
// hinweisZiel: wo Meldungen erscheinen (Standard: Einkaufsseite)
async function eintragen(rohtext, eingabe, hinweisZiel) {
  if (speichertGerade) return;          // Doppel-Tippen ignorieren

  var text = rohtext.trim();
  if (!text) return;

  // Doppelte offene Einträge vermeiden ("Milch" und "milch")
  var schonDa = einkaufListe.some(function (e) {
    return !e.erledigt && e.text.toLowerCase() === text.toLowerCase();
  });
  if (schonDa) {
    if (eingabe) eingabe.value = '';
    zeigeHinweis('„' + text + '“ steht schon auf der Liste', 'info', hinweisZiel);
    return;
  }

  speichertGerade = true;
  zeigeHinweis('Speichere …', 'info', hinweisZiel);
  var geklappt = await speichere(function () {
    return db.from('einkauf').insert({ text: text });
  });
  speichertGerade = false;

  if (!geklappt) {
    // Text bleibt im Feld stehen, damit nichts verloren geht
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', hinweisZiel);
    return;
  }
  if (eingabe) eingabe.value = '';      // erst nach Erfolg leeren
  zeigeHinweis('', 'info', hinweisZiel);
  await artikelMerken(text);            // für die Schnellauswahl mitzählen
  ladeEinkauf();
}

async function umschalten(eintrag) {
  var neu = !eintrag.erledigt;

  // Sofort anzeigen, dann speichern
  eintrag.erledigt = neu;
  zeichneEinkauf();

  var geklappt = await speichere(function () {
    return db.from('einkauf')
      .update({ erledigt: neu, erledigt_am: neu ? new Date().toISOString() : null })
      .eq('id', eintrag.id);
  });

  if (!geklappt) {
    eintrag.erledigt = !neu;            // Anzeige zurücksetzen
    zeichneEinkauf();
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler');
    return;
  }
  ladeEinkauf();
}

async function aufraeumen() {
  var geklappt = await speichere(function () {
    return db.from('einkauf').delete().eq('erledigt', true);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler');
    return;
  }
  ladeEinkauf();
}

// =====================================================================
// Termine (iCloud-Kalender über die Supabase-Funktion "kalender")
// =====================================================================

var WOCHENTAG_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
var MONAT_KURZ = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];

// Letzten Stand aus dem Gerätespeicher holen, damit nach einem Neustart
// ohne Internet nicht alles leer ist
function ladeTermineAusSpeicher() {
  try {
    var gespeichert = JSON.parse(localStorage.getItem('termine-cache') || 'null');
    if (gespeichert && gespeichert.termine) {
      termine = gespeichert.termine;
      termineStand = new Date(gespeichert.stand);
    }
  } catch (_) { /* Speicher nicht verfügbar – egal */ }
}

async function ladeTermine() {
  try {
    var ergebnis = await mitZeitlimit(db.functions.invoke('kalender'), 20000);
    if (ergebnis.error || !ergebnis.data || ergebnis.data.fehler) {
      throw ergebnis.error || new Error(ergebnis.data ? ergebnis.data.fehler : 'leere Antwort');
    }
    termine = ergebnis.data.termine;
    termineStand = new Date();
    termineFehler = false;
    termineWarnung = !!(ergebnis.data.warnungen && ergebnis.data.warnungen.length);
    try {
      localStorage.setItem('termine-cache', JSON.stringify({ termine: termine, stand: termineStand.toISOString() }));
    } catch (_) { /* Speicher voll oder gesperrt – egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der Termine:', fehler);
    termineFehler = true;
  }
  zeichneTermine();
}

// "2026-12-05T16:30" -> Date in Gerätezeit (ohne Safari-Eigenheiten beim Datumslesen)
function textZuDatum(text) {
  var t = text.split(/[-T:]/).map(Number);
  return new Date(t[0], t[1] - 1, t[2], t[3] || 0, t[4] || 0);
}

function zweistellig(zahl) {
  return (zahl < 10 ? '0' : '') + zahl;
}

function tagesUeberschrift(tag, index) {
  if (index === 0) return 'Heute';
  if (index === 1) return 'Morgen';
  return WOCHENTAG_KURZ[tag.getDay()] + ', ' + tag.getDate() + '. ' + MONAT_KURZ[tag.getMonth()];
}

function zeichneTermine() {
  var liste = el('termine-liste');
  var standText = el('termine-stand');
  if (!liste) return;

  // Stand-Anzeige oben rechts in der Kachel
  if (termineStand) {
    var stand = zweistellig(termineStand.getHours()) + ':' + zweistellig(termineStand.getMinutes());
    standText.textContent = termineFehler ? 'Offline · Stand ' + stand
      : 'Stand ' + stand + (termineWarnung ? ' · Schulkalender fehlt' : '');
  } else {
    standText.textContent = termineFehler ? 'Nicht erreichbar' : 'Lädt …';
  }
  standText.className = 'stand' + (termineFehler ? ' stand-fehler' : '');
  heuteTermine();                       // Dashboard mitziehen
  if (typeof zeichneWoche === 'function') zeichneWoche();

  liste.innerHTML = '';
  if (!termineStand) return;

  var jetzt = new Date();
  var heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());

  // Geburtstage aus der Familienliste dazunehmen
  var alleTermine = ohneAusflugDoppel(termine).concat(geburtstagsTermine(7)).concat(ausflugTermine()).concat(kitaTermine());

  // Vorschau auf den nächsten Geburtstag (in 1–4 Wochen)
  var vorschau = geburtstagsVorschau();
  if (vorschau) {
    var vorschauZeile = document.createElement('li');
    vorschauZeile.className = 'vorschau';
    vorschauZeile.textContent = vorschau;
    liste.appendChild(vorschauZeile);
  }

  for (var i = 0; i < 7; i++) {
    var tagBeginn = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i);
    var tagEnde = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i + 1);

    var amTag = termineFuerTag(alleTermine, tagBeginn, tagEnde);

    if (amTag.length === 0 && i > 0) continue;   // leere Tage (außer heute) weglassen

    var tag = document.createElement('li');
    tag.className = 'tag' + (i === 0 ? ' tag-heute' : '');

    var ueberschrift = document.createElement('div');
    ueberschrift.className = 'tag-titel';
    ueberschrift.textContent = tagesUeberschrift(tagBeginn, i);
    tag.appendChild(ueberschrift);

    if (amTag.length === 0) {
      var leer = document.createElement('div');
      leer.className = 'termin termin-leer';
      leer.textContent = 'Keine Termine';
      tag.appendChild(leer);
    }

    amTag.forEach(function (t) {
      tag.appendChild(terminZeile(t, tagBeginn, i === 0, jetzt));
    });

    liste.appendChild(tag);
  }
}

// Alle Termine, die einen Tag berühren – ganztägige zuerst, dann nach Uhrzeit
function termineFuerTag(alleTermine, tagBeginn, tagEnde) {
  return alleTermine.filter(function (t) {
    var start = textZuDatum(t.start);
    var ende = textZuDatum(t.ende);
    if (ende <= start) ende = new Date(start.getTime() + 60000);
    return start < tagEnde && ende > tagBeginn;
  }).sort(function (a, b) {
    if (a.ganztags !== b.ganztags) return a.ganztags ? -1 : 1;
    return a.start < b.start ? -1 : 1;
  });
}

// Eine Termin-Zeile (wird auf der Termin-Seite und im Dashboard benutzt)
function terminZeile(t, tagBeginn, istHeute, jetzt) {
  var start = textZuDatum(t.start);
  var ende = textZuDatum(t.ende);
  var zeile = document.createElement('div');
  zeile.className = 'termin';
  if (!t.ganztags && ende < jetzt && istHeute) zeile.className += ' termin-vorbei';

  var zeit = document.createElement('span');
  zeit.className = 'termin-zeit' + (t.ganztags ? ' termin-zeit-ganztags' : '');
  if (t.ganztags) zeit.textContent = 'ganztägig';
  else if (start >= tagBeginn) zeit.textContent = zweistellig(start.getHours()) + ':' + zweistellig(start.getMinutes());
  else {
    var bis = document.createElement('span');
    bis.className = 'termin-zeit-bis';
    bis.textContent = 'bis';
    zeit.appendChild(bis);
    zeit.appendChild(document.createTextNode(zweistellig(ende.getHours()) + ':' + zweistellig(ende.getMinutes())));
  }

  var titel = document.createElement('span');
  titel.className = 'termin-titel';
  titel.textContent = t.titel;

  // Herkunft kennzeichnen: Schule, Feiertage und Geburtstage bekommen ein Etikett
  var ETIKETTEN = { schule: 'Schule', feiertag: 'Feiertag', geburtstag: 'Geburtstag', ausflug: 'Ausflug', kita: 'Kita' };
  if (ETIKETTEN[t.quelle]) {
    var etikett = document.createElement('span');
    etikett.className = 'etikett etikett-' + t.quelle;
    etikett.textContent = ETIKETTEN[t.quelle];
    titel.appendChild(etikett);
  }

  zeile.appendChild(zeit);
  zeile.appendChild(titel);

  // Angenommene Ausflüge lassen sich antippen (ändern oder absagen)
  if (t.ausflug) {
    zeile.className += ' termin-klickbar';
    zeile.setAttribute('role', 'button');
    zeile.addEventListener('click', function () { oeffneAusflug(null, t.ausflug); });
  } else if (typeof ausblendbar === 'function' && ausblendbar(t)) {
    // Kalendertermine lassen sich antippen und ausblenden (ausblenden.js)
    zeile.className += ' termin-klickbar';
    zeile.setAttribute('role', 'button');
    zeile.addEventListener('click', function () { oeffneTerminAusblenden(t); });
  }
  return zeile;
}

// =====================================================================
// Live-Abgleich zwischen den Geräten
// =====================================================================

function starteLiveAbgleich() {
  if (liveAbgleichLaeuft) return;
  liveAbgleichLaeuft = true;

  // 1. Sofort-Benachrichtigung bei Änderungen (Realtime)
  db.channel('familienplaner-aenderungen')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'einkauf' }, function () {
      ladeEinkauf();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'essensplan' }, function () {
      ladeEssen();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'gerichte' }, function () {
      ladeEssen();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'aufgaben' }, function () {
      ladeAufgaben();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'personen' }, function () {
      ladePersonen();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'essenstage' }, function () {
      ladeEssen();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'routinen' }, function () {
      ladeRoutinen();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'routinen_erledigt' }, function () {
      ladeRoutinen();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ausfluege' }, function () {
      ladeAusfluege();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tipps_status' }, function () {
      ladeAusfluege();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ausflugsziele' }, function () {
      ladeAusfluege();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'besondere_tage' }, function () {
      ladeBesondereTage();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'einkauf_bereiche' }, function () {
      ladeBereiche();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'stundenplaene' }, function () {
      ladeStundenplaene();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'kita_termine' }, function () {
      ladeStundenplaene();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'termine_ausgeblendet' }, function () {
      ladeAusgeblendete();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'belohnungs_ziele' }, function () { ladeBelohnungen(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'belohnungs_haken' }, function () { ladeBelohnungen(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'belohnungs_verdient' }, function () { ladeBelohnungen(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'belohnungs_auszahlungen' }, function () { ladeBelohnungen(); })
    .subscribe();

  // 2. Sicherheitsnetz: jede Minute neu laden, falls eine Nachricht verloren ging
  setInterval(function () {
    ladeEinkauf();
    ladeEssen();
    ladeAufgaben();
    ladeRoutinen();
    ladeAusfluege();
    ladeBesondereTage();
    ladeBereiche();
    ladeStundenplaene();
    ladeAusgeblendete();
    ladeBelohnungen();
  }, 60 * 1000);

  // 3. Beim Zurückkehren in die App (z. B. iPhone) sofort neu laden
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      ladeEinkauf();
      ladeTermine();
      ladeEssen();
      ladeAufgaben();
      ladePersonen();
      ladeRoutinen();
      ladeAusfluege();
      ladeBesondereTage();
      ladeBereiche();
      ladeStundenplaene();
      ladeAusgeblendete();
      ladeBelohnungen();
    }
  });

  // 4. Sobald das Internet zurück ist, sofort neu laden
  window.addEventListener('online', function () {
    ladeEinkauf();
    ladeTermine();
    ladeEssen();
    ladeAufgaben();
  });

  // 5. Termine alle 10 Minuten neu abrufen
  setInterval(ladeTermine, 10 * 60 * 1000);
}

// =====================================================================
// Start
// =====================================================================

function start() {
  richteNachtEin();
  el('version').textContent = 'Version ' + APP_VERSION;
  aktualisiereUhr();
  setInterval(aktualisiereUhr, 1000);
  zeigeTechnikCheck();
  richteWetterEin();                  // braucht keine Anmeldung

  if (!window.supabase) {
    setzeStatus('Supabase-Bibliothek nicht geladen');
    return;
  }
  if (typeof SUPABASE_URL === 'undefined' || SUPABASE_URL.indexOf('HIER_') === 0) {
    setzeStatus('Bitte config.js ausfüllen');
    return;
  }

  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  ladeTermineAusSpeicher();
  ladeTippsAusSpeicher();
  ladeBesondereTageAusSpeicher();
  ladeBereicheAusSpeicher();
  ladeStundenplaeneAusSpeicher();
  ladeAusgeblendeteAusSpeicher();
  ladeBelohnungenAusSpeicher();
  zeichneTermine();

  el('login-form').addEventListener('submit', anmelden);
  el('einkauf-form').addEventListener('submit', hinzufuegen);
  richteVorschlaegeEin('einkauf-eingabe', 'einkauf-vorschlaege', 'einkauf-hinweis');
  richteVorschlaegeEin('heute-einkauf-eingabe', 'heute-einkauf-vorschlaege', 'heute-einkauf-hinweis');
  el('aufraeumen').addEventListener('click', aufraeumen);
  el('abmelden').addEventListener('click', abmelden);
  richteEssenEin();
  richteSicherungEin();
  richteAufgabenEin();
  richtePersonenEin();
  richteRoutinenEin();
  richteWocheEin();
  richteZutatenEin();
  richteTippsEin();
  richteCountdownEin();
  richteBereicheEin();
  richteStundenplanEin();
  richteAusblendenEin();
  richteBelohnungenEin();
  richteNavigationEin();
  richteMitteilungenEin();
  oeffneSeiteAusLink();               // aus einer Mitteilung geöffnet?

  pruefeAnmeldung();
}

start();
