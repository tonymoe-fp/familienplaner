// Familienplaner – App-Logik
// Etappe 1: Uhr, Datum, Technik-Check
// Etappe 2: Anmeldung + gemeinsame Einkaufsliste mit Live-Abgleich

var APP_VERSION = '0.2.0';

var db = null;               // Verbindung zu Supabase
var einkaufListe = [];       // aktueller Stand der Einkaufsliste
var liveAbgleichLaeuft = false;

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
  var ergebnis = await db
    .from('einkauf')
    .select('*')
    .order('erstellt_am', { ascending: true });

  if (ergebnis.error) {
    setzeStatus('Keine Verbindung');
    console.log('Fehler beim Laden:', ergebnis.error);
    return;
  }
  einkaufListe = ergebnis.data;
  zeichneEinkauf();
  setzeStatus('Aktuell · ' + uhrzeitJetzt());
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

async function hinzufuegen(ereignis) {
  ereignis.preventDefault();
  var eingabe = el('einkauf-eingabe');
  var text = eingabe.value.trim();
  if (!text) return;

  // Doppelte offene Einträge vermeiden ("Milch" und "milch")
  var schonDa = einkaufListe.some(function (e) {
    return !e.erledigt && e.text.toLowerCase() === text.toLowerCase();
  });
  if (schonDa) {
    eingabe.value = '';
    setzeStatus('„' + text + '“ steht schon auf der Liste');
    return;
  }

  eingabe.value = '';
  var ergebnis = await db.from('einkauf').insert({ text: text });

  if (ergebnis.error) {
    eingabe.value = text;   // Text nicht verlieren
    setzeStatus('Nicht gespeichert – keine Verbindung?');
    console.log('Fehler beim Speichern:', ergebnis.error);
    return;
  }
  ladeEinkauf();
}

async function umschalten(eintrag) {
  var neu = !eintrag.erledigt;

  // Sofort anzeigen, dann speichern
  eintrag.erledigt = neu;
  zeichneEinkauf();

  var ergebnis = await db
    .from('einkauf')
    .update({ erledigt: neu, erledigt_am: neu ? new Date().toISOString() : null })
    .eq('id', eintrag.id);

  if (ergebnis.error) {
    setzeStatus('Nicht gespeichert – keine Verbindung?');
  }
  ladeEinkauf();
}

async function aufraeumen() {
  var ergebnis = await db.from('einkauf').delete().eq('erledigt', true);
  if (ergebnis.error) {
    setzeStatus('Nicht gelöscht – keine Verbindung?');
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
