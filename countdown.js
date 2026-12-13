// Familienplaner – Countdown für besondere Tage ("noch 3 × schlafen")
// Eigene besondere Tage (Weihnachten, Urlaub, Kita-Fest …) plus automatisch alle Geburtstage.
// Anzeige: Kachel auf der Startseite, Fenster "Vorfreude", Hinweis im Tagesplan für die Kinder.
// Benutzt Helfer aus app.js (el, zeigeHinweis, speichere, mitZeitlimit), aufgaben.js (textZuTag),
// essen.js (datumText), personen.js (personen, naechsterGeburtstag, heuteBeginn)

var besondereTage = [];
var besonderTagImEditor = null;
var besonderSymbol = '🎉';

var BESONDER_SYMBOLE = ['🎄', '🎆', '🐣', '🏖️', '✈️', '🏕️', '🎉', '🎁', '🎃', '🦄', '🎠', '🚗', '🏫', '⚽', '🎪', '❤️'];
var VORFREUDE_TAGE_TAGESPLAN = 30;      // so weit im Voraus erscheint der Hinweis im Tagesplan
var GEBURTSTAG_TAGE_KACHEL = 60;        // Geburtstage erst ab 60 Tagen vorher zählen
var TAG_MS = 24 * 60 * 60 * 1000;

// =====================================================================
// Berechnen
// =====================================================================

function tageZwischen(von, bis) {
  return Math.round((bis - von) / TAG_MS);
}

// Datum in einem anderen Jahr (29. Februar wird zum 28.)
function imJahr(tag, jahr) {
  var d = new Date(jahr, tag.getMonth(), tag.getDate());
  if (d.getMonth() !== tag.getMonth()) d = new Date(jahr, tag.getMonth() + 1, 0);
  return d;
}

// Nächstes (oder laufendes) Vorkommen eines besonderen Tags: { start, ende } oder null, wenn vorbei
function naechstesVorkommen(e, heute) {
  var start = textZuTag(e.datum);
  var ende = e.bis ? textZuTag(e.bis) : start;
  if (ende < start) ende = start;
  if (!e.jaehrlich) return ende >= heute ? { start: start, ende: ende } : null;
  var dauer = tageZwischen(start, ende);
  for (var jahr = heute.getFullYear() - 1; jahr <= heute.getFullYear() + 1; jahr++) {
    var s = imJahr(start, jahr);
    var en = new Date(s.getFullYear(), s.getMonth(), s.getDate() + dauer);
    if (en >= heute) return { start: s, ende: en };
  }
  return null;
}

// Alle Countdowns ab heute, sortiert. maxTage begrenzt nur die Geburtstage.
function countdowns(maxGeburtstagTage) {
  var heute = heuteBeginn();
  var liste = [];
  besondereTage.forEach(function (e) {
    var v = naechstesVorkommen(e, heute);
    if (!v) return;
    liste.push({
      art: 'tag', eintrag: e, symbol: e.symbol || '🎉', titel: e.titel,
      start: v.start, ende: v.ende,
      naechte: tageZwischen(heute, v.start),
      laeuft: v.start <= heute && heute <= v.ende,
      rest: tageZwischen(heute, v.ende) + 1
    });
  });
  personen.forEach(function (p) {
    if (!p.geburtstag || p.im_haushalt === false) return;
    var n = naechsterGeburtstag(p, heute);
    var naechte = tageZwischen(heute, n.tag);
    if (naechte > (maxGeburtstagTage === undefined ? 366 : maxGeburtstagTage)) return;
    liste.push({
      art: 'geburtstag', person: p, symbol: '🎂', titel: p.name + ' wird ' + n.alter,
      start: n.tag, ende: n.tag, naechte: naechte, laeuft: naechte === 0, rest: 1, alter: n.alter
    });
  });
  liste.sort(function (a, b) { return a.start - b.start || a.titel.localeCompare(b.titel, 'de'); });
  return liste;
}

// "Noch 3 × schlafen" / "Heute!" / "Jetzt – noch 4 Tage"
function schlafText(c) {
  if (c.laeuft && c.naechte < 0) return c.rest === 1 ? 'Heute ist der letzte Tag' : 'Jetzt – noch ' + c.rest + ' Tage';
  if (c.naechte === 0) return 'Heute!';
  return 'Noch ' + c.naechte + ' × schlafen';
}

function datumSchoen(c) {
  var s = c.start;
  var text = WOCHENTAG_KURZ[s.getDay()] + ' ' + s.getDate() + '. ' + MONAT_KURZ[s.getMonth()];
  if (s.getFullYear() !== new Date().getFullYear()) text += ' ' + s.getFullYear();
  if (c.ende > c.start) text += ' – ' + c.ende.getDate() + '. ' + MONAT_KURZ[c.ende.getMonth()];
  return text;
}

// Monde zum Abzählen für die Kinder (bis MONDE_MAX Nächte), in Siebenergruppen (= Wochen)
var MONDE_MAX = 31;

function mondReihe(naechte) {
  var reihe = document.createElement('div');
  reihe.className = 'mond-reihe';
  reihe.setAttribute('aria-hidden', 'true');
  for (var w = 0; w < naechte; w += 7) {
    var woche = document.createElement('span');
    woche.className = 'mond-woche';
    woche.textContent = new Array(Math.min(7, naechte - w) + 1).join('🌙');
    reihe.appendChild(woche);
  }
  return reihe;
}

// =====================================================================
// Laden
// =====================================================================

function ladeBesondereTageAusSpeicher() {
  try {
    var g = JSON.parse(localStorage.getItem('besondere-tage-cache') || 'null');
    if (g) besondereTage = g;
  } catch (_) { /* egal */ }
}

async function ladeBesondereTage() {
  try {
    var r = await mitZeitlimit(db.from('besondere_tage').select('*').order('datum', { ascending: true }));
    if (r.error) throw r.error;
    besondereTage = r.data;
    try { localStorage.setItem('besondere-tage-cache', JSON.stringify(besondereTage)); } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der besonderen Tage:', fehler);
  }
  zeichneCountdowns();
}

function zeichneCountdowns() {
  if (typeof zeichneKacheln === 'function') zeichneKacheln();
  zeichneTagesplanVorfreude();
  if (!el('vorfreude').hidden) zeichneVorfreude();
}

// =====================================================================
// Kachel auf der Startseite (wird von zeichneKacheln aufgerufen)
// =====================================================================

function zeichneCountdownKachel() {
  var c = countdowns(GEBURTSTAG_TAGE_KACHEL)[0];
  var zahl = el('kachel-countdown-zahl');
  var text = el('kachel-countdown-text');
  if (!c) {
    zahl.textContent = '+';
    text.textContent = 'Worauf freut ihr euch? Besonderen Tag eintragen';
  } else if (c.laeuft || c.naechte === 0) {
    zahl.textContent = c.symbol;
    text.textContent = c.art === 'geburtstag' ? c.titel + '!' : (c.naechte === 0 ? 'Heute: ' : 'Jetzt: ') + c.titel;
  } else {
    zahl.textContent = c.naechte;
    text.textContent = '× schlafen bis ' + (c.art === 'geburtstag' ? c.person.name + ' ' + c.alter + ' wird' : c.titel) + ' ' + c.symbol;
  }
  el('kachel-countdown-ikon').innerHTML = '<use href="#' + (c && c.art === 'geburtstag' ? 'i-torte' : 'i-stern') + '"/>';
  // Monde zum Abzählen auch hier
  var monde = el('kachel-countdown-monde');
  if (monde) {
    monde.innerHTML = '';
    if (c && c.naechte > 0 && c.naechte <= MONDE_MAX) monde.appendChild(mondReihe(c.naechte));
  }
}

// =====================================================================
// Tagesplan: Vorfreude-Streifen für die Kinder
// =====================================================================

function zeichneTagesplanVorfreude() {
  var box = el('tagesplan-vorfreude');
  if (!box) return;
  box.innerHTML = '';
  var naechste = countdowns(VORFREUDE_TAGE_TAGESPLAN).filter(function (c) {
    return c.naechte <= VORFREUDE_TAGE_TAGESPLAN;
  }).slice(0, 2);
  box.hidden = naechste.length === 0;
  naechste.forEach(function (c) {
    var eintrag = document.createElement('button');
    eintrag.type = 'button';
    eintrag.className = 'vorfreude-streifen' + (c.laeuft || c.naechte === 0 ? ' vorfreude-heute' : '');
    var symbol = document.createElement('span');
    symbol.className = 'vorfreude-symbol';
    symbol.textContent = c.symbol;
    var text = document.createElement('span');
    text.className = 'vorfreude-text';
    var b = document.createElement('b');
    b.textContent = schlafText(c);
    text.appendChild(b);
    text.appendChild(document.createTextNode(c.naechte > 0 ? (c.art === 'geburtstag' ? ', dann wird ' + c.person.name + ' ' + c.alter : ' bis ' + c.titel) : ' ' + c.titel));
    eintrag.appendChild(symbol);
    eintrag.appendChild(text);
    if (c.naechte > 0 && c.naechte <= MONDE_MAX) eintrag.appendChild(mondReihe(c.naechte));
    eintrag.addEventListener('click', oeffneVorfreude);
    box.appendChild(eintrag);
  });
}

// =====================================================================
// Fenster "Vorfreude": alle Countdowns
// =====================================================================

function oeffneVorfreude() {
  zeichneVorfreude();
  el('vorfreude').hidden = false;
}

function schliesseVorfreude() {
  el('vorfreude').hidden = true;
}

function zeichneVorfreude() {
  var liste = el('vorfreude-liste');
  liste.innerHTML = '';
  var alle = countdowns(366);
  if (!alle.length) {
    var leer = document.createElement('p');
    leer.className = 'leer';
    leer.textContent = 'Noch nichts eingetragen. Worauf freut ihr euch?';
    liste.appendChild(leer);
    return;
  }
  alle.forEach(function (c) {
    var karte = document.createElement('button');
    karte.type = 'button';
    karte.className = 'vorfreude-karte' + (c.laeuft || c.naechte === 0 ? ' vorfreude-heute' : '');
    var symbol = document.createElement('span');
    symbol.className = 'vorfreude-symbol';
    symbol.textContent = c.symbol;
    var mitte = document.createElement('span');
    mitte.className = 'vorfreude-mitte';
    var titel = document.createElement('span');
    titel.className = 'vorfreude-titel';
    titel.textContent = c.titel;
    var wann = document.createElement('span');
    wann.className = 'vorfreude-wann';
    wann.textContent = datumSchoen(c) + (c.art === 'tag' && c.eintrag.jaehrlich ? ' · jedes Jahr' : '');
    mitte.appendChild(titel);
    mitte.appendChild(wann);
    if (c.naechte > 0 && c.naechte <= MONDE_MAX) mitte.appendChild(mondReihe(c.naechte));
    var zahl = document.createElement('span');
    zahl.className = 'vorfreude-zahl';
    if (c.laeuft || c.naechte === 0) {
      zahl.textContent = c.naechte === 0 && !c.laeuft ? 'Heute!' : schlafText(c);
    } else {
      var n = document.createElement('b');
      n.textContent = c.naechte;
      zahl.appendChild(n);
      zahl.appendChild(document.createTextNode('× schlafen'));
    }
    karte.appendChild(symbol);
    karte.appendChild(mitte);
    karte.appendChild(zahl);
    karte.addEventListener('click', function () {
      if (c.art === 'tag') oeffneBesondererTag(c.eintrag);
      else zeigeHinweis('Geburtstage ändert ihr unter „Familie“.', 'info', 'vorfreude-hinweis');
    });
    liste.appendChild(karte);
  });
}

// =====================================================================
// Fenster: besonderen Tag anlegen / bearbeiten
// =====================================================================

function oeffneBesondererTag(e) {
  besonderTagImEditor = e || null;
  besonderSymbol = e ? e.symbol : '🎉';
  el('besonder-kopf').textContent = e ? 'Besonderer Tag' : 'Neuer besonderer Tag';
  el('besonder-titel').value = e ? e.titel : '';
  el('besonder-datum').value = e ? e.datum : '';
  el('besonder-bis').value = e && e.bis ? e.bis : '';
  el('besonder-jaehrlich').checked = e ? !!e.jaehrlich : false;
  el('besonder-loeschen').hidden = !e;
  zeigeHinweis('', 'info', 'besonder-hinweis');
  zeichneBesonderSymbole();
  el('besonder-editor').hidden = false;
}

function schliesseBesondererTag() {
  el('besonder-editor').hidden = true;
  besonderTagImEditor = null;
}

function zeichneBesonderSymbole() {
  var box = el('besonder-symbole');
  box.innerHTML = '';
  var symbole = BESONDER_SYMBOLE.indexOf(besonderSymbol) === -1 ? [besonderSymbol].concat(BESONDER_SYMBOLE) : BESONDER_SYMBOLE;
  symbole.forEach(function (s) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'symbol-wahl' + (s === besonderSymbol ? ' gewaehlt' : '');
    k.textContent = s;
    k.setAttribute('aria-label', 'Symbol ' + s);
    k.addEventListener('click', function () { besonderSymbol = s; zeichneBesonderSymbole(); });
    box.appendChild(k);
  });
}

async function besondererTagSpeichern() {
  var titel = el('besonder-titel').value.trim();
  var datum = el('besonder-datum').value;
  var bis = el('besonder-bis').value;
  if (!titel) { zeigeHinweis('Bitte einen Namen eingeben', 'fehler', 'besonder-hinweis'); return; }
  if (!datum) { zeigeHinweis('Bitte ein Datum wählen', 'fehler', 'besonder-hinweis'); return; }
  if (bis && bis < datum) { zeigeHinweis('„bis“ liegt vor dem Beginn', 'fehler', 'besonder-hinweis'); return; }
  var daten = {
    titel: titel.slice(0, 40),
    symbol: besonderSymbol,
    datum: datum,
    bis: bis && bis !== datum ? bis : null,
    jaehrlich: el('besonder-jaehrlich').checked
  };
  var e = besonderTagImEditor;
  var geklappt = await speichere(function () {
    return e ? db.from('besondere_tage').update(daten).eq('id', e.id) : db.from('besondere_tage').insert(daten);
  });
  if (!geklappt) { zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'besonder-hinweis'); return; }
  schliesseBesondererTag();
  await ladeBesondereTage();
}

async function besondererTagLoeschen() {
  var e = besonderTagImEditor;
  if (!e) return;
  var geklappt = await speichere(function () { return db.from('besondere_tage').delete().eq('id', e.id); });
  if (!geklappt) { zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'besonder-hinweis'); return; }
  schliesseBesondererTag();
  await ladeBesondereTage();
}

// =====================================================================
// Einrichten
// =====================================================================

function richteCountdownEin() {
  ladeBesondereTageAusSpeicher();
  el('kachel-countdown').addEventListener('click', oeffneVorfreude);
  el('vorfreude-schliessen').addEventListener('click', schliesseVorfreude);
  el('vorfreude-neu').addEventListener('click', function () { oeffneBesondererTag(null); });
  el('besonder-schliessen').addEventListener('click', schliesseBesondererTag);
  el('besonder-speichern').addEventListener('click', besondererTagSpeichern);
  el('besonder-loeschen').addEventListener('click', besondererTagLoeschen);
  zeichneCountdowns();
}
