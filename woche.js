// Familienplaner – Wochenübersicht (Montag bis Sonntag, 7 Spalten)
// Zeigt pro Tag: Termine (inkl. Schule, Feiertage, Geburtstage), fällige Aufgaben, Essen am Wochenende.
// Benutzt Helfer aus app.js (el, termine, termineStand, termineFuerTag, textZuDatum, zweistellig,
// WOCHENTAG_KURZ, MONAT_KURZ), aufgaben.js (aufgaben, zustaendigePersonen, aufgabeUmschalten, oeffneAufgabe),
// essen.js (planEintrag, datumText), personen.js (personen, naechsterGeburtstag)

var wocheVersatz = 0;            // 0 = diese Woche, 1 = nächste, 2 = übernächste
var WOCHE_MAX = 2;               // so weit reichen die Kalenderdaten (3 Wochen ab Montag)
var terminAnsicht = null;        // 'woche' oder 'liste'

function kleinerBildschirm() {
  return window.innerWidth <= 700;
}

function montagDieserWoche() {
  var h = new Date();
  var m = new Date(h.getFullYear(), h.getMonth(), h.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

// Kalenderwoche nach ISO 8601
function kalenderwoche(datum) {
  var d = new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()));
  var tag = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - tag);
  var jahresbeginn = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - jahresbeginn) / 86400000 + 1) / 7);
}

// Geburtstage für einen beliebigen Zeitraum (die Termin-Liste kennt nur die nächsten 7 Tage)
function geburtstageImZeitraum(von, bis) {
  var ergebnis = [];
  (typeof personen !== 'undefined' ? personen : []).forEach(function (p) {
    if (!p.geburtstag) return;
    var n = naechsterGeburtstag(p, von);
    if (n.tag >= bis) return;
    var ende = new Date(n.tag.getFullYear(), n.tag.getMonth(), n.tag.getDate() + 1);
    ergebnis.push({
      titel: '🎂 ' + p.name + ' wird ' + n.alter, ort: '',
      start: datumText(n.tag) + 'T00:00', ende: datumText(ende) + 'T00:00',
      ganztags: true, quelle: 'geburtstag'
    });
  });
  return ergebnis;
}

// =====================================================================
// Ansicht umschalten (Woche / Liste)
// =====================================================================

function setzeTerminAnsicht(ansicht) {
  terminAnsicht = kleinerBildschirm() ? 'liste' : ansicht;
  try { localStorage.setItem('termin-ansicht', terminAnsicht); } catch (_) { /* egal */ }
  var woche = terminAnsicht === 'woche';
  el('woche-raster').hidden = !woche;
  el('woche-blaettern').hidden = !woche;
  el('woche-titel').hidden = !woche;
  el('termine-liste').hidden = woche;
  el('ansicht-woche').classList.toggle('aktiv', woche);
  el('ansicht-liste').classList.toggle('aktiv', !woche);
  zeichneWoche();
}

function richteWocheEin() {
  var gespeichert = null;
  try { gespeichert = localStorage.getItem('termin-ansicht'); } catch (_) { /* egal */ }
  el('ansicht-woche').addEventListener('click', function () { setzeTerminAnsicht('woche'); });
  el('ansicht-liste').addEventListener('click', function () { setzeTerminAnsicht('liste'); });
  el('woche-zurueck').addEventListener('click', function () { wocheVersatz = Math.max(0, wocheVersatz - 1); zeichneWoche(); });
  el('woche-vor').addEventListener('click', function () { wocheVersatz = Math.min(WOCHE_MAX, wocheVersatz + 1); zeichneWoche(); });
  el('woche-heute').addEventListener('click', function () { wocheVersatz = 0; zeichneWoche(); });
  setzeTerminAnsicht(gespeichert || 'woche');
}

// =====================================================================
// Zeichnen
// =====================================================================

function zeichneWoche() {
  var raster = el('woche-raster');
  if (!raster || terminAnsicht !== 'woche') return;

  var montag = montagDieserWoche();
  montag.setDate(montag.getDate() + wocheVersatz * 7);
  var sonntag = new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + 6);
  var naechsterMontag = new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + 7);

  // z. B. "KW 50 · 7.–13. Dez." oder über den Monatswechsel "KW 53 · 28. Dez.–3. Jan."
  el('woche-titel').textContent = 'KW ' + kalenderwoche(montag) + ' · ' + montag.getDate() + '.'
    + (montag.getMonth() !== sonntag.getMonth() ? ' ' + MONAT_KURZ[montag.getMonth()] : '')
    + '–' + sonntag.getDate() + '. ' + MONAT_KURZ[sonntag.getMonth()];
  el('woche-zurueck').disabled = wocheVersatz === 0;
  el('woche-vor').disabled = wocheVersatz === WOCHE_MAX;
  el('woche-heute').hidden = wocheVersatz === 0;

  raster.innerHTML = '';
  var alleTermine = ohneAusflugDoppel(termineStand ? termine : []).concat(geburtstageImZeitraum(montag, naechsterMontag)).concat(ausflugTermine()).concat(kitaTermine());
  var jetzt = new Date();
  var heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());

  for (var i = 0; i < 7; i++) {
    var tag = new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + i);
    var tagEnde = new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + i + 1);
    var istHeute = tag.getTime() === heute.getTime();
    var vergangen = tag < heute;

    var spalte = document.createElement('div');
    spalte.className = 'woche-tag' + (istHeute ? ' woche-heute' : '')
      + (vergangen ? ' woche-vorbei' : '') + (i >= 5 ? ' woche-wochenende' : '');

    var kopf = document.createElement('div');
    kopf.className = 'woche-kopf';
    var wt = document.createElement('span');
    wt.className = 'woche-wt';
    wt.textContent = WOCHENTAG_KURZ[tag.getDay()];
    var nr = document.createElement('span');
    nr.className = 'woche-nr';
    nr.textContent = tag.getDate();
    kopf.appendChild(wt);
    kopf.appendChild(nr);
    spalte.appendChild(kopf);

    var inhalt = document.createElement('div');
    inhalt.className = 'woche-inhalt';

    // Termine
    termineFuerTag(alleTermine, tag, tagEnde).forEach(function (t) {
      var start = textZuDatum(t.start);
      var block = document.createElement('div');
      block.className = 'woche-termin woche-' + (t.quelle || 'familie') + (t.ganztags ? ' woche-ganztags' : '');
      if (!t.ganztags) {
        var zeit = document.createElement('span');
        zeit.className = 'woche-zeit';
        zeit.textContent = start >= tag
          ? zweistellig(start.getHours()) + ':' + zweistellig(start.getMinutes())
          : 'bis ' + zweistellig(textZuDatum(t.ende).getHours()) + ':' + zweistellig(textZuDatum(t.ende).getMinutes());
        block.appendChild(zeit);
      }
      var titel = document.createElement('span');
      titel.className = 'woche-text';
      titel.textContent = t.titel;
      block.appendChild(titel);
      if (t.ausflug) {
        block.setAttribute('role', 'button');
        block.addEventListener('click', function () { oeffneAusflug(null, t.ausflug); });
      } else if (typeof ausblendbar === 'function' && ausblendbar(t)) {
        block.setAttribute('role', 'button');
        block.style.cursor = 'pointer';
        block.addEventListener('click', function () { oeffneTerminAusblenden(t); });
      }
      inhalt.appendChild(block);
    });

    // Fällige Aufgaben (offen; heute zusätzlich die heute erledigten)
    var tagText = datumText(tag);
    aufgaben.filter(function (a) {
      if (a.faellig !== tagText) return false;
      return !a.erledigt || istHeute;
    }).forEach(function (a) {
      var zeile = document.createElement('button');
      zeile.type = 'button';
      zeile.className = 'woche-aufgabe' + (a.erledigt ? ' erledigt' : '');
      var kasten = document.createElement('span');
      kasten.className = 'woche-kasten';
      kasten.textContent = a.erledigt ? '✓' : '';
      var text = document.createElement('span');
      text.className = 'woche-text';
      text.textContent = a.titel;
      zeile.appendChild(kasten);
      zeile.appendChild(text);
      zustaendigePersonen(a).forEach(function (p) {
        var av = document.createElement('span');
        av.className = 'avatar avatar-winzig';
        av.style.background = p.farbe;
        av.textContent = p.symbol;
        zeile.appendChild(av);
      });
      zeile.addEventListener('click', function () { oeffneAufgabe(a); });
      inhalt.appendChild(zeile);
    });

    // Essen an Familientagen
    if (typeof istFamilientag === 'function' && (istFamilientag(tag) || planEintrag(tagText, 'mittag') || planEintrag(tagText, 'abend'))) {
      ['mittag', 'abend'].forEach(function (m) {
        var e = planEintrag(tagText, m);
        if (!e) return;
        var essen = document.createElement('div');
        essen.className = 'woche-essen';
        essen.textContent = (m === 'mittag' ? 'Mittag: ' : 'Abend: ') + e.gericht;
        inhalt.appendChild(essen);
      });
    }

    if (!inhalt.firstChild) {
      var leer = document.createElement('div');
      leer.className = 'woche-leer';
      leer.textContent = '–';
      inhalt.appendChild(leer);
    }

    spalte.appendChild(inhalt);
    raster.appendChild(spalte);
  }
}
