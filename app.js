// Familienplaner – App-Logik
// Etappe 1: Uhr, Datum und ein kleiner Technik-Check

var APP_VERSION = '0.1.0';

// ---------- Uhr und Datum ----------

function aktualisiereUhr() {
  var jetzt = new Date();

  document.getElementById('uhr').textContent =
    jetzt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  document.getElementById('datum').textContent =
    jetzt.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}

// ---------- Technik-Check (hilft beim Testen auf dem iPad) ----------

function zeigeTechnikCheck() {
  var teile = [];

  // Wurde die Supabase-Bibliothek geladen und von diesem Safari verstanden?
  var supabaseOk = window.supabase && typeof window.supabase.createClient === 'function';
  teile.push(supabaseOk ? 'Supabase ✓' : 'Supabase ✗');

  // Läuft die Seite als Home-Bildschirm-App oder im normalen Safari-Tab?
  teile.push(window.navigator.standalone === true ? 'Home-Bildschirm-App' : 'Safari-Tab');

  document.getElementById('technik-check').textContent = teile.join(' · ');
}

// ---------- Start ----------

document.getElementById('version').textContent = 'Version ' + APP_VERSION;
aktualisiereUhr();
zeigeTechnikCheck();
setInterval(aktualisiereUhr, 1000);   // jede Sekunde prüfen, damit die Minute pünktlich wechselt
