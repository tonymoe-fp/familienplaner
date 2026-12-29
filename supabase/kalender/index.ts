// @ts-nocheck
// =====================================================================
// Familienplaner – Supabase Edge Function "kalender"
//
// Holt den iCloud-Kalender über den geheimen Link (Secret KALENDER_URL)
// und optional den Schulkalender (Secret KALENDER_SCHULE_URL),
// rechnet wiederkehrende Termine aus, ergänzt die gesetzlichen Feiertage
// (Sachsen) und liefert die Termine der nächsten Tage an die App.
// Auf Anfrage { art: 'tipps' } liefert sie stattdessen Veranstaltungstipps
// aus dem öffentlichen LipzKidz-Kalender (nächste 3 Wochen).
// Außerdem verschickt sie Mitteilungen aufs iPhone (Web Push):
//   - vom Zeitplan (pg_cron, alle 5 Minuten, mit Kopfzeile x-cron-token): Abend-Vorschau 20:00, Aufgaben 6:30
//   - von der App: { art: 'push-schluessel' } und { art: 'push-test', endpoint, inhalt }
// WICHTIG: In Supabase bei dieser Funktion "Verify JWT" ausschalten – die Funktion prüft selbst
// (Familienkonto-Anmeldung bzw. geheimes Zeitplan-Token).
// Die Links verlassen dabei nie die Cloud.
// =====================================================================

const ZEITZONE = 'Europe/Berlin';
const WOCHEN = 3;                       // Montag dieser Woche + 3 Wochen (für die Wochenübersicht)
const TAG = 24 * 60 * 60 * 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

// ---------------------------------------------------------------------
// Zeitzonen
// Intern rechnen wir mit "Wanduhr-Zeit": Datum + Uhrzeit, wie sie auf
// einer Uhr in der jeweiligen Zeitzone steht (gespeichert als Date.UTC-Wert).
// ---------------------------------------------------------------------

const formatierer = {};

function wanduhrIn(zeitzone, utcMs) {
  if (!formatierer[zeitzone]) {
    formatierer[zeitzone] = new Intl.DateTimeFormat('en-US', {
      timeZone: zeitzone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  }
  const t = {};
  for (const teil of formatierer[zeitzone].formatToParts(new Date(utcMs))) t[teil.type] = teil.value;
  return Date.UTC(+t.year, +t.month - 1, +t.day, +t.hour % 24, +t.minute, +t.second);
}

function versatz(zeitzone, utcMs) {
  return wanduhrIn(zeitzone, utcMs) - utcMs;
}

function wanduhrZuUtc(wanduhr, zeitzone) {
  const geraten = wanduhr - versatz(zeitzone, wanduhr);
  return wanduhr - versatz(zeitzone, geraten);
}

// Wandelt eine Zeit (Wanduhr in "quelle") in Berliner Wanduhr-Zeit um
function nachBerlin(wanduhr, quelle) {
  if (quelle === 'UTC') return wanduhrIn(ZEITZONE, wanduhr);
  if (!quelle) return wanduhr;                       // "schwebende" Zeit ohne Zone
  try {
    return wanduhrIn(ZEITZONE, wanduhrZuUtc(wanduhr, quelle));
  } catch (_) {
    return wanduhr;                                  // unbekannte Zone (z. B. Outlook-Namen)
  }
}

// Wandelt eine Zeitangabe in die Wanduhr-Zeit der Zone "ziel" um
function nachZone(zeit, ziel) {
  if (zeit.zone === ziel || !ziel || zeit.ganztags) return zeit.wanduhr;
  try {
    const utc = zeit.zone === 'UTC' ? zeit.wanduhr : (zeit.zone ? wanduhrZuUtc(zeit.wanduhr, zeit.zone) : zeit.wanduhr);
    return ziel === 'UTC' ? utc : wanduhrIn(ziel, utc);
  } catch (_) {
    return zeit.wanduhr;
  }
}

// ---------------------------------------------------------------------
// ICS-Datei lesen
// ---------------------------------------------------------------------

function zeilenEntfalten(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

function zeileZerlegen(zeile) {
  let inAnfuehrung = false, trenner = -1;
  for (let i = 0; i < zeile.length; i++) {
    if (zeile[i] === '"') inAnfuehrung = !inAnfuehrung;
    if (zeile[i] === ':' && !inAnfuehrung) { trenner = i; break; }
  }
  if (trenner < 0) return null;
  const teile = zeile.slice(0, trenner).split(';');
  const parameter = {};
  for (const p of teile.slice(1)) {
    const [k, v] = p.split('=');
    if (k) parameter[k.toUpperCase()] = (v || '').replace(/^"|"$/g, '');
  }
  return { name: teile[0].toUpperCase(), parameter, wert: zeile.slice(trenner + 1) };
}

function textWert(wert) {
  return wert.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
}

function datumLesen(wert, parameter) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(wert.trim());
  if (!m) return null;
  const ganztags = !m[4];
  return {
    wanduhr: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)),
    zone: ganztags ? null : (m[7] ? 'UTC' : (parameter.TZID || null)),
    ganztags,
  };
}

function dauerLesen(wert) {
  const m = /^[+-]?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(wert.trim());
  if (!m) return 0;
  return ((+(m[1] || 0) * 7 + +(m[2] || 0)) * 24 * 3600 + +(m[3] || 0) * 3600 + +(m[4] || 0) * 60 + +(m[5] || 0)) * 1000;
}

function termineLesen(ics) {
  const termine = [];
  let aktuell = null, tiefe = 0;
  for (const zeile of zeilenEntfalten(ics)) {
    if (zeile === 'BEGIN:VEVENT') { aktuell = { ausnahmen: [] }; tiefe = 0; continue; }
    if (!aktuell) continue;
    if (zeile.startsWith('BEGIN:')) { tiefe++; continue; }      // z. B. Erinnerungen (VALARM)
    if (zeile.startsWith('END:') && tiefe > 0) { tiefe--; continue; }
    if (zeile === 'END:VEVENT') { termine.push(aktuell); aktuell = null; continue; }
    if (tiefe > 0) continue;

    const z = zeileZerlegen(zeile);
    if (!z) continue;
    switch (z.name) {
      case 'UID': aktuell.uid = z.wert; break;
      case 'SUMMARY': aktuell.titel = textWert(z.wert); break;
      case 'LOCATION': aktuell.ort = textWert(z.wert); break;
      case 'DESCRIPTION': aktuell.beschreibung = textWert(z.wert); break;
      case 'URL': aktuell.url = z.wert.trim(); break;
      case 'CATEGORIES': aktuell.kategorien = z.wert.split(/(?<!\\),/).map(textWert).filter(Boolean); break;
      case 'STATUS': aktuell.status = z.wert.toUpperCase(); break;
      case 'DTSTART': aktuell.start = datumLesen(z.wert, z.parameter); break;
      case 'DTEND': aktuell.ende = datumLesen(z.wert, z.parameter); break;
      case 'DURATION': aktuell.dauer = dauerLesen(z.wert); break;
      case 'RRULE': aktuell.regel = z.wert; break;
      case 'RECURRENCE-ID': aktuell.wiederholungsId = datumLesen(z.wert, z.parameter); break;
      case 'EXDATE':
        for (const w of z.wert.split(',')) {
          const d = datumLesen(w, z.parameter);
          if (d) aktuell.ausnahmen.push(d);
        }
        break;
    }
  }
  return termine.filter((t) => t.start);
}

// ---------------------------------------------------------------------
// Wiederholungsregeln (RRULE) ausrechnen
// ---------------------------------------------------------------------

const WOCHENTAGE = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function regelLesen(text, zone) {
  const r = { FREQ: null, INTERVAL: 1, COUNT: null, UNTIL: null, BYDAY: null, BYMONTHDAY: null, BYMONTH: null };
  for (const teil of text.split(';')) {
    const [k, v] = teil.split('=');
    if (!v) continue;
    if (k === 'FREQ') r.FREQ = v;
    if (k === 'INTERVAL') r.INTERVAL = Math.max(1, +v);
    if (k === 'COUNT') r.COUNT = +v;
    if (k === 'UNTIL') {
      const d = datumLesen(v, {});
      if (d) r.UNTIL = d.ganztags ? d.wanduhr + TAG - 1 : nachZone(d, zone);
    }
    if (k === 'BYDAY') {
      r.BYDAY = v.split(',').map((s) => {
        const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(s);
        return m ? { n: m[1] ? +m[1] : 0, tag: WOCHENTAGE[m[2]] } : null;
      }).filter(Boolean);
    }
    if (k === 'BYMONTHDAY') r.BYMONTHDAY = v.split(',').map(Number);
    if (k === 'BYMONTH') r.BYMONTH = v.split(',').map(Number);
  }
  return r;
}

function tageImMonat(jahr, monat) {
  return new Date(Date.UTC(jahr, monat + 1, 0)).getUTCDate();
}

// Kandidaten-Tage (als Tag des Monats) innerhalb eines Monats
function tageImMonatNachRegel(jahr, monat, r, starttag) {
  const anzahl = tageImMonat(jahr, monat);
  const tage = [];
  if (r.BYDAY) {
    for (const { n, tag } of r.BYDAY) {
      const passende = [];
      for (let d = 1; d <= anzahl; d++) {
        if (new Date(Date.UTC(jahr, monat, d)).getUTCDay() === tag) passende.push(d);
      }
      if (n > 0 && passende[n - 1]) tage.push(passende[n - 1]);
      else if (n < 0 && passende[passende.length + n]) tage.push(passende[passende.length + n]);
      else if (n === 0) tage.push(...passende);
    }
  } else if (r.BYMONTHDAY) {
    for (const d of r.BYMONTHDAY) {
      const tag = d > 0 ? d : anzahl + d + 1;
      if (tag >= 1 && tag <= anzahl) tage.push(tag);
    }
  } else if (starttag <= anzahl) {
    tage.push(starttag);
  }
  return tage;
}

// Liefert alle Startzeitpunkte (Wanduhr der Quellzone) bis "bis"
function wiederholungen(start, r, bis) {
  const s = new Date(start);
  const J = s.getUTCFullYear(), M = s.getUTCMonth(), D = s.getUTCDate();
  const uhrzeit = start - Date.UTC(J, M, D);
  const ergebnis = [];
  let anzahl = 0;

  for (let p = 0; p < 20000; p++) {
    let periodenStart, kandidaten = [];
    const schritt = p * r.INTERVAL;

    if (r.FREQ === 'DAILY') {
      periodenStart = Date.UTC(J, M, D + schritt);
      const wt = new Date(periodenStart).getUTCDay();
      if (!r.BYDAY || r.BYDAY.some((b) => b.tag === wt)) kandidaten = [periodenStart + uhrzeit];
    } else if (r.FREQ === 'WEEKLY') {
      const montag = D - ((s.getUTCDay() + 6) % 7);
      periodenStart = Date.UTC(J, M, montag + schritt * 7);
      const tage = r.BYDAY ? r.BYDAY.map((b) => b.tag) : [s.getUTCDay()];
      kandidaten = tage.map((t) => periodenStart + ((t + 6) % 7) * TAG + uhrzeit);
    } else if (r.FREQ === 'MONTHLY') {
      periodenStart = Date.UTC(J, M + schritt, 1);
      const d = new Date(periodenStart);
      kandidaten = tageImMonatNachRegel(d.getUTCFullYear(), d.getUTCMonth(), r, D)
        .map((tag) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), tag) + uhrzeit);
    } else if (r.FREQ === 'YEARLY') {
      const jahr = J + schritt;
      periodenStart = Date.UTC(jahr, 0, 1);
      for (const monat of (r.BYMONTH || [M + 1])) {
        for (const tag of tageImMonatNachRegel(jahr, monat - 1, r, D)) {
          kandidaten.push(Date.UTC(jahr, monat - 1, tag) + uhrzeit);
        }
      }
    } else {
      return [start];                                   // unbekannte Regel: nur der erste Termin
    }

    if (periodenStart >= bis) break;
    kandidaten.sort((a, b) => a - b);
    for (const k of kandidaten) {
      if (k < start) continue;
      if (r.UNTIL !== null && k > r.UNTIL) return ergebnis;
      anzahl++;
      if (r.COUNT !== null && anzahl > r.COUNT) return ergebnis;
      if (k >= bis) return ergebnis;
      ergebnis.push(k);
    }
  }
  return ergebnis;
}

// ---------------------------------------------------------------------
// Termine im Zeitraum [von, bis) bestimmen (Berliner Wanduhr-Zeit)
// ---------------------------------------------------------------------

function alsText(ms) {
  return new Date(ms).toISOString().slice(0, 16);      // "2026-12-05T16:30"
}

function termineImZeitraum(ics, von, bis, mitDetails = false) {
  const alle = termineLesen(ics);

  // Einzeln verschobene/geänderte Termine einer Serie merken
  const geaendert = {};
  for (const t of alle) {
    if (t.wiederholungsId && t.uid) (geaendert[t.uid] = geaendert[t.uid] || []).push(t.wiederholungsId);
  }

  const ergebnis = [];
  for (const t of alle) {
    if (t.status === 'CANCELLED') continue;
    // Vom Planer übernommene Ausflüge zeigt die App selbst an (als "Ausflug") – hier überspringen
    if (!mitDetails && /@familienplaner$/i.test(t.uid || '')) continue;
    const zone = t.start.zone;
    const ganztags = t.start.ganztags;

    let dauer;
    if (t.ende) dauer = nachZone(t.ende, zone) - t.start.wanduhr;
    else if (t.dauer) dauer = t.dauer;
    else dauer = ganztags ? TAG : 0;
    dauer = Math.max(0, dauer);

    // Zeitraum großzügig in die Quellzone übertragen (± 1 Tag Puffer)
    const bisQuelle = bis + TAG;

    let starts;
    if (t.regel && !t.wiederholungsId) {
      starts = wiederholungen(t.start.wanduhr, regelLesen(t.regel, zone), bisQuelle);
      const weg = new Set();
      for (const a of t.ausnahmen) weg.add(nachZone(a, zone));
      for (const g of (geaendert[t.uid] || [])) weg.add(nachZone(g, zone));
      starts = starts.filter((s) => !weg.has(s));
    } else {
      starts = [t.start.wanduhr];
    }

    for (const s of starts) {
      const startB = ganztags ? s : nachBerlin(s, zone);
      const endeB = ganztags ? s + dauer : nachBerlin(s + dauer, zone);
      if (startB < bis && Math.max(endeB, startB + 1) > von) {
        const eintrag = {
          titel: t.titel || '(ohne Titel)',
          ort: t.ort || '',
          start: alsText(startB),
          ende: alsText(Math.max(endeB, startB)),
          ganztags,
        };
        if (mitDetails) {                                // nur für Veranstaltungstipps
          eintrag.uid = (t.uid || eintrag.titel) + (starts.length > 1 ? '#' + eintrag.start : '');
          eintrag.beschreibung = t.beschreibung || '';
          eintrag.url = t.url || '';
          eintrag.kategorien = t.kategorien || [];
        }
        ergebnis.push(eintrag);
      }
    }
  }
  ergebnis.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : (b.ganztags ? 1 : 0) - (a.ganztags ? 1 : 0)));
  return ergebnis;
}

// ---------------------------------------------------------------------
// Gesetzliche Feiertage in Sachsen
// (Fronleichnam gilt in Sachsen nur in einzelnen Gemeinden – nicht enthalten)
// ---------------------------------------------------------------------

function ostersonntag(jahr) {                         // Gaußsche Osterformel (gregorianisch)
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(jahr, monat - 1, tag);
}

function feiertageSachsen(jahr) {
  const ostern = ostersonntag(jahr);
  const novem22 = Date.UTC(jahr, 10, 22);
  const bussUndBettag = novem22 - ((new Date(novem22).getUTCDay() - 3 + 7) % 7) * TAG;  // letzter Mittwoch vor dem 23.11.
  return [
    [Date.UTC(jahr, 0, 1), 'Neujahr'],
    [ostern - 2 * TAG, 'Karfreitag'],
    [ostern + 1 * TAG, 'Ostermontag'],
    [Date.UTC(jahr, 4, 1), 'Tag der Arbeit'],
    [ostern + 39 * TAG, 'Christi Himmelfahrt'],
    [ostern + 50 * TAG, 'Pfingstmontag'],
    [Date.UTC(jahr, 9, 3), 'Tag der Deutschen Einheit'],
    [Date.UTC(jahr, 9, 31), 'Reformationstag'],
    [bussUndBettag, 'Buß- und Bettag'],
    [Date.UTC(jahr, 11, 25), '1. Weihnachtstag'],
    [Date.UTC(jahr, 11, 26), '2. Weihnachtstag'],
  ];
}

function feiertageImZeitraum(von, bis) {
  const jahre = new Set([new Date(von).getUTCFullYear(), new Date(bis).getUTCFullYear()]);
  const ergebnis = [];
  for (const jahr of jahre) {
    for (const [datum, name] of feiertageSachsen(jahr)) {
      if (datum >= von && datum < bis) {
        ergebnis.push({ titel: name, ort: '', start: alsText(datum), ende: alsText(datum + TAG), ganztags: true, quelle: 'feiertag' });
      }
    }
  }
  return ergebnis;
}


// ---------------------------------------------------------------------
// Veranstaltungstipps von LipzKidz (öffentliches Kalender-Abo)
// Der Feed liefert je Abruf nur ca. 30 Veranstaltungen ab einem Startdatum.
// Deshalb blättern wir mit "tribe-bar-date" weiter, bis 3 Wochen abgedeckt sind.
// ---------------------------------------------------------------------

const LIPZKIDZ_URL = 'https://lipzkidz.family/?post_type=tribe_events&ical=1&eventDisplay=list';
const TIPP_TAGE = 21;
const TIPP_SEITEN_MAX = 8;

// Altersangabe aus Titel oder Beschreibung lesen: "ab 4 Jahren", "6–9 Jahre", "9 bis 12 J.", "(3+)", "Kinder ab 5"
// Liefert { von, bis } (eines davon kann null sein) oder null
function alterLesen(titel, beschreibung) {
  const J = '\\s*(?:J\\.|J\\b|Jahr|jährig|-jährig)';
  const muster = [
    [new RegExp('(?:von\\s*)?(\\d{1,2})\\s*(?:–|-|bis)\\s*(\\d{1,2})' + J, 'i'), 'vonbis'],
    [new RegExp('zwischen\\s*(\\d{1,2})\\s*und\\s*(\\d{1,2})' + J, 'i'), 'vonbis'],
    [new RegExp('\\bab\\s*(\\d{1,2})' + J, 'i'), 'von'],
    [/\b(?:Kinder|Kids|Mädchen|Jungen|Jungs|Familien mit Kindern)\s+ab\s+(\d{1,2})\b(?!\s*(?:Uhr|:|\.\d|€|Euro))/i, 'von'],
    [/\(\s*(\d{1,2})\s*\+\s*\)|\bab\s*(\d{1,2})\s*\+/, 'von'],
    [new RegExp('\\b(?:bis|unter)\\s*(\\d{1,2})' + J, 'i'), 'bis'],
    [/\b(?:Babys?|Krabbel\w*|Säugling\w*)\b/i, 'baby'],
  ];
  for (const text of [titel || '', beschreibung || '']) {
    for (const [regel, art] of muster) {
      const m = regel.exec(text);
      if (!m) continue;
      if (art === 'vonbis') {
        const von = +m[1], bis = +m[2];
        if (von <= bis && bis <= 18) return { von, bis };
      } else if (art === 'von') {
        const von = +(m[1] || m[2]);
        if (von <= 18) return { von, bis: null };
      } else if (art === 'bis') {
        const bis = +m[1];
        if (bis <= 18) return { von: null, bis: art === 'bis' && /unter/i.test(m[0]) ? bis - 1 : bis };
      } else if (art === 'baby') {
        return { von: 0, bis: 1 };
      }
    }
  }
  return null;
}

function kuerzen(text, laenge) {
  if (!text || text.length <= laenge) return text || '';
  const schnitt = text.slice(0, laenge);
  return schnitt.slice(0, Math.max(schnitt.lastIndexOf(' '), laenge - 30)) + ' …';
}

function tippAus(t) {
  const start = Date.parse(t.start + ':00Z'), ende = Date.parse(t.ende + ':00Z');
  const tage = (ende - start) / TAG;
  const link = /^https:\/\//i.test(t.url) ? t.url : '';
  return {
    uid: t.uid,
    titel: t.titel,
    start: t.start,
    ende: t.ende,
    ganztags: t.ganztags,
    lang: t.ganztags ? tage > 1 : t.start.slice(0, 10) !== t.ende.slice(0, 10),   // läuft über mehrere Tage
    ort: t.ort,
    ortKurz: (t.ort || '').split(',')[0].trim(),
    online: /^online$/i.test((t.ort || '').trim()),
    link,
    kategorien: t.kategorien.slice(0, 3),
    info: kuerzen(t.beschreibung, 600),
    alter: alterLesen(t.titel, t.beschreibung),
  };
}

function tagText(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

// Holt den Feed seitenweise; "holen" ist austauschbar (für Tests)
async function tippsHolen(von, bis, holen) {
  const gefunden = new Map();
  let ab = von;
  for (let seite = 0; seite < TIPP_SEITEN_MAX && ab < bis; seite++) {
    const ics = await holen(LIPZKIDZ_URL + '&tribe-bar-date=' + tagText(ab));
    const roh = termineLesen(ics);
    const imZeitraum = termineImZeitraum(ics, von, bis, true);
    for (const t of imZeitraum) gefunden.set(t.uid, t);

    // Spätester Starttag dieser Seite = Beginn der nächsten Seite
    let spaetester = ab;
    for (const t of roh) {
      const s = t.start.wanduhr - (t.start.wanduhr % TAG);
      if (s > spaetester) spaetester = s;
    }
    if (roh.length < 25) break;                         // Ende des Kalenders erreicht
    ab = spaetester > ab ? spaetester : ab + TAG;      // ein Tag mit >30 Terminen: weiter zum nächsten Tag
  }
  return [...gefunden.values()].map(tippAus)
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

async function holeText(link) {
  const r = await fetch(link, { headers: { 'User-Agent': 'Mozilla/5.0 (Familienplaner)' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.text();
}

// ---------------------------------------------------------------------
// Anfrage beantworten
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// Web Push (RFC 8291 Verschlüsselung "aes128gcm" + RFC 8292 VAPID)
// nur mit Web-Standard-Krypto (crypto.subtle) – läuft in Deno/Supabase
// ---------------------------------------------------------------------

const textKodierer = new TextEncoder();

function b64uZuBytes(text) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesZuB64u(bytes) {
  let bin = '';
  const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function verbinden(...teile) {
  const laenge = teile.reduce((n, t) => n + t.length, 0);
  const ergebnis = new Uint8Array(laenge);
  let pos = 0;
  for (const t of teile) { ergebnis.set(t, pos); pos += t.length; }
  return ergebnis;
}

async function hmac(schluessel, daten) {
  const k = await crypto.subtle.importKey('raw', schluessel, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, daten));
}

// Öffentlichen P-256-Schlüssel (65 Bytes, unkomprimiert) in JWK-Teile zerlegen
function rohZuJwk(roh, d) {
  const jwk = { kty: 'EC', crv: 'P-256', x: bytesZuB64u(roh.slice(1, 33)), y: bytesZuB64u(roh.slice(33, 65)), ext: true };
  if (d) jwk.d = d;
  return jwk;
}

// Neues Schlüsselpaar: { oeffentlich: b64u (65 Bytes roh), privatJwk }
async function schluesselpaarErzeugen() {
  const paar = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const roh = new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey));
  const privatJwk = await crypto.subtle.exportKey('jwk', paar.privateKey);
  return { oeffentlich: bytesZuB64u(roh), privatJwk };
}

// Inhalt verschlüsseln (RFC 8291). Für Tests lassen sich Sender-Schlüssel und Salt vorgeben.
async function verschluesseln(klartext, p256dh, authGeheimnis, test) {
  const uaOeffentlich = b64uZuBytes(p256dh);
  const auth = b64uZuBytes(authGeheimnis);

  let asPrivat, asOeffentlich;
  if (test) {
    asOeffentlich = b64uZuBytes(test.asOeffentlich);
    asPrivat = await crypto.subtle.importKey('jwk', rohZuJwk(asOeffentlich, test.asPrivat), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const paar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    asPrivat = paar.privateKey;
    asOeffentlich = new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey));
  }
  const uaSchluessel = await crypto.subtle.importKey('raw', uaOeffentlich, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhGeheimnis = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaSchluessel }, asPrivat, 256));

  // Schlüsselableitung (HKDF mit HMAC-SHA-256)
  const prkSchluessel = await hmac(auth, ecdhGeheimnis);
  const schluesselInfo = verbinden(textKodierer.encode('WebPush: info\0'), uaOeffentlich, asOeffentlich, new Uint8Array([1]));
  const ikm = await hmac(prkSchluessel, schluesselInfo);
  const salt = test ? b64uZuBytes(test.salt) : crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, textKodierer.encode('Content-Encoding: aes128gcm\0\x01'))).slice(0, 16);
  const nonce = (await hmac(prk, textKodierer.encode('Content-Encoding: nonce\0\x01'))).slice(0, 12);

  // Ein Datensatz: Klartext + Trennzeichen 0x02, verschlüsselt mit AES-128-GCM
  const aes = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const gepolstert = verbinden(textKodierer.encode(klartext), new Uint8Array([2]));
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, gepolstert));

  // Kopf: Salt (16) | Datensatzgröße 4096 (4) | Länge Schlüssel (1) | Sender-Schlüssel (65)
  const kopf = verbinden(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asOeffentlich.length]), asOeffentlich);
  return verbinden(kopf, chiffre);
}

// VAPID-Anmeldung (RFC 8292): signiertes JWT für den Push-Dienst des Endgeräts
async function vapidKopf(endpunkt, vapid) {
  const aud = new URL(endpunkt).origin;
  const kopf = bytesZuB64u(textKodierer.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const inhalt = bytesZuB64u(textKodierer.encode(JSON.stringify({
    aud, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: vapid.absender,
  })));
  const schluessel = await crypto.subtle.importKey('jwk', vapid.privatJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signatur = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, schluessel, textKodierer.encode(kopf + '.' + inhalt));
  return 'vapid t=' + kopf + '.' + inhalt + '.' + bytesZuB64u(signatur) + ', k=' + vapid.oeffentlich;
}

// Eine Mitteilung an ein Abo schicken. Ergebnis: { ok, status, weg (Abo ungültig) }
async function pushSenden(abo, nachricht, vapid) {
  const koerper = await verschluesseln(JSON.stringify(nachricht), abo.p256dh, abo.auth);
  const r = await fetch(abo.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidKopf(abo.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(12 * 60 * 60),
      Urgency: 'normal',
    },
    body: koerper,
  });
  let text = '';
  try { text = await r.text(); } catch (_) { /* egal */ }
  return { ok: r.ok, status: r.status, weg: r.status === 404 || r.status === 410, text: text.slice(0, 200) };
}


// ---------------------------------------------------------------------
// Datenbank (mit dem geheimen Schlüssel, den Supabase der Funktion mitgibt)
// ---------------------------------------------------------------------

function geheimerSchluessel() {
  try {
    const neue = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const schluessel = neue.default || Object.values(neue)[0];
    if (schluessel) return schluessel;
  } catch (_) { /* nicht vorhanden */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

async function db(pfad, optionen = {}) {
  const schluessel = geheimerSchluessel();
  const kopf = { apikey: schluessel, 'Content-Type': 'application/json', ...(optionen.kopf || {}) };
  if (!schluessel.startsWith('sb_')) kopf.Authorization = 'Bearer ' + schluessel;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/' + pfad, {
    method: optionen.methode || 'GET', headers: kopf,
    body: optionen.daten ? JSON.stringify(optionen.daten) : undefined,
  });
  if (!r.ok) throw new Error('Datenbank ' + r.status + ': ' + (await r.text()).slice(0, 160));
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

// Schlüsselpaar für Mitteilungen + Zeitplan-Token: werden beim ersten Bedarf erzeugt und
// nur in der Tabelle push_schluessel gespeichert (für die App unsichtbar)
async function pushEinstellungen() {
  const vorhanden = await db('push_schluessel?id=eq.1&select=*');
  if (vorhanden && vorhanden.length) return vorhanden[0];
  const paar = await schluesselpaarErzeugen();
  const token = bytesZuB64u(crypto.getRandomValues(new Uint8Array(24)));
  const neu = { id: 1, oeffentlich: paar.oeffentlich, privat_jwk: paar.privatJwk, cron_token: token, projekt_url: Deno.env.get('SUPABASE_URL') };
  await db('push_schluessel', { methode: 'POST', daten: neu, kopf: { Prefer: 'resolution=ignore-duplicates' } });
  return (await db('push_schluessel?id=eq.1&select=*'))[0];
}

function vapidAus(einst) {
  return { oeffentlich: einst.oeffentlich, privatJwk: einst.privat_jwk, absender: 'https://tonymoe-fp.github.io/familienplaner/' };
}

// ---------------------------------------------------------------------
// Inhalte der Mitteilungen
// ---------------------------------------------------------------------

const WOCHENTAG_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

function datumTextB(ms) { return new Date(ms).toISOString().slice(0, 10); }

function tagTitel(ms) {
  const d = new Date(ms);
  return WOCHENTAG_LANG[d.getUTCDay()] + ' ' + d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.';
}

// Abend-Vorschau für den nächsten Tag (für alle gleich)
async function abendVorschau(morgenB) {
  const morgen = datumTextB(morgenB);
  const zeilen = [];
  // Termine für die ganze kommende Schulwoche laden (für den Sport-Hinweis am Sonntag)
  const { termine } = await kalenderTermine(morgenB, morgenB + 5 * TAG);
  const schulfreiAm = (tagB) => {
    const tag = datumTextB(tagB);
    return termine.some((t) => t.start.slice(0, 10) <= tag && t.ende.slice(0, 10) > tag &&
      (t.quelle === 'feiertag' || (t.quelle === 'schule' && t.ganztags && /ferien|unterrichtsfrei|schließ/i.test(t.titel))));
  };

  // Von der Familie ausgeblendete Termine (Tabelle termine_ausgeblendet)
  const ausgeblendet = await db('termine_ausgeblendet?select=quelle,titel,datum');
  const istAusgeblendet = (t) => ausgeblendet.some((a) => a.quelle === t.quelle &&
    a.titel.trim().toLowerCase() === t.titel.trim().toLowerCase() && (!a.datum || a.datum === t.start.slice(0, 10)));

  // Termine aus Familien- und Schulkalender (ganztägige zuerst)
  const amTag = termine.filter((t) => !istAusgeblendet(t) && t.start.slice(0, 10) <= morgen && (t.ganztags ? t.ende.slice(0, 10) > morgen : t.start.slice(0, 10) === morgen));
  amTag.sort((a, b) => (a.ganztags === b.ganztags ? (a.start < b.start ? -1 : 1) : a.ganztags ? -1 : 1));
  for (const t of amTag.slice(0, 6)) zeilen.push('• ' + (t.ganztags ? '' : t.start.slice(11, 16) + ' ') + t.titel);
  if (amTag.length > 6) zeilen.push('• … und ' + (amTag.length - 6) + ' weitere Termine');

  const [personen, plaene, kita, ausfluege, aufgaben] = await Promise.all([
    db('personen?select=id,name,geburtstag,im_haushalt'),
    db('stundenplaene?select=*'),
    db('kita_termine?select=*&datum=lte.' + morgen),
    db('ausfluege?select=*&datum=eq.' + morgen),
    db('aufgaben?select=titel&erledigt=eq.false&faellig=eq.' + morgen),
  ]);
  const name = (id) => (personen.find((p) => p.id === id) || {}).name || '';
  const wt = (new Date(morgenB).getUTCDay() + 6) % 7 + 1;        // Montag = 1

  // Kita
  const gruppen = plaene.filter((s) => s.art === 'kita');
  for (const k of kita.filter((k) => (k.bis || k.datum) >= morgen)) {
    const kinder = gruppen.filter((s) => k.fuer === 'alle' || s.gruppe === k.fuer).map((s) => name(s.person)).filter(Boolean);
    if (!kinder.length) continue;
    const kitaTitel = (k.schliesstag ? 'Kita zu: ' : 'Kita: ') + k.titel;
    const kitaVersteckt = ausgeblendet.some((a) => a.quelle === 'kita' && (!a.datum || a.datum === k.datum) &&
      [kitaTitel, kitaTitel + (k.fuer !== 'alle' ? ' (' + kinder.join(', ') + ')' : '')].some((t) => t.toLowerCase() === a.titel.trim().toLowerCase()));
    if (kitaVersteckt) continue;
    zeilen.push('• ' + (k.schliesstag ? '🔒 Kita zu: ' : '🧸 Kita: ') + k.titel + (k.fuer !== 'alle' ? ' (' + kinder.join(', ') + ')' : '') + (k.hinweis ? ' – ' + k.hinweis : ''));
  }
  // Schule: Sportsachen bleiben die Woche über in der Schule – daher nur sonntags
  // (Vorschau auf Montag) erinnern, wenn in der kommenden Woche an einem Schultag Sport ist
  if (wt === 1) {
    for (const s of plaene.filter((s) => s.art === 'schule')) {
      let sportTage = 0;
      for (let i = 0; i < 5; i++) {
        if (schulfreiAm(morgenB + i * TAG)) continue;
        const faecher = ((s.plan.faecher || {})[i + 1] || []).filter((f) => (f || '').trim());
        if (faecher.some((f) => /sport|schwimm/i.test(f))) sportTage++;
      }
      if (sportTage) zeilen.push('• 🏃 Sportsachen für ' + name(s.person) + ' einpacken (diese Woche ' + sportTage + '× Sport)');
    }
  }
  for (const a of ausfluege) zeilen.push('• 🧭 Ausflug: ' + a.titel + (a.start_zeit ? ' ' + a.start_zeit : ''));
  for (const p of personen) {
    if (p.geburtstag && p.im_haushalt !== false && p.geburtstag.slice(5) === morgen.slice(5)) zeilen.push('• 🎂 ' + p.name + ' hat Geburtstag');
  }
  if (aufgaben.length) zeilen.push('• ✅ ' + aufgaben.length + (aufgaben.length === 1 ? ' Aufgabe' : ' Aufgaben') + ' fällig: ' + aufgaben.map((a) => a.titel).slice(0, 3).join(', ') + (aufgaben.length > 3 ? ' …' : ''));

  return { titel: 'Morgen, ' + tagTitel(morgenB), text: zeilen.join('\n'), url: '?seite=termine', tag: 'abend-' + morgen, leer: zeilen.length === 0 };
}

// Morgens: fällige und überfällige Aufgaben (gefiltert nach Person des Geräts, wenn gewählt)
async function aufgabenMorgens(heuteB, person) {
  const heute = datumTextB(heuteB);
  const alle = await db('aufgaben?select=titel,faellig,zustaendig&erledigt=eq.false&faellig=lte.' + heute + '&order=faellig.asc');
  const meine = alle.filter((a) => !person || !a.zustaendig || !a.zustaendig.length || a.zustaendig.indexOf(person) !== -1);
  const heuteFaellig = meine.filter((a) => a.faellig === heute);
  const ueberfaellig = meine.length - heuteFaellig.length;
  const namen = heuteFaellig.concat(meine.filter((a) => a.faellig !== heute)).map((a) => a.titel);
  let text = namen.slice(0, 5).join(', ') + (namen.length > 5 ? ' …' : '');
  if (ueberfaellig) text += '\n(' + ueberfaellig + ' davon überfällig)';
  return { titel: meine.length === 1 ? 'Heute 1 Aufgabe' : 'Heute ' + meine.length + ' Aufgaben', text, url: '?seite=aufgaben', tag: 'aufgaben-' + heute, leer: meine.length === 0 };
}

// ---------------------------------------------------------------------
// Zeitplan-Lauf (alle 5 Minuten): verschickt fällige Mitteilungen genau einmal pro Tag
// ---------------------------------------------------------------------

const ZEITFENSTER = [
  { art: 'aufgaben', ab: 6 * 60 + 30 },     // 6:30
  { art: 'abend', ab: 20 * 60 },            // 20:00
];
const FENSTER_MINUTEN = 60;                 // so lange darf eine Mitteilung nachgeholt werden

async function mitteilungenLauf(einst) {
  const jetztB = wanduhrIn(ZEITZONE, Date.now());
  const heuteB = jetztB - (jetztB % TAG);
  const minuten = Math.floor((jetztB - heuteB) / 60000);
  const faellig = ZEITFENSTER.filter((f) => minuten >= f.ab && minuten < f.ab + FENSTER_MINUTEN);
  if (!faellig.length) return { faellig: [] };

  const abos = await db('push_abos?select=*');
  const heute = datumTextB(heuteB);
  const gesendet = await db('push_gesendet?select=endpoint,art&datum=eq.' + heute);
  const schonDa = new Set(gesendet.map((g) => g.endpoint + '|' + g.art));
  const vapid = vapidAus(einst);
  const bericht = [];
  let vorschau = null;

  for (const f of faellig) {
    for (const abo of abos.filter((a) => a[f.art] && !schonDa.has(a.endpoint + '|' + f.art))) {
      let nachricht;
      if (f.art === 'abend') nachricht = vorschau || (vorschau = await abendVorschau(heuteB + TAG));
      else nachricht = await aufgabenMorgens(heuteB, abo.person);
      // als erledigt merken – auch wenn es nichts zu melden gibt
      await db('push_gesendet', { methode: 'POST', daten: { endpoint: abo.endpoint, art: f.art, datum: heute }, kopf: { Prefer: 'resolution=ignore-duplicates' } });
      if (nachricht.leer) { bericht.push(f.art + ': nichts'); continue; }
      const e = await pushSenden(abo, nachricht, vapid);
      bericht.push(f.art + ': ' + e.status);
      if (e.weg) await db('push_abos?endpoint=eq.' + encodeURIComponent(abo.endpoint), { methode: 'DELETE' });
      else await db('push_abos?endpoint=eq.' + encodeURIComponent(abo.endpoint), { methode: 'PATCH', daten: { zuletzt_status: e.status, zuletzt_am: new Date().toISOString() } });
    }
  }
  // Alte Einträge aufräumen (älter als 7 Tage)
  await db('push_gesendet?datum=lt.' + datumTextB(heuteB - 7 * TAG), { methode: 'DELETE' });
  return { faellig: faellig.map((f) => f.art), bericht };
}

// Termine aus Familien- und Schulkalender plus Feiertage für einen Zeitraum
async function kalenderTermine(von, bis) {
  const quellen = [
    { name: 'familie', secret: 'KALENDER_URL', pflicht: true },
    { name: 'schule', secret: 'KALENDER_SCHULE_URL', pflicht: false },
  ];
  let termine = feiertageImZeitraum(von, bis);
  const warnungen = [];
  for (const quelle of quellen) {
    const links = (Deno.env.get(quelle.secret) || '')
      .split(/[\s,]+/).filter(Boolean)
      .map((l) => l.replace(/^webcal:\/\//i, 'https://'));
    for (const link of links) {
      try {
        const r = await fetch(link, { headers: { 'User-Agent': 'Mozilla/5.0 (Familienplaner)' } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const gefunden = termineImZeitraum(await r.text(), von, bis);
        for (const t of gefunden) t.quelle = quelle.name;
        termine = termine.concat(gefunden);
      } catch (fehler) {
        if (quelle.pflicht) return { termine: [], warnungen, fehler: 'Kalender nicht erreichbar (' + fehler.message + ')' };
        warnungen.push(quelle.name + ': ' + fehler.message);   // Schulkalender kaputt? Rest trotzdem zeigen
      }
    }
  }
  termine.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  return { termine, warnungen, fehler: null };
}

function antwort(daten, status = 200) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

// Prüft bei Supabase, ob die Anfrage vom angemeldeten Familienkonto kommt
async function istAngemeldet(anfrage) {
  const token = (anfrage.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const apikey = anfrage.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!token) return false;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', {
    headers: { Authorization: 'Bearer ' + token, apikey },
  });
  return r.ok;
}

if (typeof Deno !== 'undefined' && Deno.serve) {
  Deno.serve(async (anfrage) => {
    if (anfrage.method === 'OPTIONS') return new Response('ok', { headers: CORS });

    try {
      // Zeitplan (pg_cron): geheimes Token statt Anmeldung
      const cronToken = anfrage.headers.get('x-cron-token');
      if (cronToken) {
        const einst = await pushEinstellungen();
        if (cronToken !== einst.cron_token) return antwort({ fehler: 'Falsches Token' }, 401);
        return antwort(await mitteilungenLauf(einst));
      }

      if (!(await istAngemeldet(anfrage))) return antwort({ fehler: 'Nicht angemeldet' }, 401);

      // Was wird gewünscht? { art: 'tipps' } = Veranstaltungstipps, sonst Termine
      let art = '';
      let anfrageDaten = {};
      try { anfrageDaten = (await anfrage.json()) || {}; art = anfrageDaten.art || ''; } catch (_) { /* kein Inhalt = Termine */ }

      // Mitteilungen: öffentlichen Schlüssel für die App liefern (erzeugt ihn beim ersten Mal)
      if (art === 'push-schluessel') {
        const einst = await pushEinstellungen();
        return antwort({ schluessel: einst.oeffentlich });
      }

      // Mitteilungen: Test an ein Gerät ('test', 'abend' = Vorschau für morgen, 'aufgaben')
      if (art === 'push-test') {
        const einst = await pushEinstellungen();
        const abos = await db('push_abos?select=*&endpoint=eq.' + encodeURIComponent(anfrageDaten.endpoint || ''));
        if (!abos.length) return antwort({ fehler: 'Dieses Gerät ist nicht angemeldet' }, 404);
        const jetztB = wanduhrIn(ZEITZONE, Date.now());
        const heuteB = jetztB - (jetztB % TAG);
        let nachricht = { titel: 'Familienplaner', text: '✓ Mitteilungen funktionieren auf diesem Gerät.', url: './', tag: 'test' };
        if (anfrageDaten.inhalt === 'abend') nachricht = await abendVorschau(heuteB + TAG);
        if (anfrageDaten.inhalt === 'aufgaben') nachricht = await aufgabenMorgens(heuteB, abos[0].person);
        if (nachricht.leer) nachricht.text = 'Nichts Besonderes – zu diesem Zeitpunkt käme keine Mitteilung.';
        const e = await pushSenden(abos[0], nachricht, vapidAus(einst));
        return antwort({ ok: e.ok, status: e.status, text: e.text });
      }

      if (art === 'tipps') {
        const jetztB = wanduhrIn(ZEITZONE, Date.now());
        const heuteB = jetztB - (jetztB % TAG);
        try {
          const tipps = await tippsHolen(heuteB, heuteB + TIPP_TAGE * TAG, holeText);
          return antwort({ tipps, stand: new Date().toISOString() });
        } catch (fehler) {
          return antwort({ fehler: 'LipzKidz nicht erreichbar (' + fehler.message + ')' }, 502);
        }
      }

      if (!Deno.env.get('KALENDER_URL')) return antwort({ fehler: 'Secret KALENDER_URL fehlt' }, 500);

      const jetzt = wanduhrIn(ZEITZONE, Date.now());
      const heute = jetzt - (jetzt % TAG);              // heute 00:00 (Berlin)
      const wochentag = (new Date(heute).getUTCDay() + 6) % 7;   // Montag = 0
      const von = heute - wochentag * TAG;              // Montag dieser Woche
      const bis = von + WOCHEN * 7 * TAG;

      const { termine, warnungen, fehler } = await kalenderTermine(von, bis);
      if (fehler) return antwort({ fehler }, 502);
      return antwort({ termine, warnungen, stand: new Date().toISOString() });
    } catch (fehler) {
      console.error(fehler);
      return antwort({ fehler: 'Interner Fehler: ' + (fehler && fehler.message) }, 500);
    }
  });
}

export { termineImZeitraum, wanduhrIn, feiertageSachsen, alterLesen, tippsHolen, verschluesseln, abendVorschau, aufgabenMorgens, mitteilungenLauf };
