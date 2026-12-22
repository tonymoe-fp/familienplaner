// Familienplaner – Ausflüge und Veranstaltungstipps
// Veranstaltungen: aus dem öffentlichen LipzKidz-Kalender (über die Supabase-Funktion "kalender")
// Ausflugsziele: eigene Sammlung ohne festen Termin, sortiert nach Wetter, Alter und "lange nicht da gewesen"
// Nur angenommene Ausflüge erscheinen im Kalender des Planers (Termine, Woche, Startseite).
// Benutzt Helfer aus app.js, essen.js (datumText, tagPlus, istFamilientag, familientage, tagKurz),
// aufgaben.js (textZuTag), personen.js (personen), wetter.js (wetterAm, wetterLage), dashboard.js (setzeAbzeichen)

var tipps = [];                  // Veranstaltungen der nächsten 3 Wochen (vom Server)
var tippsStand = null;
var tippsFehler = '';
var tippsLaedt = false;
var tippStatus = {};             // uid -> { uid, status, datum }
var ausfluege = [];              // angenommene Ausflüge
var ausflugsziele = [];
var ausfluegeGeladen = false;

var tippAnsicht = 'veranstaltungen';
var tippFilter = 'familientage';
var tippsLangeOffen = false;
var zielTag = null;              // für welchen Tag werden Ausflugsziele vorgeschlagen? ("2026-12-12")
var zielVorschlagId = null;      // Ergebnis des Würfels

var ausflugEntwurf = null;       // was gerade im Fenster "Ausflug planen" steht
var ausflugImEditor = null;      // bestehender Ausflug (bearbeiten) oder null
var ausflugDatum = null;
var zielImEditor = null;
var zielAuswahl = { art: 'draussen', kosten: '' };
var tippDetail = null;
var rueckgaengigTimer = null;

var TIPPS_TAGE = 21;
var TIPPS_NEU_LADEN_MS = 60 * 60 * 1000;     // höchstens einmal pro Stunde neu abrufen
var ART_TEXT = { drinnen: 'drinnen', draussen: 'draußen', beides: 'drinnen & draußen' };
var KOSTEN = ['frei', '€', '€€', '€€€'];

// =====================================================================
// Kleine Helfer
// =====================================================================

function sichererLink(link) {
  return /^https?:\/\/[^\s]+$/i.test(link || '') ? link : '';
}

function uhrzeitAus(text) {                          // "2026-12-12T10:00" -> "10:00"
  return text.slice(11, 16);
}

function tagLang(tag) {                              // "Sa 12. Dez."
  return WOCHENTAG_KURZ[tag.getDay()] + ' ' + tag.getDate() + '. ' + MONAT_KURZ[tag.getMonth()];
}

function kinderImHaushalt() {
  return personen.filter(function (p) { return p.rolle === 'kind' && p.im_haushalt && p.geburtstag; });
}

function alterAm(person, tag) {
  var g = textZuTag(person.geburtstag);
  var a = tag.getFullYear() - g.getFullYear();
  if (tag.getMonth() < g.getMonth() || (tag.getMonth() === g.getMonth() && tag.getDate() < g.getDate())) a--;
  return a;
}

function altersText(alter) {
  if (alter.von !== null && alter.bis !== null) return alter.von === 0 && alter.bis <= 1 ? 'Babys' : alter.von + '–' + alter.bis + ' J.';
  if (alter.von !== null) return 'ab ' + alter.von + ' J.';
  return 'bis ' + alter.bis + ' J.';
}

// Passt eine Altersangabe zu unseren Kindern (an diesem Tag)?
function altersPassung(alter, tag) {
  if (!alter || (alter.von === null && alter.bis === null)) return null;
  if (!alter.von && alter.bis === null) return null;             // "ab 0" = für alle, kein Etikett nötig
  var kinder = kinderImHaushalt();
  var ergebnis = { text: altersText(alter), passend: [], alle: false, keiner: false, grund: '' };
  if (!kinder.length) return ergebnis;
  var zuJung = 0, zuAlt = 0;
  kinder.forEach(function (k) {
    var a = alterAm(k, tag);
    if (alter.von !== null && a < alter.von) zuJung++;
    else if (alter.bis !== null && a > alter.bis) zuAlt++;
    else ergebnis.passend.push(k);
  });
  ergebnis.alle = ergebnis.passend.length === kinder.length;
  ergebnis.keiner = ergebnis.passend.length === 0;
  if (ergebnis.keiner) ergebnis.grund = zuJung === kinder.length ? 'noch zu jung' : zuAlt === kinder.length ? 'zu alt' : 'passt nicht';
  return ergebnis;
}

// Altersetikett: "ab 4 J. · passt für alle" / "9–12 J. · noch zu jung" / "ab 4 J. · 🦊 🐻"
function altersChip(passung) {
  var chip = document.createElement('span');
  chip.className = 'tipp-chip tipp-alter' + (passung.keiner ? ' tipp-alter-nein' : passung.alle ? ' tipp-alter-ja' : '');
  chip.textContent = passung.text;
  if (passung.keiner) chip.textContent += ' · ' + passung.grund;
  else if (passung.alle && passung.passend.length) chip.textContent += ' · passt für alle';
  else {
    passung.passend.forEach(function (k) {
      var av = document.createElement('span');
      av.className = 'avatar avatar-winzig';
      av.style.background = k.farbe;
      av.textContent = k.symbol;
      av.title = k.name;
      chip.appendChild(av);
    });
  }
  return chip;
}

function kleinerChip(text, klasse) {
  var chip = document.createElement('span');
  chip.className = 'tipp-chip' + (klasse ? ' ' + klasse : '');
  chip.textContent = text;
  return chip;
}

function wetterMini(datum) {
  var w = typeof wetterAm === 'function' ? wetterAm(datum) : null;
  var box = document.createElement('span');
  box.className = 'tipp-wetter';
  if (!w) return box;
  box.innerHTML = '<svg class="ikon ikon-klein"><use href="#' + w.ikon + '"/></svg>';
  box.appendChild(document.createTextNode(' ' + w.max + '° · ' + w.regen + ' %'));
  box.title = w.text;
  return box;
}

function tippHinweis(text, art) {
  clearTimeout(rueckgaengigTimer);
  zeigeHinweis(text, art, 'tipps-hinweis');
}

// Meldung mit "Rückgängig"-Knopf (6 Sekunden)
function zeigeRueckgaengig(text, aktion) {
  var hinweis = el('tipps-hinweis');
  clearTimeout(hinweisTimer['tipps-hinweis']);
  clearTimeout(rueckgaengigTimer);
  hinweis.className = 'hinweis';
  hinweis.textContent = text + ' ';
  var knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.className = 'knopf-leise knopf-inline';
  knopf.textContent = 'Rückgängig';
  knopf.addEventListener('click', function () { hinweis.textContent = ''; aktion(); });
  hinweis.appendChild(knopf);
  rueckgaengigTimer = setTimeout(function () { hinweis.textContent = ''; }, 6000);
}

// =====================================================================
// Laden
// =====================================================================

function ladeTippsAusSpeicher() {
  try {
    var g = JSON.parse(localStorage.getItem('tipps-cache') || 'null');
    if (g && g.tipps) { tipps = g.tipps; tippsStand = new Date(g.stand); }
  } catch (_) { /* egal */ }
  try {
    var a = JSON.parse(localStorage.getItem('ausfluege-cache') || 'null');
    if (a) ausfluege = a;
  } catch (_) { /* egal */ }
  try {
    tippAnsicht = localStorage.getItem('tipps-ansicht') || 'veranstaltungen';
    tippFilter = localStorage.getItem('tipps-filter') || 'familientage';
  } catch (_) { /* egal */ }
}

async function ladeTipps(erzwingen) {
  if (tippsLaedt) return;
  if (!erzwingen && tippsStand && !tippsFehler && Date.now() - tippsStand.getTime() < TIPPS_NEU_LADEN_MS) return;
  tippsLaedt = true;
  zeichneTippsStand();
  try {
    var e = await mitZeitlimit(db.functions.invoke('kalender', { body: { art: 'tipps' } }), 30000);
    if (e.error || !e.data || e.data.fehler) throw e.error || new Error(e.data ? e.data.fehler : 'leere Antwort');
    if (!e.data.tipps) throw new Error('Supabase-Funktion „kalender“ ist noch die alte Version');
    tipps = e.data.tipps;
    tippsStand = new Date();
    tippsFehler = '';
    try {
      localStorage.setItem('tipps-cache', JSON.stringify({ tipps: tipps, stand: tippsStand.toISOString() }));
    } catch (_) { /* Speicher voll – egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der Tipps:', fehler);
    tippsFehler = fehler && /alte Version/.test(fehler.message) ? fehler.message : 'LipzKidz gerade nicht erreichbar';
  }
  tippsLaedt = false;
  zeichneTipps();
}

async function ladeAusfluege() {
  try {
    var r = await mitZeitlimit(Promise.all([
      db.from('ausfluege').select('*').gte('datum', datumText(tagPlus(-7))).order('datum', { ascending: true }),
      db.from('tipps_status').select('*'),
      db.from('ausflugsziele').select('*').order('name', { ascending: true })
    ]));
    for (var i = 0; i < 3; i++) if (r[i].error) throw r[i].error;
    ausfluege = r[0].data;
    tippStatus = {};
    r[1].data.forEach(function (s) { tippStatus[s.uid] = s; });
    ausflugsziele = r[2].data;
    ausfluegeGeladen = true;
    try { localStorage.setItem('ausfluege-cache', JSON.stringify(ausfluege)); } catch (_) { /* egal */ }
    aufraeumenTippStatus(r[1].data);
  } catch (fehler) {
    console.log('Fehler beim Laden der Ausflüge:', fehler);
  }
  zeichneTipps();
  zeichneTermine();                    // Ausflüge erscheinen bei Terminen, in der Woche und auf der Startseite
}

// Status alter Veranstaltungen (über 30 Tage vorbei) gelegentlich löschen
function aufraeumenTippStatus(liste) {
  var grenze = datumText(tagPlus(-30));
  var alt = liste.some(function (s) { return s.datum && s.datum < grenze; });
  if (alt) speichere(function () { return db.from('tipps_status').delete().lt('datum', grenze); });
}

// =====================================================================
// Übernahme in den iPhone-Kalender (Kalenderdatei über die Funktion "ausflug-ics")
// =====================================================================

function neueId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

// Fingerabdruck eines Ausflugs: ändert sich, sobald Titel, Tag, Zeit oder Ort geändert werden
function ausflugStand(a) {
  return [a.titel, a.datum, a.start_zeit || '', a.ende_zeit || '', a.ort || ''].join('|');
}

// 'nein' = noch nicht übernommen, 'ja' = übernommen und aktuell, 'geaendert' = seitdem geändert
function kalenderStatus(a) {
  if (!a.im_kalender) return 'nein';
  return a.im_kalender === ausflugStand(a) ? 'ja' : 'geaendert';
}

function kalenderLink(a) {
  return SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/ausflug-ics?id=' + encodeURIComponent(a.id);
}

// Merkt sich (für alle Geräte), dass der Ausflug übernommen wurde
function alsUebernommenMerken(a) {
  var stand = ausflugStand(a);
  a.im_kalender = stand;
  speichere(function () { return db.from('ausfluege').update({ im_kalender: stand }).eq('id', a.id); });
  zeichneTipps();
  if (ausflugImEditor && ausflugImEditor.id === a.id) zeichneAusflugKalender();
}

// Link-Knopf "In iPhone-Kalender übernehmen" (ein echter Link, damit Safari die Datei öffnet)
function kalenderKnopf(a, text, klasse) {
  var link = document.createElement('a');
  link.className = klasse || 'knopf-zweit knopf-link';
  link.href = kalenderLink(a);
  link.target = '_blank';
  link.rel = 'noopener';
  link.innerHTML = '<svg class="ikon ikon-klein"><use href="#i-kal"/></svg> ';
  link.appendChild(document.createTextNode(text));
  link.addEventListener('click', function () { alsUebernommenMerken(a); });
  return link;
}

// Nach dem Annehmen: Hinweis mit Angebot zur Übernahme
function zeigeKalenderAngebot(a, text) {
  var hinweis = el('tipps-hinweis');
  clearTimeout(hinweisTimer['tipps-hinweis']);
  clearTimeout(rueckgaengigTimer);
  hinweis.className = 'hinweis hinweis-angebot';
  hinweis.textContent = text + ' ';
  hinweis.appendChild(kalenderKnopf(a, 'Ins iPhone übernehmen', 'knopf-leise knopf-inline'));
  rueckgaengigTimer = setTimeout(function () { hinweis.textContent = ''; }, 15000);
}

function zeichneAusflugKalender() {
  var bereich = el('ausflug-ics-bereich');
  var a = ausflugImEditor;
  bereich.hidden = !a;
  if (!a) return;
  var status = kalenderStatus(a);
  var box = el('ausflug-ics-knopf');
  box.innerHTML = '';
  box.appendChild(kalenderKnopf(a, status === 'nein' ? 'In iPhone-Kalender übernehmen' : 'Erneut übernehmen'));
  var info = el('ausflug-ics-status');
  info.className = 'einstellung-info' + (status === 'geaendert' ? ' ics-warnung' : '');
  info.textContent = {
    nein: 'Öffnet den Termin – dann auf „Hinzufügen“ tippen und euren Familienkalender wählen.',
    ja: '✓ Schon im iPhone-Kalender.',
    geaendert: '⚠ Seit der Übernahme geändert. Bitte den Termin im iPhone-Kalender anpassen – oder alten Eintrag dort löschen und erneut übernehmen.'
  }[status];
}

// Termine aus dem Familienkalender, die einem Ausflug entsprechen, nicht doppelt zeigen
function ohneAusflugDoppel(liste) {
  if (typeof ohneAusgeblendete === 'function') liste = ohneAusgeblendete(liste);   // ausgeblendete Schultermine (ausblenden.js)
  if (!ausfluege.length) return liste;
  return liste.filter(function (t) {
    if (t.quelle && t.quelle !== 'familie') return true;
    var titel = (t.titel || '').trim().toLowerCase();
    return !ausfluege.some(function (a) {
      return a.datum === t.start.slice(0, 10) && a.titel.trim().toLowerCase() === titel;
    });
  });
}

// =====================================================================
// Angenommene Ausflüge als Termine (für Termine, Woche, Startseite)
// =====================================================================

function ausflugTermine() {
  return ausfluege.map(function (a) {
    var tag = textZuTag(a.datum);
    var folgetag = datumText(new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() + 1));
    var ende = a.ende_zeit && a.start_zeit && a.ende_zeit > a.start_zeit ? a.ende_zeit : a.start_zeit;
    return {
      titel: a.titel,
      ort: a.ort || '',
      start: a.datum + 'T' + (a.start_zeit || '00:00'),
      ende: a.start_zeit ? a.datum + 'T' + ende : folgetag + 'T00:00',
      ganztags: !a.start_zeit,
      quelle: 'ausflug',
      ausflug: a
    };
  });
}

// =====================================================================
// Seite "Tipps" zeichnen
// =====================================================================

function zeichneTipps() {
  if (!el('tipps-liste')) return;
  Array.prototype.forEach.call(document.querySelectorAll('#tipps-ansicht button'), function (k) {
    k.classList.toggle('aktiv', k.getAttribute('data-ansicht') === tippAnsicht);
  });
  el('tipps-veranstaltungen').hidden = tippAnsicht !== 'veranstaltungen';
  el('tipps-ziele').hidden = tippAnsicht !== 'ziele';
  zeichneGeplant();
  if (tippAnsicht === 'veranstaltungen') zeichneVeranstaltungen();
  else zeichneZiele();
  tippsAbzeichen();
}

// Kopfzeile: schon geplante Ausflüge (ab heute)
function zeichneGeplant() {
  var box = el('tipps-geplant');
  box.innerHTML = '';
  var heute = datumText(tagPlus(0));
  var kommende = ausfluege.filter(function (a) { return a.datum >= heute; });
  box.hidden = kommende.length === 0;
  if (!kommende.length) return;
  var titel = document.createElement('span');
  titel.className = 'geplant-titel';
  titel.textContent = 'Geplant:';
  box.appendChild(titel);
  kommende.forEach(function (a) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'geplant-chip';
    var tag = textZuTag(a.datum);
    var wann = document.createElement('b');
    wann.textContent = (a.datum === heute ? 'Heute' : WOCHENTAG_KURZ[tag.getDay()] + ' ' + tag.getDate() + '.') + ' ';
    k.appendChild(wann);
    k.appendChild(document.createTextNode(a.titel));
    var status = kalenderStatus(a);
    if (status !== 'nein') {
      var zeichen = document.createElement('span');
      zeichen.className = 'geplant-ics' + (status === 'geaendert' ? ' ics-warnung' : '');
      zeichen.innerHTML = status === 'ja' ? ' <svg class="ikon ikon-klein"><use href="#i-kal"/></svg>' : ' ⚠';
      zeichen.title = status === 'ja' ? 'Im iPhone-Kalender' : 'Im iPhone-Kalender anpassen';
      k.appendChild(zeichen);
    }
    k.addEventListener('click', function () { oeffneAusflug(null, a); });
    box.appendChild(k);
  });
}

function zeichneTippsStand() {
  var stand = el('tipps-stand');
  if (!stand) return;
  if (tippsLaedt && !tipps.length) stand.textContent = 'Lädt …';
  else if (tippsFehler) stand.textContent = tippsFehler + (tippsStand ? ' · Stand ' + zweistellig(tippsStand.getHours()) + ':' + zweistellig(tippsStand.getMinutes()) : '');
  else if (tippsStand) stand.textContent = 'Stand ' + zweistellig(tippsStand.getHours()) + ':' + zweistellig(tippsStand.getMinutes());
  else stand.textContent = '';
  stand.className = 'stand' + (tippsFehler ? ' stand-fehler' : '');
}

// Bereits begonnene Veranstaltungen ausblenden; ganztägige gelten bis Tagesende,
// mehrtägige Angebote (Ausstellungen, Kurse) bis zu ihrem Ende
function tippVorbei(t) {
  var jetzt = new Date();
  if (t.lang) return textZuDatum(t.ende) < jetzt;
  if (t.ganztags) return t.ende.slice(0, 10) <= datumText(tagPlus(0));
  return textZuDatum(t.start) < jetzt;
}

function statusVon(t) {
  return tippStatus[t.uid] ? tippStatus[t.uid].status : '';
}

function zeichneVeranstaltungen() {
  zeichneTippsStand();
  Array.prototype.forEach.call(document.querySelectorAll('#tipps-filter button'), function (k) {
    k.classList.toggle('aktiv', k.getAttribute('data-filter') === tippFilter);
  });
  var liste = el('tipps-liste');
  liste.innerHTML = '';

  if (!tipps.length) {
    var leer = document.createElement('p');
    leer.className = 'leer';
    leer.textContent = tippsLaedt ? 'Tipps werden geladen …' : tippsFehler ? 'Gerade keine Tipps verfügbar.' : 'Keine Veranstaltungen gefunden.';
    liste.appendChild(leer);
    return;
  }

  var aktuell = tipps.filter(function (t) { return !tippVorbei(t) && statusVon(t) !== 'ausgeblendet'; });

  // 1. Gemerkt
  var gemerkt = aktuell.filter(function (t) { return statusVon(t) === 'gemerkt'; });
  if (gemerkt.length) liste.appendChild(tippGruppe('Gemerkt', null, gemerkt, 'tipp-gruppe-gemerkt'));

  // 2. Nach Tagen (Familientage oder alle)
  var gezeigt = 0;
  for (var i = 0; i < TIPPS_TAGE; i++) {
    var tag = tagPlus(i);
    var text = datumText(tag);
    var familientag = istFamilientag(tag);
    if (tippFilter === 'familientage' && !familientag) continue;
    var amTag = aktuell.filter(function (t) {
      return !t.lang && t.start.slice(0, 10) === text && statusVon(t) !== 'gemerkt';
    });
    if (!amTag.length) continue;
    gezeigt += amTag.length;
    var titel = i === 0 ? 'Heute' : i === 1 ? 'Morgen · ' + tagLang(tag) : tagLang(tag);
    liste.appendChild(tippGruppe(titel, text, amTag, familientag && tippFilter === 'alle' ? 'tipp-gruppe-familientag' : ''));
  }
  if (!gezeigt) {
    var nichts = document.createElement('p');
    nichts.className = 'leer';
    nichts.textContent = tippFilter === 'familientage'
      ? 'An euren Familientagen der nächsten 3 Wochen gibt es gerade keine Tipps. Unter „Alle Tage“ findet ihr mehr.'
      : 'In den nächsten 3 Wochen gibt es gerade keine Tipps.';
    liste.appendChild(nichts);
  }

  // 3. Längere Angebote (über mehrere Tage) – eingeklappt
  var lange = aktuell.filter(function (t) { return t.lang && statusVon(t) !== 'gemerkt'; });
  if (lange.length) {
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'mehr-knopf';
    knopf.textContent = (tippsLangeOffen ? '▾ ' : '▸ ') + lange.length + (lange.length === 1 ? ' längeres Angebot' : ' längere Angebote') + ' (Ausstellungen, Kurse …)';
    knopf.addEventListener('click', function () { tippsLangeOffen = !tippsLangeOffen; zeichneVeranstaltungen(); });
    liste.appendChild(knopf);
    if (tippsLangeOffen) liste.appendChild(tippGruppe('', null, lange, 'tipp-gruppe-lang'));
  }

  var quelle = document.createElement('p');
  quelle.className = 'tipps-quelle';
  quelle.textContent = 'Veranstaltungen: LipzKidz.family – Angaben ohne Gewähr, bitte vorher auf der Seite prüfen.';
  liste.appendChild(quelle);
}

function tippGruppe(titel, datum, eintraege, klasse) {
  var gruppe = document.createElement('section');
  gruppe.className = 'tipp-gruppe' + (klasse ? ' ' + klasse : '');
  if (titel) {
    var kopf = document.createElement('div');
    kopf.className = 'tipp-gruppe-kopf';
    var h = document.createElement('h3');
    h.textContent = titel;
    kopf.appendChild(h);
    if (datum) kopf.appendChild(wetterMini(datum));
    gruppe.appendChild(kopf);
  }
  var raster = document.createElement('div');
  raster.className = 'tipp-raster';
  eintraege.forEach(function (t) { raster.appendChild(tippKarte(t, !datum)); });
  gruppe.appendChild(raster);
  return gruppe;
}

function tippWann(t, mitTag) {
  var start = textZuDatum(t.start);
  if (t.lang) {
    var ende = textZuDatum(t.ende);
    if (t.ganztags) ende = new Date(ende.getFullYear(), ende.getMonth(), ende.getDate() - 1);
    return 'bis ' + ende.getDate() + '. ' + MONAT_KURZ[ende.getMonth()];
  }
  var zeit = t.ganztags ? 'ganztägig' : uhrzeitAus(t.start);
  return mitTag ? WOCHENTAG_KURZ[start.getDay()] + ' ' + start.getDate() + '. · ' + zeit : zeit;
}

function tippKarte(t, mitTag) {
  var status = statusVon(t);
  var tag = t.lang ? tagPlus(0) : textZuTag(t.start.slice(0, 10));
  var passung = altersPassung(t.alter, tag);

  var karte = document.createElement('div');
  karte.className = 'tipp' + (passung && passung.keiner ? ' tipp-passt-nicht' : '')
    + (status === 'angenommen' ? ' tipp-angenommen' : '');

  var inhalt = document.createElement('button');
  inhalt.type = 'button';
  inhalt.className = 'tipp-inhalt';
  inhalt.addEventListener('click', function () { oeffneTippDetails(t); });

  var kopf = document.createElement('div');
  kopf.className = 'tipp-kopf';
  var zeit = document.createElement('span');
  zeit.className = 'tipp-zeit';
  zeit.textContent = tippWann(t, mitTag);
  var titel = document.createElement('span');
  titel.className = 'tipp-titel';
  titel.textContent = t.titel;
  kopf.appendChild(zeit);
  kopf.appendChild(titel);
  inhalt.appendChild(kopf);

  if (t.ortKurz) {
    var ort = document.createElement('div');
    ort.className = 'tipp-ort';
    ort.textContent = t.online ? 'online' : t.ortKurz;
    inhalt.appendChild(ort);
  }
  if (t.info) {
    var info = document.createElement('div');
    info.className = 'tipp-info';
    info.textContent = t.info;
    inhalt.appendChild(info);
  }
  karte.appendChild(inhalt);

  var fuss = document.createElement('div');
  fuss.className = 'tipp-fuss';
  var chips = document.createElement('div');
  chips.className = 'tipp-chips';
  if (passung) chips.appendChild(altersChip(passung));
  fuss.appendChild(chips);
  fuss.appendChild(tippAktionen(t, status));
  karte.appendChild(fuss);
  return karte;
}

function tippAktionen(t, status) {
  var aktionen = document.createElement('div');
  aktionen.className = 'tipp-aktionen';

  if (status === 'angenommen') {
    var drin = document.createElement('button');
    drin.type = 'button';
    drin.className = 'tipp-knopf tipp-im-kalender';
    drin.textContent = '✓ Im Kalender';
    drin.addEventListener('click', function () {
      var a = ausfluege.filter(function (x) { return x.tipp_uid === t.uid; })[0];
      if (a) oeffneAusflug(null, a);
    });
    aktionen.appendChild(drin);
    return aktionen;
  }

  var merken = document.createElement('button');
  merken.type = 'button';
  merken.className = 'tipp-knopf tipp-rund' + (status === 'gemerkt' ? ' gemerkt' : '');
  merken.setAttribute('aria-label', status === 'gemerkt' ? 'Nicht mehr merken' : 'Merken');
  merken.innerHTML = '<svg class="ikon ikon-klein"><use href="#i-stern"/></svg>';
  merken.addEventListener('click', function () { setzeTippStatus(t, status === 'gemerkt' ? null : 'gemerkt'); });

  var weg = document.createElement('button');
  weg.type = 'button';
  weg.className = 'tipp-knopf tipp-rund';
  weg.setAttribute('aria-label', 'Ausblenden');
  weg.textContent = '✕';
  weg.addEventListener('click', function () { tippAusblenden(t); });

  var annehmen = document.createElement('button');
  annehmen.type = 'button';
  annehmen.className = 'tipp-knopf tipp-annehmen';
  annehmen.textContent = 'Annehmen';
  annehmen.addEventListener('click', function () { tippAnnehmen(t); });

  aktionen.appendChild(weg);
  aktionen.appendChild(merken);
  aktionen.appendChild(annehmen);
  return aktionen;
}

// =====================================================================
// Merken, Ausblenden, Annehmen
// =====================================================================

async function setzeTippStatus(t, status) {
  var vorher = tippStatus[t.uid];
  if (status) tippStatus[t.uid] = { uid: t.uid, status: status, datum: t.start.slice(0, 10) };
  else delete tippStatus[t.uid];
  zeichneTipps();
  if (tippDetail && tippDetail.uid === t.uid) zeichneTippDetails();

  var geklappt = await speichere(function () {
    return status
      ? db.from('tipps_status').upsert({ uid: t.uid, status: status, datum: t.start.slice(0, 10), geaendert_am: new Date().toISOString() }, { onConflict: 'uid' })
      : db.from('tipps_status').delete().eq('uid', t.uid);
  });
  if (!geklappt) {
    if (vorher) tippStatus[t.uid] = vorher; else delete tippStatus[t.uid];
    zeichneTipps();
    tippHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler');
  }
  return geklappt;
}

async function tippAusblenden(t) {
  var vorher = statusVon(t) || null;
  if (await setzeTippStatus(t, 'ausgeblendet')) {
    zeigeRueckgaengig('„' + t.titel + '“ ausgeblendet.', function () { setzeTippStatus(t, vorher); });
  }
}

// Vorlage für das Fenster "Ausflug planen" aus einer Veranstaltung
function entwurfAusTipp(t) {
  var entwurf = {
    titel: t.titel.slice(0, 120),
    datum: t.lang ? null : t.start.slice(0, 10),
    von: t.ganztags || t.lang ? '' : uhrzeitAus(t.start),
    bis: '',
    ort: t.online ? 'online' : t.ortKurz,
    link: sichererLink(t.link),
    quelle: 'lipzkidz',
    tipp_uid: t.uid,
    ziel_id: null,
    tage: null
  };
  if (!t.ganztags && !t.lang && t.ende.slice(0, 10) === t.start.slice(0, 10) && uhrzeitAus(t.ende) > entwurf.von) {
    entwurf.bis = uhrzeitAus(t.ende);
  }
  if (t.lang) {
    // Mehrtägige Angebote: Familientage innerhalb des Zeitraums zur Auswahl
    var ende = textZuDatum(t.ende);
    var tage = [];
    for (var i = 0; i < TIPPS_TAGE; i++) {
      var tag = tagPlus(i);
      if (tag >= ende) break;
      if (tag >= textZuTag(t.start.slice(0, 10)) && istFamilientag(tag)) tage.push(tag);
    }
    entwurf.tage = tage.slice(0, 8);
  }
  return entwurf;
}

// Feste Termine direkt übernehmen; mehrtägige Angebote brauchen einen Tag
async function tippAnnehmen(t) {
  var entwurf = entwurfAusTipp(t);
  if (!entwurf.datum) { oeffneAusflug(entwurf, null); return; }
  var a = await ausflugSpeichernDaten(entwurf, null);
  if (a) {
    var tag = textZuTag(entwurf.datum);
    zeigeKalenderAngebot(a, '✓ Steht im Planer: ' + tagKurz(tag) + (entwurf.von ? ', ' + entwurf.von + ' Uhr' : '') + '.');
    schliesseTippDetails();
  }
}

// Speichert einen Ausflug (neu oder geändert) und alles, was dazugehört
async function ausflugSpeichernDaten(entwurf, bestehend) {
  var daten = {
    titel: entwurf.titel,
    datum: entwurf.datum,
    start_zeit: entwurf.von || null,
    ende_zeit: entwurf.von && entwurf.bis ? entwurf.bis : null,
    ort: entwurf.ort || '',
    link: sichererLink(entwurf.link),
    quelle: entwurf.quelle || 'eigen',
    tipp_uid: entwurf.tipp_uid || null,
    ziel_id: entwurf.ziel_id || null
  };
  if (!bestehend) daten.id = neueId();
  var geklappt = await speichere(function () {
    return bestehend
      ? db.from('ausfluege').update(daten).eq('id', bestehend.id)
      : db.from('ausfluege').insert(daten);
  });
  if (!geklappt) {
    tippHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler');
    return null;
  }
  if (daten.tipp_uid) {
    await speichere(function () {
      return db.from('tipps_status').upsert({ uid: daten.tipp_uid, status: 'angenommen', datum: daten.datum, geaendert_am: new Date().toISOString() }, { onConflict: 'uid' });
    });
  }
  if (daten.ziel_id) {
    var ziel = ausflugsziele.filter(function (z) { return z.id === daten.ziel_id; })[0];
    if (ziel && (!ziel.zuletzt || ziel.zuletzt < daten.datum)) {
      await speichere(function () { return db.from('ausflugsziele').update({ zuletzt: daten.datum }).eq('id', ziel.id); });
    }
  }
  await ladeAusfluege();
  var id = bestehend ? bestehend.id : daten.id;
  return ausfluege.filter(function (x) { return x.id === id; })[0] || daten;
}

// =====================================================================
// Fenster: Details einer Veranstaltung
// =====================================================================

function oeffneTippDetails(t) {
  tippDetail = t;
  zeichneTippDetails();
  el('tipp-details').hidden = false;
}

function schliesseTippDetails() {
  tippDetail = null;
  el('tipp-details').hidden = true;
}

function zeichneTippDetails() {
  var t = tippDetail;
  if (!t) return;
  el('tipp-details-titel').textContent = t.titel;
  var start = textZuDatum(t.start);
  el('tipp-details-wann').textContent = t.lang
    ? 'Läuft ' + tippWann(t, false)
    : tagLang(start) + ' · ' + (t.ganztags ? 'ganztägig' : uhrzeitAus(t.start) + (t.ende.slice(0, 10) === t.start.slice(0, 10) && t.ende !== t.start ? '–' + uhrzeitAus(t.ende) : '') + ' Uhr');
  el('tipp-details-ort').textContent = t.ort || '';
  var chips = el('tipp-details-chips');
  chips.innerHTML = '';
  var passung = altersPassung(t.alter, t.lang ? tagPlus(0) : textZuTag(t.start.slice(0, 10)));
  if (passung) chips.appendChild(altersChip(passung));
  (t.kategorien || []).forEach(function (k) { chips.appendChild(kleinerChip(k)); });
  el('tipp-details-info').textContent = t.info || '';
  var link = el('tipp-details-link');
  link.hidden = !sichererLink(t.link);
  if (!link.hidden) link.href = t.link;
  var aktionen = el('tipp-details-aktionen');
  aktionen.innerHTML = '';
  aktionen.appendChild(tippAktionen(t, statusVon(t)));
}

// =====================================================================
// Fenster: Ausflug planen / bearbeiten
// =====================================================================

function oeffneAusflug(entwurf, bestehend) {
  ausflugImEditor = bestehend || null;
  if (bestehend) {
    entwurf = {
      titel: bestehend.titel, datum: bestehend.datum, von: bestehend.start_zeit || '', bis: bestehend.ende_zeit || '',
      ort: bestehend.ort || '', link: bestehend.link || '', quelle: bestehend.quelle,
      tipp_uid: bestehend.tipp_uid, ziel_id: bestehend.ziel_id, tage: null
    };
  }
  ausflugEntwurf = entwurf;
  ausflugDatum = entwurf.datum;
  el('ausflug-kopf').textContent = bestehend ? 'Ausflug' : 'Ausflug planen';
  el('ausflug-titel').value = entwurf.titel || '';
  el('ausflug-von').value = entwurf.von || '';
  el('ausflug-bis').value = entwurf.bis || '';
  el('ausflug-ort').value = entwurf.ort || '';
  var link = el('ausflug-link');
  link.hidden = !sichererLink(entwurf.link);
  if (!link.hidden) link.href = entwurf.link;
  el('ausflug-loeschen').hidden = !bestehend;
  el('ausflug-loeschen').textContent = 'Ausflug absagen';
  ausflugAbsageBestaetigt = false;
  zeichneAusflugKalender();
  el('ausflug-speichern').textContent = bestehend ? 'Speichern' : 'In den Kalender';
  zeigeHinweis('', 'info', 'ausflug-hinweis');
  zeichneAusflugTage();
  el('ausflug-editor').hidden = false;
}

function schliesseAusflug() {
  el('ausflug-editor').hidden = true;
  ausflugEntwurf = null;
  ausflugImEditor = null;
}

function zeichneAusflugTage() {
  var box = el('ausflug-tage');
  box.innerHTML = '';
  var tage = ausflugEntwurf.tage || familientage(14).slice(0, 6);
  var heute = datumText(tagPlus(0));
  tage.forEach(function (tag) {
    var text = datumText(tag);
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (ausflugDatum === text ? ' gewaehlt' : '');
    chip.textContent = text === heute ? 'Heute' : tagKurz(tag);
    chip.addEventListener('click', function () { ausflugDatum = text; el('ausflug-datum').value = ''; zeichneAusflugTage(); });
    box.appendChild(chip);
  });
  var feld = el('ausflug-datum');
  var inChips = tage.some(function (tag) { return datumText(tag) === ausflugDatum; });
  feld.value = ausflugDatum && !inChips ? ausflugDatum : '';
  feld.classList.toggle('gewaehlt', !!feld.value);
  el('ausflug-tage-leer').hidden = tage.length > 0;
}

async function ausflugSpeichern() {
  var titel = el('ausflug-titel').value.trim();
  var von = el('ausflug-von').value;
  var bis = el('ausflug-bis').value;
  if (!titel) { zeigeHinweis('Bitte einen Namen eingeben', 'fehler', 'ausflug-hinweis'); return; }
  if (!ausflugDatum) { zeigeHinweis('Bitte einen Tag wählen', 'fehler', 'ausflug-hinweis'); return; }
  if (bis && !von) { zeigeHinweis('Bitte auch die Startzeit angeben', 'fehler', 'ausflug-hinweis'); return; }
  if (von && bis && bis <= von) { zeigeHinweis('Das Ende liegt vor dem Beginn', 'fehler', 'ausflug-hinweis'); return; }

  var entwurf = {};
  for (var k in ausflugEntwurf) entwurf[k] = ausflugEntwurf[k];
  entwurf.titel = titel.slice(0, 120);
  entwurf.datum = ausflugDatum;
  entwurf.von = von;
  entwurf.bis = bis;
  entwurf.ort = el('ausflug-ort').value.trim();

  zeigeHinweis('Speichere …', 'info', 'ausflug-hinweis');
  var neu = !ausflugImEditor;
  var gespeichert = await ausflugSpeichernDaten(entwurf, ausflugImEditor);
  if (gespeichert) {
    var warUebernommen = !neu && kalenderStatus(gespeichert) === 'geaendert';
    schliesseAusflug();
    schliesseTippDetails();
    if (neu) zeigeKalenderAngebot(gespeichert, '✓ Steht im Planer: ' + tagKurz(textZuTag(entwurf.datum)) + (von ? ', ' + von + ' Uhr' : '') + '.');
    else if (warUebernommen) zeigeKalenderAngebot(gespeichert, '⚠ Geändert – bitte auch im iPhone-Kalender anpassen.');
  } else {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'ausflug-hinweis');
  }
}

var ausflugAbsageBestaetigt = false;

async function ausflugLoeschen() {
  var a = ausflugImEditor;
  if (!a) return;
  // Schon im iPhone-Kalender? Dort muss der Termin von Hand gelöscht werden – erst darauf hinweisen
  if (a.im_kalender && !ausflugAbsageBestaetigt) {
    ausflugAbsageBestaetigt = true;
    el('ausflug-loeschen').textContent = 'Ja, absagen';
    zeigeHinweis('Der Ausflug steht auch im iPhone-Kalender – dort bitte selbst löschen. Zum Absagen nochmal tippen.', 'fehler', 'ausflug-hinweis');
    return;
  }
  var geklappt = await speichere(function () { return db.from('ausfluege').delete().eq('id', a.id); });
  if (!geklappt) { zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'ausflug-hinweis'); return; }
  if (a.tipp_uid) {
    await speichere(function () { return db.from('tipps_status').delete().eq('uid', a.tipp_uid); });
  }
  schliesseAusflug();
  await ladeAusfluege();
}

// =====================================================================
// Ausflugsziele: Vorschläge nach Wetter, Alter und "lange nicht da gewesen"
// =====================================================================

function zielTagOptionen() {
  var tage = familientage(14);
  if (tage.length && datumText(tage[0]) === datumText(tagPlus(0)) && new Date().getHours() >= 15) tage = tage.slice(1);
  if (!tage.length) tage = [tagPlus(0), tagPlus(1), tagPlus(2)];
  return tage.slice(0, 4);
}

function zielBewerten(ziel, tag) {
  var lage = wetterLage(wetterAm(datumText(tag)));
  var punkte = 0, gruende = [];
  if (lage === 'schlecht') {
    if (ziel.art === 'drinnen') { punkte += 3; gruende.push('drinnen'); }
    if (ziel.art === 'beides') { punkte += 2; gruende.push('auch drinnen'); }
    if (ziel.art === 'draussen') punkte -= 3;
  } else if (lage === 'gut') {
    if (ziel.art === 'draussen') { punkte += 3; gruende.push('draußen'); }
    if (ziel.art === 'beides') punkte += 2;
    if (ziel.art === 'drinnen') punkte -= 1;
  } else {
    if (ziel.art === 'beides') punkte += 1;
  }
  var passung = altersPassung({ von: ziel.alter_von === undefined ? null : ziel.alter_von, bis: ziel.alter_bis === undefined ? null : ziel.alter_bis }, tag);
  if (passung && passung.keiner) punkte -= 4;
  else if (passung && passung.alle) punkte += 1;
  if (ziel.zuletzt) {
    var tageHer = (tag - textZuTag(ziel.zuletzt)) / (24 * 60 * 60 * 1000);
    if (tageHer < 30) punkte -= 2;
    else if (tageHer > 120) { punkte += 1; gruende.push('lange nicht da gewesen'); }
  } else {
    punkte += 0.5;
  }
  return { punkte: punkte, gruende: gruende, passung: passung };
}

function zieleSortiert(tag) {
  return ausflugsziele.map(function (z) {
    var b = zielBewerten(z, tag);
    return { ziel: z, punkte: b.punkte, gruende: b.gruende, passung: b.passung };
  }).sort(function (a, b) {
    if (b.punkte !== a.punkte) return b.punkte - a.punkte;
    return a.ziel.name.localeCompare(b.ziel.name, 'de');
  });
}

function zeichneZiele() {
  var optionen = zielTagOptionen();
  if (!zielTag || !optionen.some(function (t) { return datumText(t) === zielTag; })) zielTag = datumText(optionen[0]);
  var tag = textZuTag(zielTag);

  // Für welchen Tag?
  var tageBox = el('ziele-tage');
  tageBox.innerHTML = '';
  optionen.forEach(function (t) {
    var text = datumText(t);
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip chip-tag' + (text === zielTag ? ' gewaehlt' : '');
    chip.textContent = text === datumText(tagPlus(0)) ? 'Heute' : tagKurz(t);
    chip.appendChild(wetterMini(text));
    chip.addEventListener('click', function () { zielTag = text; zielVorschlagId = null; zeichneZiele(); });
    tageBox.appendChild(chip);
  });

  // Wetter-Einschätzung
  var w = wetterAm(zielTag);
  var lage = wetterLage(w);
  el('ziele-wetter').textContent = {
    schlecht: 'Ungemütliches Wetter – Ziele für drinnen stehen oben.',
    gut: 'Gutes Wetter – raus an die frische Luft!',
    mittel: 'Wechselhaft – drinnen und draußen ist beides drin.',
    unbekannt: 'Für diesen Tag gibt es noch keine Wettervorhersage.'
  }[lage];

  var sortiert = zieleSortiert(tag);

  // Vorschlag vom Würfel
  var vorschlagBox = el('ziele-vorschlag');
  vorschlagBox.innerHTML = '';
  var vorschlag = sortiert.filter(function (s) { return s.ziel.id === zielVorschlagId; })[0];
  vorschlagBox.hidden = !vorschlag;
  if (vorschlag) {
    var h = document.createElement('div');
    h.className = 'vorschlag-titel';
    h.textContent = 'Wie wär’s mit …';
    vorschlagBox.appendChild(h);
    vorschlagBox.appendChild(zielKarte(vorschlag, true));
  }

  var liste = el('ziele-liste');
  liste.innerHTML = '';
  if (!ausflugsziele.length) {
    var leer = document.createElement('p');
    leer.className = 'leer';
    leer.textContent = ausfluegeGeladen ? 'Noch keine Ausflugsziele. Unten eigene hinzufügen.' : 'Lädt …';
    liste.appendChild(leer);
    return;
  }
  var raster = document.createElement('div');
  raster.className = 'tipp-raster';
  sortiert.forEach(function (s) {
    if (s.ziel.id !== zielVorschlagId) raster.appendChild(zielKarte(s, false));
  });
  liste.appendChild(raster);
}

function zielKarte(s, hervorheben) {
  var z = s.ziel;
  var karte = document.createElement('div');
  karte.className = 'tipp tipp-ziel' + (hervorheben ? ' tipp-vorschlag' : '') + (s.passung && s.passung.keiner ? ' tipp-passt-nicht' : '');

  var inhalt = document.createElement('button');
  inhalt.type = 'button';
  inhalt.className = 'tipp-inhalt';
  inhalt.addEventListener('click', function () { oeffneZiel(z); });
  var kopf = document.createElement('div');
  kopf.className = 'tipp-kopf';
  var titel = document.createElement('span');
  titel.className = 'tipp-titel';
  titel.textContent = z.name;
  kopf.appendChild(titel);
  inhalt.appendChild(kopf);
  if (z.beschreibung) {
    var info = document.createElement('div');
    info.className = 'tipp-info';
    info.textContent = z.beschreibung;
    inhalt.appendChild(info);
  }
  karte.appendChild(inhalt);

  var fuss = document.createElement('div');
  fuss.className = 'tipp-fuss';
  var chips = document.createElement('div');
  chips.className = 'tipp-chips';
  chips.appendChild(kleinerChip(ART_TEXT[z.art] || z.art, 'tipp-art-' + z.art));
  if (s.passung) chips.appendChild(altersChip(s.passung));
  if (z.kosten) chips.appendChild(kleinerChip(z.kosten === 'frei' ? 'kostenlos' : z.kosten));
  if (z.zuletzt) {
    var zl = textZuTag(z.zuletzt);
    chips.appendChild(kleinerChip('zuletzt ' + zl.getDate() + '. ' + MONAT_KURZ[zl.getMonth()], 'tipp-zuletzt'));
  }
  fuss.appendChild(chips);

  var aktionen = document.createElement('div');
  aktionen.className = 'tipp-aktionen';
  if (hervorheben) {
    var nochmal = document.createElement('button');
    nochmal.type = 'button';
    nochmal.className = 'tipp-knopf tipp-rund';
    nochmal.setAttribute('aria-label', 'Nochmal würfeln');
    nochmal.innerHTML = '<svg class="ikon ikon-klein"><use href="#i-wuerfel"/></svg>';
    nochmal.addEventListener('click', zielWuerfeln);
    aktionen.appendChild(nochmal);
  }
  var planen = document.createElement('button');
  planen.type = 'button';
  planen.className = 'tipp-knopf tipp-annehmen';
  planen.textContent = 'Planen';
  planen.addEventListener('click', function () {
    oeffneAusflug({
      titel: z.name, datum: zielTag, von: '', bis: '', ort: '', link: z.link,
      quelle: 'ziel', tipp_uid: null, ziel_id: z.id, tage: null
    }, null);
  });
  aktionen.appendChild(planen);
  fuss.appendChild(aktionen);
  karte.appendChild(fuss);
  return karte;
}

function zielWuerfeln() {
  var sortiert = zieleSortiert(textZuTag(zielTag));
  if (!sortiert.length) return;
  var beste = sortiert[0].punkte;
  var kandidaten = sortiert.filter(function (s) {
    return s.punkte >= beste - 1.5 && s.ziel.id !== zielVorschlagId;
  }).slice(0, 6);
  if (!kandidaten.length) kandidaten = sortiert.filter(function (s) { return s.ziel.id !== zielVorschlagId; });
  if (!kandidaten.length) return;
  zielVorschlagId = kandidaten[Math.floor(Math.random() * kandidaten.length)].ziel.id;
  zeichneZiele();
  el('tipps-ziele').scrollTop = 0;
}

// =====================================================================
// Fenster: Ausflugsziel anlegen / bearbeiten
// =====================================================================

function oeffneZiel(ziel) {
  zielImEditor = ziel || null;
  zielAuswahl = { art: ziel ? ziel.art : 'draussen', kosten: ziel ? ziel.kosten : '' };
  el('ziel-kopf').textContent = ziel ? 'Ausflugsziel' : 'Neues Ausflugsziel';
  el('ziel-name').value = ziel ? ziel.name : '';
  el('ziel-beschreibung').value = ziel ? ziel.beschreibung : '';
  el('ziel-alter-von').value = ziel && ziel.alter_von !== null ? ziel.alter_von : '';
  el('ziel-alter-bis').value = ziel && ziel.alter_bis !== null ? ziel.alter_bis : '';
  el('ziel-link').value = ziel ? ziel.link : '';
  el('ziel-loeschen').hidden = !ziel;
  zeigeHinweis('', 'info', 'ziel-hinweis');
  zeichneZielAuswahl();
  el('ziel-editor').hidden = false;
}

function schliesseZiel() {
  el('ziel-editor').hidden = true;
  zielImEditor = null;
}

function zeichneZielAuswahl() {
  var art = el('ziel-art');
  art.innerHTML = '';
  ['drinnen', 'draussen', 'beides'].forEach(function (a) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (zielAuswahl.art === a ? ' gewaehlt' : '');
    chip.textContent = ART_TEXT[a];
    chip.addEventListener('click', function () { zielAuswahl.art = a; zeichneZielAuswahl(); });
    art.appendChild(chip);
  });
  var kosten = el('ziel-kosten');
  kosten.innerHTML = '';
  KOSTEN.forEach(function (k) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (zielAuswahl.kosten === k ? ' gewaehlt' : '');
    chip.textContent = k === 'frei' ? 'kostenlos' : k;
    chip.addEventListener('click', function () { zielAuswahl.kosten = zielAuswahl.kosten === k ? '' : k; zeichneZielAuswahl(); });
    kosten.appendChild(chip);
  });
}

function alterFeld(id) {
  var text = el(id).value.trim();
  if (text === '') return null;
  var zahl = parseInt(text, 10);
  return isNaN(zahl) ? null : Math.max(0, Math.min(18, zahl));
}

async function zielSpeichern() {
  var name = el('ziel-name').value.trim();
  if (!name) { zeigeHinweis('Bitte einen Namen eingeben', 'fehler', 'ziel-hinweis'); return; }
  var doppelt = ausflugsziele.some(function (z) {
    return z.name.toLowerCase() === name.toLowerCase() && (!zielImEditor || z.id !== zielImEditor.id);
  });
  if (doppelt) { zeigeHinweis('„' + name + '“ gibt es schon', 'fehler', 'ziel-hinweis'); return; }

  var link = el('ziel-link').value.trim();
  if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
  if (link && !sichererLink(link)) { zeigeHinweis('Der Link sieht nicht richtig aus', 'fehler', 'ziel-hinweis'); return; }
  var von = alterFeld('ziel-alter-von'), bis = alterFeld('ziel-alter-bis');
  if (von !== null && bis !== null && bis < von) { var tausch = von; von = bis; bis = tausch; }

  var daten = {
    name: name.slice(0, 60),
    beschreibung: el('ziel-beschreibung').value.trim().slice(0, 200),
    art: zielAuswahl.art,
    kosten: zielAuswahl.kosten,
    alter_von: von,
    alter_bis: bis,
    link: link
  };
  var bestehend = zielImEditor;
  var geklappt = await speichere(function () {
    return bestehend
      ? db.from('ausflugsziele').update(daten).eq('id', bestehend.id)
      : db.from('ausflugsziele').insert(daten);
  });
  if (!geklappt) { zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'ziel-hinweis'); return; }
  schliesseZiel();
  await ladeAusfluege();
}

async function zielLoeschen() {
  var z = zielImEditor;
  if (!z) return;
  var geklappt = await speichere(function () { return db.from('ausflugsziele').delete().eq('id', z.id); });
  if (!geklappt) { zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'ziel-hinweis'); return; }
  if (zielVorschlagId === z.id) zielVorschlagId = null;
  schliesseZiel();
  await ladeAusfluege();
}

// =====================================================================
// Abzeichen "Tipps": neue, passende Veranstaltungen an Familientagen der nächsten 7 Tage
// =====================================================================

function gesehenListe() {
  try { return JSON.parse(localStorage.getItem('tipps-gesehen') || '[]'); } catch (_) { return []; }
}

function neueTipps() {
  var gesehen = gesehenListe();
  var grenze = datumText(tagPlus(7));
  return tipps.filter(function (t) {
    if (t.lang || tippVorbei(t) || statusVon(t) || gesehen.indexOf(t.uid) !== -1) return false;
    var datum = t.start.slice(0, 10);
    if (datum >= grenze || !istFamilientag(textZuTag(datum))) return false;
    var passung = altersPassung(t.alter, textZuTag(datum));
    return !(passung && passung.keiner);
  });
}

function tippsAbzeichen() {
  if (aktuelleSeite === 'tipps') { setzeAbzeichen('tipps', 0, false); return; }
  setzeAbzeichen('tipps', neueTipps().length, false);
}

// Beim Öffnen der Seite gilt alles Angezeigte als gesehen
function tippsGeoeffnet() {
  try {
    var uids = tipps.map(function (t) { return t.uid; });
    var behalten = gesehenListe().filter(function (u) { return uids.indexOf(u) !== -1; });
    localStorage.setItem('tipps-gesehen', JSON.stringify(behalten.concat(uids.filter(function (u) { return behalten.indexOf(u) === -1; }))));
  } catch (_) { /* egal */ }
  zeichneTipps();
  ladeTipps(false);
}

// =====================================================================
// Einrichten
// =====================================================================

function richteTippsEin() {
  ladeTippsAusSpeicher();
  Array.prototype.forEach.call(document.querySelectorAll('#tipps-ansicht button'), function (k) {
    k.addEventListener('click', function () {
      tippAnsicht = k.getAttribute('data-ansicht');
      try { localStorage.setItem('tipps-ansicht', tippAnsicht); } catch (_) { /* egal */ }
      zeichneTipps();
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('#tipps-filter button'), function (k) {
    k.addEventListener('click', function () {
      tippFilter = k.getAttribute('data-filter');
      try { localStorage.setItem('tipps-filter', tippFilter); } catch (_) { /* egal */ }
      zeichneTipps();
      el('tipps-veranstaltungen').scrollTop = 0;
    });
  });
  el('tipps-neu-laden').addEventListener('click', function () { ladeTipps(true); });
  el('ziele-wuerfeln').addEventListener('click', zielWuerfeln);
  el('ziel-neu').addEventListener('click', function () { oeffneZiel(null); });

  el('tipp-details-schliessen').addEventListener('click', schliesseTippDetails);
  el('ausflug-schliessen').addEventListener('click', schliesseAusflug);
  el('ausflug-speichern').addEventListener('click', ausflugSpeichern);
  el('ausflug-loeschen').addEventListener('click', ausflugLoeschen);
  el('ausflug-datum').addEventListener('change', function () {
    if (el('ausflug-datum').value) { ausflugDatum = el('ausflug-datum').value; zeichneAusflugTage(); }
  });
  el('ziel-schliessen').addEventListener('click', schliesseZiel);
  el('ziel-speichern').addEventListener('click', zielSpeichern);
  el('ziel-loeschen').addEventListener('click', zielLoeschen);

  zeichneTipps();
  setInterval(function () { ladeTipps(false); }, 3 * 60 * 60 * 1000);   // alle 3 Stunden (für das Abzeichen)
}
