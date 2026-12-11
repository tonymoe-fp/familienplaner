// @ts-nocheck
// Familienplaner – Supabase-Funktion "ausflug-ics"
// Liefert einen angenommenen Ausflug als Kalenderdatei (.ics), damit das iPhone ihn
// mit "Hinzufügen" in den Kalender übernehmen kann.
//
// Aufruf: GET .../functions/v1/ausflug-ics?id=<Ausflug-ID>
// Die Funktion läuft OHNE Anmeldung (ein Link aus Safari kann keine Anmeldung mitschicken).
// Schutz: Die Ausflug-ID ist eine zufällige, nicht erratbare UUID. Wer den Link kennt,
// sieht genau diesen einen Ausflug (Titel, Tag, Uhrzeit, Ort) – nichts sonst.
// Gelesen wird mit dem geheimen Schlüssel, den Supabase der Funktion automatisch mitgibt
// (neu: SUPABASE_SECRET_KEYS, alt: SUPABASE_SERVICE_ROLE_KEY). Er verlässt den Server nie.
// Hinweis: Supabase-Funktionen dürfen kein HTML ausliefern – Meldungen sind deshalb reiner Text.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STANDARD_DAUER_MIN = 120;          // Ausflug mit Startzeit, aber ohne Ende: 2 Stunden

// Zeitzone Berlin (Sommer-/Winterzeit), damit der Kalender die Uhrzeit richtig versteht
const ZEITZONE_BERLIN = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Berlin',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

function textWert(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

// Zeilen länger als 75 Byte umbrechen (Regel des Kalenderformats)
function falten(zeile) {
  const kodierer = new TextEncoder();
  const teile = [];
  let aktuell = '', laenge = 0, grenze = 75;
  for (const zeichen of zeile) {
    const l = kodierer.encode(zeichen).length;
    if (laenge + l > grenze) {
      teile.push(aktuell);
      aktuell = '';
      laenge = 0;
      grenze = 74;                      // Folgezeilen beginnen mit einem Leerzeichen
    }
    aktuell += zeichen;
    laenge += l;
  }
  teile.push(aktuell);
  return teile.join('\r\n ');
}

function datumKompakt(datum) {          // "2026-12-12" -> "20261212"
  return datum.replace(/-/g, '');
}

function folgetag(datum) {
  const d = new Date(datum + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function plusMinuten(datum, zeit, minuten) {     // bleibt am selben Tag (höchstens 23:59)
  const [h, m] = zeit.split(':').map(Number);
  const gesamt = Math.min(h * 60 + m + minuten, 23 * 60 + 59);
  return datumKompakt(datum) + 'T' + String(Math.floor(gesamt / 60)).padStart(2, '0') + String(gesamt % 60).padStart(2, '0') + '00';
}

function icsAusflug(a, jetzt) {
  const zeilen = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Familienplaner//Ausflug//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  if (a.start_zeit) zeilen.push(...ZEITZONE_BERLIN);
  zeilen.push(
    'BEGIN:VEVENT',
    'UID:ausflug-' + a.id + '@familienplaner',
    'DTSTAMP:' + jetzt.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
  );
  if (a.start_zeit) {
    const ende = a.ende_zeit && a.ende_zeit > a.start_zeit
      ? datumKompakt(a.datum) + 'T' + a.ende_zeit.replace(':', '') + '00'
      : plusMinuten(a.datum, a.start_zeit, STANDARD_DAUER_MIN);
    zeilen.push('DTSTART;TZID=Europe/Berlin:' + datumKompakt(a.datum) + 'T' + a.start_zeit.replace(':', '') + '00');
    zeilen.push('DTEND;TZID=Europe/Berlin:' + ende);
  } else {
    zeilen.push('DTSTART;VALUE=DATE:' + datumKompakt(a.datum));
    zeilen.push('DTEND;VALUE=DATE:' + datumKompakt(folgetag(a.datum)));
  }
  zeilen.push('SUMMARY:' + textWert(a.titel));
  if (a.ort) zeilen.push('LOCATION:' + textWert(a.ort));
  if (/^https?:\/\/\S+$/i.test(a.link || '')) zeilen.push('URL:' + a.link);
  zeilen.push('DESCRIPTION:' + textWert('Ausflug aus dem Familienplaner – Änderungen bitte im Planer vornehmen.'
    + (a.link ? '\n' + a.link : '')));
  zeilen.push('END:VEVENT', 'END:VCALENDAR');
  return zeilen.map(falten).join('\r\n') + '\r\n';
}

function seite(text, status) {
  return new Response('Familienplaner\n\n' + text + '\n', {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// Geheimen Schlüssel finden: zuerst die neuen Schlüssel (sb_secret_…), sonst den alten service_role-Schlüssel
function geheimerSchluessel() {
  try {
    const neue = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const schluessel = neue.default || Object.values(neue)[0];
    if (schluessel) return schluessel;
  } catch (_) { /* nicht vorhanden */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

// Neue Schlüssel nur im Kopf "apikey"; alte (JWT) zusätzlich als Bearer
function kopfzeilen(schluessel) {
  const kopf = { apikey: schluessel, Accept: 'application/json' };
  if (!schluessel.startsWith('sb_')) kopf.Authorization = 'Bearer ' + schluessel;
  return kopf;
}

if (typeof Deno !== 'undefined' && Deno.serve) {
  Deno.serve(async (anfrage) => {
    try {
      if (anfrage.method !== 'GET') return seite('Nicht erlaubt.', 405);
      const id = new URL(anfrage.url).searchParams.get('id') || '';
      if (!UUID.test(id)) return seite('Dieser Link ist ungültig.', 400);

      const basis = Deno.env.get('SUPABASE_URL');
      const schluessel = geheimerSchluessel();
      if (!basis || !schluessel) return seite('Die Funktion ist nicht vollständig eingerichtet (kein Schlüssel).', 500);

      const r = await fetch(basis + '/rest/v1/ausfluege?id=eq.' + id + '&select=*', { headers: kopfzeilen(schluessel) });
      if (!r.ok) {
        // Fehlercode und Kurzgrund anzeigen (enthält keine Geheimnisse), damit wir die Ursache finden
        let grund = '';
        try { grund = ((await r.json()) || {}).message || ''; } catch (_) { /* egal */ }
        console.error('REST-Fehler', r.status, grund);
        return seite('Der Ausflug konnte nicht geladen werden (Fehler ' + r.status + (grund ? ': ' + grund : '') + ').', 502);
      }
      const treffer = await r.json();
      if (!treffer.length) return seite('Diesen Ausflug gibt es nicht mehr – vielleicht wurde er abgesagt.', 404);

      return new Response(icsAusflug(treffer[0], new Date()), {
        headers: {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'inline; filename="ausflug.ics"',
          'Cache-Control': 'no-store',
        },
      });
    } catch (fehler) {
      console.error(fehler);
      return seite('Da ist etwas schiefgegangen.', 500);
    }
  });
}

export { icsAusflug };
