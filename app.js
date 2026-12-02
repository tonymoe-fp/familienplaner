// Familienplaner – App-Logik
// Etappe 1: Uhr, Datum, Technik-Check
// Etappe 2: Anmeldung + gemeinsame Einkaufsliste mit Live-Abgleich

var APP_VERSION = '0.2.1';

var db = null;               // Verbindung zu Supabase
var einkaufListe = [];       // aktueller Stand der Einkaufsliste
var liveAbgleichLaeuft = false;
var speichertGerade = false;     // verhindert doppeltes Speichern bei Doppel-Tippen
var letzterStand = '–';          // Uhrzeit des letzten erfolgreichen Ladens
var hinweisTimer = null;

// =====================================================================
// Uhr und Datum
// =====================================================================

function aktualisiereUhr() {
  var jetzt = new Date();
  document.getElementById('uhr').textContent =
    jetzt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  document.getElementById('datum').textContent =
    jetzt.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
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

// Zeigt eine Meldung direkt unter dem Eingabefeld; verschwindet nach 5 Sekunden
function zeigeHinweis(text, art) {
  var hinweis = el('einkauf-hinweis');
  hinweis.textContent = text;
  hinweis.className = 'hinweis ' + (art === 'fehler' ? 'hinweis-fehler' : '');
  clearTimeout(hinweisTimer);
  if (text && text !== 'Speichere …') {
    hinweisTimer = setTimeout(function () { hinweis.textContent = ''; }, 5000);
  }
}

// Bricht eine Anfrage ab, wenn sie länger als 8 Sekunden dauert (z. B. im Flugmodus)
function mitZeitlimit(anfrage) {
  var zeitlimit = new Promise(function (_, ablehnen) {
    setTimeout(function () { ablehnen(new Error('Zeitüberschreitung')); }, 8000);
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
  ladeEinkauf();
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
  letzterStand = uhrzeitJetzt();
  setzeStatus('Aktuell · ' + letzterStand);
}

function zeichneEinkauf() {
  var liste = el('einkauf-liste');
  liste.innerHTML = '';

  var offen = einkaufListe.filter(function (e) { return !e.erledigt; });
  var erledigt = einkaufListe.filter(function (e) { return e.erledigt; });

  if (offen.length === 0 && erledigt.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'Alles da. Neues oben eintippen.';
    liste.appendChild(leer);
  }

  offen.concat(erledigt).forEach(function (eintrag) {
    var zeile = document.createElement('li');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'eintrag' + (eintrag.erledigt ? ' erledigt' : '');
    knopf.textContent = (eintrag.erledigt ? '✓  ' : '○  ') + eintrag.text;   // textContent = sicher gegen eingeschleusten Code
    knopf.addEventListener('click', function () { umschalten(eintrag); });
    zeile.appendChild(knopf);
    liste.appendChild(zeile);
  });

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

async function hinzufuegen(ereignis) {
  ereignis.preventDefault();
  if (speichertGerade) return;          // Doppel-Tippen ignorieren

  var eingabe = el('einkauf-eingabe');
  var text = eingabe.value.trim();
  if (!text) return;

  // Doppelte offene Einträge vermeiden ("Milch" und "milch")
  var schonDa = einkaufListe.some(function (e) {
    return !e.erledigt && e.text.toLowerCase() === text.toLowerCase();
  });
  if (schonDa) {
    eingabe.value = '';
    zeigeHinweis('„' + text + '“ steht schon auf der Liste', 'info');
    return;
  }

  speichertGerade = true;
  zeigeHinweis('Speichere …', 'info');
  var geklappt = await speichere(function () {
    return db.from('einkauf').insert({ text: text });
  });
  speichertGerade = false;

  if (!geklappt) {
    // Text bleibt im Feld stehen, damit nichts verloren geht
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler');
    return;
  }
  eingabe.value = '';                   // erst nach Erfolg leeren
  zeigeHinweis('', 'info');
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
// Live-Abgleich zwischen den Geräten
// =====================================================================

function starteLiveAbgleich() {
  if (liveAbgleichLaeuft) return;
  liveAbgleichLaeuft = true;

  // 1. Sofort-Benachrichtigung bei Änderungen (Realtime)
  db.channel('einkauf-aenderungen')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'einkauf' }, function () {
      ladeEinkauf();
    })
    .subscribe();

  // 2. Sicherheitsnetz: jede Minute neu laden, falls eine Nachricht verloren ging
  setInterval(ladeEinkauf, 60 * 1000);

  // 3. Beim Zurückkehren in die App (z. B. iPhone) sofort neu laden
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) ladeEinkauf();
  });

  // 4. Sobald das Internet zurück ist, sofort neu laden
  window.addEventListener('online', ladeEinkauf);
}

// =====================================================================
// Start
// =====================================================================

function start() {
  el('version').textContent = 'Version ' + APP_VERSION;
  aktualisiereUhr();
  setInterval(aktualisiereUhr, 1000);
  zeigeTechnikCheck();

  if (!window.supabase) {
    setzeStatus('Supabase-Bibliothek nicht geladen');
    return;
  }
  if (typeof SUPABASE_URL === 'undefined' || SUPABASE_URL.indexOf('HIER_') === 0) {
    setzeStatus('Bitte config.js ausfüllen');
    return;
  }

  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  el('login-form').addEventListener('submit', anmelden);
  el('einkauf-form').addEventListener('submit', hinzufuegen);
  el('aufraeumen').addEventListener('click', aufraeumen);
  el('abmelden').addEventListener('click', abmelden);

  pruefeAnmeldung();
}

start();
