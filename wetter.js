// Familienplaner – Wetter für heute und morgen (Schritt A2)
// Datenquelle: Open-Meteo.com (kostenlos, ohne Schlüssel, Lizenz CC BY 4.0)
// Benutzt Helfer aus app.js: el, mitZeitlimit

// Ort: Leipzig, PLZ 04275 (Südvorstadt) – ungefähre Koordinaten reichen
var WETTER_ORT = { breite: 51.32, laenge: 12.37 };

var WETTER_URL = 'https://api.open-meteo.com/v1/forecast'
  + '?latitude=' + WETTER_ORT.breite + '&longitude=' + WETTER_ORT.laenge
  + '&current=temperature_2m,weather_code'
  + '&hourly=precipitation_probability'
  + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  + '&timezone=Europe%2FBerlin&forecast_days=8';   // 8 Tage: auch fürs Wochenende (Tipps)

var wetter = null;              // letzte Antwort von Open-Meteo
var wetterStand = null;

// WMO-Wettercodes -> Linien-Symbol (aus index.html) und Text
function wetterBeschreibung(code) {
  if (code === 0) return { ikon: 'w-sonne', text: 'Sonnig' };
  if (code === 1 || code === 2) return { ikon: 'w-sonne-wolke', text: code === 1 ? 'Überwiegend klar' : 'Teils bewölkt' };
  if (code === 3) return { ikon: 'w-wolke', text: 'Bedeckt' };
  if (code === 45 || code === 48) return { ikon: 'w-nebel', text: 'Nebel' };
  if (code >= 51 && code <= 57) return { ikon: 'w-regen', text: 'Nieselregen' };
  if (code === 66 || code === 67) return { ikon: 'w-regen', text: 'Glatteisregen' };
  if (code >= 61 && code <= 65) return { ikon: 'w-regen', text: 'Regen' };
  if (code >= 71 && code <= 77) return { ikon: 'w-schnee', text: 'Schnee' };
  if (code >= 80 && code <= 82) return { ikon: 'w-regen', text: 'Schauer' };
  if (code === 85 || code === 86) return { ikon: 'w-schnee', text: 'Schneeschauer' };
  if (code >= 95) return { ikon: 'w-gewitter', text: 'Gewitter' };
  return { ikon: 'w-wolke', text: '' };
}

// Vorhersage für einen bestimmten Tag ("2026-12-12") – oder null, wenn nicht bekannt
function wetterAm(datum) {
  if (!wetter || !wetter.daily || !wetter.daily.time || !wetterStand) return null;
  if (Date.now() - wetterStand.getTime() > 12 * 60 * 60 * 1000) return null;
  var i = wetter.daily.time.indexOf(datum);
  if (i < 0) return null;
  var d = wetter.daily;
  var b = wetterBeschreibung(d.weather_code[i]);
  return {
    code: d.weather_code[i], ikon: b.ikon, text: b.text,
    max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]),
    regen: Math.round(d.precipitation_probability_max[i] || 0)
  };
}

// Draußen-Wetter? 'schlecht' (Regen, Schnee, Gewitter, Frost), 'gut' oder 'mittel'
function wetterLage(w) {
  if (!w) return 'unbekannt';
  var nass = w.regen >= 50 || (w.code >= 61 && w.code <= 67) || (w.code >= 71 && w.code <= 86) || w.code >= 95;
  if (nass || w.max < 2) return 'schlecht';
  if (w.regen < 30 && w.max >= 8) return 'gut';
  return 'mittel';
}

// Kleiner Kleidungs-Tipp für Kita und Schule
function kleidungsTipp(tagIndex) {
  var d = wetter.daily;
  var max = d.temperature_2m_max[tagIndex];
  var min = d.temperature_2m_min[tagIndex];
  var regen = d.precipitation_probability_max[tagIndex];
  var code = d.weather_code[tagIndex];
  var tipps = [];

  if (min <= 2) tipps.push('Mütze & Handschuhe');
  else if (max < 10) tipps.push('warme Jacke');
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) tipps.push('Schneehose');
  else if (regen >= 50) tipps.push('Matschsachen');
  if (max >= 25) tipps.push('Sonnenschutz');

  return tipps.join(' · ');
}

// Ab wann ist heute Regen wahrscheinlich (ab 50 %)? Liefert z. B. "ab 14 Uhr", "jetzt" oder ""
function regenAb() {
  if (!wetter.hourly || !wetter.hourly.time) return '';
  var jetzt = new Date();
  var heuteText = jetzt.getFullYear() + '-' + zweistellig(jetzt.getMonth() + 1) + '-' + zweistellig(jetzt.getDate());
  var stunden = wetter.hourly.time;                 // z. B. "2026-12-03T14:00"
  var werte = wetter.hourly.precipitation_probability;

  for (var i = 0; i < stunden.length; i++) {
    if (stunden[i].slice(0, 10) !== heuteText) continue;
    var stunde = Number(stunden[i].slice(11, 13));
    if (stunde < jetzt.getHours()) continue;        // Vergangenes überspringen
    if (werte[i] >= 50) return stunde === jetzt.getHours() ? 'Regen schon jetzt' : 'Regen ab ' + stunde + ' Uhr';
  }
  return '';
}

function regenText(prozent) {
  return 'Regen ' + Math.round(prozent) + ' %';
}

function ladeWetterAusSpeicher() {
  try {
    var gespeichert = JSON.parse(localStorage.getItem('wetter-cache') || 'null');
    if (gespeichert) {
      wetter = gespeichert.wetter;
      wetterStand = new Date(gespeichert.stand);
    }
  } catch (_) { /* egal */ }
}

async function ladeWetter() {
  try {
    var antwort = await mitZeitlimit(fetch(WETTER_URL), 15000);
    if (!antwort.ok) throw new Error('HTTP ' + antwort.status);
    wetter = await antwort.json();
    wetterStand = new Date();
    try {
      localStorage.setItem('wetter-cache', JSON.stringify({ wetter: wetter, stand: wetterStand.toISOString() }));
    } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden des Wetters:', fehler);
  }
  zeichneWetter();
  if (typeof zeichneTipps === 'function') zeichneTipps();   // Wetter beeinflusst die Ausflugsvorschläge
}

function zeichneWetter() {
  var box = el('wetter');
  if (!box) return;
  // Zu alte Daten (über 6 Stunden) nicht mehr anzeigen
  if (!wetter || !wetter.daily || Date.now() - wetterStand.getTime() > 6 * 60 * 60 * 1000) {
    box.hidden = true;
    return;
  }
  box.hidden = false;

  var d = wetter.daily;
  var heute = wetterBeschreibung(d.weather_code[0]);
  var morgen = wetterBeschreibung(d.weather_code[1]);
  var aktuell = wetter.current ? Math.round(wetter.current.temperature_2m) : null;

  // Symbole kommen als feste SVG-Bausteine; alle Zahlen werden vorher gerundet
  // Große aktuelle Temperatur (von Weitem lesbar), daneben Wetter und Tageswerte
  el('wetter-heute').innerHTML = '<span class="wetter-grad">' + (aktuell !== null ? aktuell + '°' : '') + '</span>'
    + '<span class="wetter-stapel">'
    + '<span class="wetter-text"><svg class="ikon wetter-ikon"><use href="#' + heute.ikon + '"/></svg>' + heute.text + '</span>'
    + '<span>' + Math.round(d.temperature_2m_min[0]) + '°/' + Math.round(d.temperature_2m_max[0]) + '°'
    + ' · ' + Math.round(d.precipitation_probability_max[0]) + '\u00a0%</span>'
    + '</span>';

  var ab = regenAb();
  el('wetter-heute-details').textContent = ab || '';
  el('wetter-heute-details').hidden = !ab;
  el('wetter-morgen').innerHTML = 'Morgen <svg class="ikon ikon-klein"><use href="#' + morgen.ikon + '"/></svg> '
    + Math.round(d.temperature_2m_min[1]) + '°/' + Math.round(d.temperature_2m_max[1]) + '°'
    + ' · ' + Math.round(d.precipitation_probability_max[1]) + '\u00a0%';

  // Ab 15 Uhr zeigt der Tipp schon auf morgen (Sachen für den nächsten Tag rauslegen)
  var abends = new Date().getHours() >= 15;
  var tipp = kleidungsTipp(abends ? 1 : 0);
  el('wetter-tipp').textContent = tipp ? (abends ? 'Morgen: ' : 'Heute: ') + tipp : '';
}

function richteWetterEin() {
  ladeWetterAusSpeicher();
  zeichneWetter();
  ladeWetter();
  setInterval(ladeWetter, 30 * 60 * 1000);       // alle 30 Minuten
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) ladeWetter();
  });
  window.addEventListener('online', ladeWetter);
}
