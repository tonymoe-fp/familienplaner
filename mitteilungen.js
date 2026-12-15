// Familienplaner – Mitteilungen aufs iPhone (Web Push), Opt-in pro Gerät in den Einstellungen
// Ablauf: Service Worker (sw.js) registrieren → auf Tipp Erlaubnis erfragen → Abo bei Apple anlegen
// → Abo in Supabase (Tabelle push_abos) speichern. Verschickt wird von der Supabase-Funktion "kalender".
// Benutzt Helfer aus app.js (el, db, zeigeHinweis, speichere, mitZeitlimit) und personen.js (personen)

var swRegistrierung = null;
var pushSchluessel = null;        // öffentlicher Schlüssel des Absenders (vom Server)
var pushAbo = null;               // Zeile in push_abos für dieses Gerät

function pushMoeglich() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function istHomeBildschirmApp() {
  return window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

function geraetName() {
  var ua = navigator.userAgent;
  var art = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Mac/.test(ua) ? 'Mac' : 'Gerät';
  return art + ' · seit ' + new Date().toLocaleDateString('de-DE');
}

function b64uZuBytes(text) {
  var b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  var bin = atob(b64);
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function pushHinweis(text, art) {
  zeigeHinweis(text, art || 'info', 'push-hinweis');
}

// Öffentlichen Schlüssel vorab holen – beim Tippen muss alles bereitliegen (Apple verlangt,
// dass das Abo direkt aus dem Tippen heraus angelegt wird)
async function ladePushSchluessel() {
  if (pushSchluessel) return pushSchluessel;
  try { pushSchluessel = localStorage.getItem('push-schluessel'); } catch (_) { /* egal */ }
  if (pushSchluessel) return pushSchluessel;
  try {
    var e = await mitZeitlimit(db.functions.invoke('kalender', { body: { art: 'push-schluessel' } }), 20000);
    if (e.error || !e.data || !e.data.schluessel) throw e.error || new Error(e.data && e.data.fehler ? e.data.fehler : 'kein Schlüssel');
    pushSchluessel = e.data.schluessel;
    try { localStorage.setItem('push-schluessel', pushSchluessel); } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Schlüssel für Mitteilungen nicht geladen:', fehler);
  }
  return pushSchluessel;
}

async function aktuellesAbo() {
  if (!swRegistrierung) return null;
  try { return await swRegistrierung.pushManager.getSubscription(); } catch (_) { return null; }
}

// =====================================================================
// Anzeige im Einstellungen-Fenster
// =====================================================================

async function zeichneMitteilungen() {
  var aus = el('push-aus-bereich'), an = el('push-an-bereich'), info = el('push-info');
  aus.hidden = true;
  an.hidden = true;

  if (!pushMoeglich()) {
    info.textContent = /iPhone|iPad/.test(navigator.userAgent) && !istHomeBildschirmApp()
      ? 'Mitteilungen gehen nur, wenn der Planer vom Home-Bildschirm aus geöffnet ist (Teilen → Zum Home-Bildschirm).'
      : 'Dieses Gerät oder dieser Browser kann keine Mitteilungen empfangen.';
    return;
  }
  if (Notification.permission === 'denied') {
    info.textContent = 'Mitteilungen sind für den Planer ausgeschaltet. Einschalten: iPhone-Einstellungen → Mitteilungen → Planer.';
    return;
  }

  var abo = await aktuellesAbo();
  pushAbo = null;
  if (abo) {
    try {
      var r = await mitZeitlimit(db.from('push_abos').select('*').eq('endpoint', abo.endpoint));
      if (!r.error && r.data.length) pushAbo = r.data[0];
    } catch (_) { /* offline */ }
  }

  if (!pushAbo) {
    info.textContent = 'Bekommt dieses Gerät Erinnerungen? Jede Person kann sie auf dem eigenen iPhone einschalten.';
    aus.hidden = false;
    ladePushSchluessel();
    return;
  }

  info.textContent = '✓ Dieses Gerät bekommt Mitteilungen.';
  an.hidden = false;
  el('push-abend').checked = !!pushAbo.abend;
  el('push-aufgaben').checked = !!pushAbo.aufgaben;
  var auswahl = el('push-person');
  auswahl.innerHTML = '';
  var alle = document.createElement('option');
  alle.value = '';
  alle.textContent = 'alle Aufgaben';
  auswahl.appendChild(alle);
  personen.filter(function (p) { return p.rolle === 'erwachsen' && p.im_haushalt !== false; }).forEach(function (p) {
    var o = document.createElement('option');
    o.value = p.id;
    o.textContent = 'nur ' + p.name + ' (und für alle)';
    auswahl.appendChild(o);
  });
  auswahl.value = pushAbo.person || '';
}

// =====================================================================
// Einschalten, ändern, testen, ausschalten
// =====================================================================

async function mitteilungenEinschalten() {
  if (!pushSchluessel) {
    pushHinweis('Einen Moment – Verbindung wird vorbereitet. Bitte gleich nochmal tippen.', 'fehler');
    ladePushSchluessel();
    return;
  }
  try {
    var erlaubnis = await Notification.requestPermission();      // direkt aus dem Tippen heraus
    if (erlaubnis !== 'granted') {
      pushHinweis('Ohne Erlaubnis keine Mitteilungen. Ändern: iPhone-Einstellungen → Mitteilungen → Planer.', 'fehler');
      zeichneMitteilungen();
      return;
    }
    var reg = swRegistrierung || await navigator.serviceWorker.ready;
    var abo = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uZuBytes(pushSchluessel) });
    var j = abo.toJSON();
    var daten = { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, abend: true, aufgaben: true, geraet: geraetName() };
    var geklappt = await speichere(function () { return db.from('push_abos').upsert(daten, { onConflict: 'endpoint' }); });
    if (!geklappt) { pushHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler'); return; }
    pushHinweis('✓ Eingeschaltet. Tipp auf „Test senden“ zum Ausprobieren.', 'info');
  } catch (fehler) {
    console.log('Mitteilungen einschalten fehlgeschlagen:', fehler);
    pushHinweis('Hat nicht geklappt: ' + (fehler && fehler.message ? fehler.message : fehler), 'fehler');
  }
  zeichneMitteilungen();
}

async function pushAboAendern(aenderung) {
  if (!pushAbo) return;
  for (var k in aenderung) pushAbo[k] = aenderung[k];
  var endpoint = pushAbo.endpoint;
  var geklappt = await speichere(function () { return db.from('push_abos').update(aenderung).eq('endpoint', endpoint); });
  pushHinweis(geklappt ? '✓ Gespeichert' : 'Nicht gespeichert – keine Internetverbindung?', geklappt ? 'info' : 'fehler');
}

async function pushTest(inhalt) {
  if (!pushAbo) return;
  pushHinweis('Wird gesendet …', 'info');
  try {
    var e = await mitZeitlimit(db.functions.invoke('kalender', { body: { art: 'push-test', endpoint: pushAbo.endpoint, inhalt: inhalt } }), 30000);
    if (e.error || !e.data || !e.data.ok) throw e.error || new Error(e.data && (e.data.fehler || ('Status ' + e.data.status + ' ' + (e.data.text || ''))));
    pushHinweis('✓ Gesendet – die Mitteilung sollte gleich erscheinen.', 'info');
  } catch (fehler) {
    pushHinweis('Senden fehlgeschlagen: ' + (fehler && fehler.message ? fehler.message : fehler), 'fehler');
  }
}

async function mitteilungenAusschalten() {
  var abo = await aktuellesAbo();
  var endpoint = (pushAbo && pushAbo.endpoint) || (abo && abo.endpoint);
  if (abo) { try { await abo.unsubscribe(); } catch (_) { /* egal */ } }
  if (endpoint) await speichere(function () { return db.from('push_abos').delete().eq('endpoint', endpoint); });
  pushAbo = null;
  pushHinweis('Mitteilungen auf diesem Gerät ausgeschaltet.', 'info');
  zeichneMitteilungen();
}

// =====================================================================
// Einrichten
// =====================================================================

function richteMitteilungenEin() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(function (r) { swRegistrierung = r; })
      .catch(function (fehler) { console.log('Service Worker nicht registriert:', fehler); });
    // Antippen einer Mitteilung bei offener App: passende Seite zeigen
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.seite && document.querySelector('[data-seite="' + e.data.seite + '"]')) zeigeSeite(e.data.seite);
    });
  }
  el('einstellungen-oeffnen').addEventListener('click', function () { zeichneMitteilungen(); });
  el('push-einschalten').addEventListener('click', mitteilungenEinschalten);
  el('push-ausschalten').addEventListener('click', mitteilungenAusschalten);
  el('push-test').addEventListener('click', function () { pushTest('test'); });
  el('push-test-abend').addEventListener('click', function () { pushTest('abend'); });
  el('push-test-aufgaben').addEventListener('click', function () { pushTest('aufgaben'); });
  el('push-abend').addEventListener('change', function () { pushAboAendern({ abend: el('push-abend').checked }); });
  el('push-aufgaben').addEventListener('change', function () { pushAboAendern({ aufgaben: el('push-aufgaben').checked }); });
  el('push-person').addEventListener('change', function () { pushAboAendern({ person: el('push-person').value || null }); });
}

// Aus einer Mitteilung geöffnet (…/?seite=aufgaben): passende Seite zeigen
function oeffneSeiteAusLink() {
  var ziel = new URLSearchParams(window.location.search).get('seite');
  if (ziel && document.querySelector('[data-seite="' + ziel + '"]')) {
    zeigeSeite(ziel);
    try { history.replaceState(null, '', window.location.pathname); } catch (_) { /* egal */ }
  }
}
