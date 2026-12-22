// Familienplaner – Belohnungen für die Kinder (B1)
// Wochenziele pro Kind mit Stufen ("Lesen": ab 5× 50 ct, ab 7× 1 €).
// Woche = Montag bis Sonntag, höchstens ein Haken pro Ziel und Tag.
// Kinder haken im Tagesplan ab (nur heute); auf der Seite "Sterne" sehen alle das Sparschwein,
// Eltern holen Tage nach, nehmen Haken zurück (zweimal tippen) und markieren "ausgezahlt".
// Abgeschlossene Wochen werden in belohnungs_verdient festgeschrieben.
// Benutzt Helfer aus app.js (el, db, speichere, mitZeitlimit, zeigeHinweis), essen.js (datumText),
// aufgaben.js (textZuTag, heuteBeginn, haushalt), personen.js (personen), routinen.js (zeichneTagesplan, feiern)

var belohnZiele = [];
var belohnHaken = [];
var belohnVerdient = [];
var belohnAuszahlungen = [];
var belohnZielImEditor = null;
var belohnEditorStand = null;     // { person, symbol, stufen: [{anzahl, cent}] }
var belohnFeierTimer = null;
var belohnFestschreibenLaeuft = false;

var BELOHN_SYMBOLE = ['📖', '🧹', '🍽️', '🧺', '🛏️', '🦷', '🎹', '✏️', '🧮', '🎨', '🚲', '⚽', '🏊', '🌱', '🐶', '🥦', '🧸', '👕', '🛁', '⭐'];
var BELOHN_TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

// =====================================================================
// Hilfen: Wochen, Geld, Stufen
// =====================================================================

function wocheMontag(d) {                     // Montag 00:00 der Woche von d
  var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function wochenTage(montag) {                 // ["2026-12-21", …, "2026-12-27"]
  var tage = [];
  for (var i = 0; i < 7; i++) tage.push(datumText(new Date(montag.getFullYear(), montag.getMonth(), montag.getDate() + i)));
  return tage;
}

// kalenderwoche(datum) kommt aus woche.js

function geldText(cent) {
  var negativ = cent < 0;
  cent = Math.abs(cent);
  var text;
  if (cent < 100) text = cent + ' ct';
  else if (cent % 100 === 0) text = (cent / 100) + ' €';
  else text = (cent / 100).toFixed(2).replace('.', ',') + ' €';
  return (negativ ? '−' : '') + text;
}

function zielStufen(ziel) {
  return (ziel.stufen || []).slice().sort(function (a, b) { return a.anzahl - b.anzahl; });
}

function zielMaxTage(ziel) {
  var s = zielStufen(ziel);
  return s.length ? s[s.length - 1].anzahl : 7;
}

function centFuer(ziel, anzahl) {             // höchste erreichte Stufe
  var cent = 0;
  zielStufen(ziel).forEach(function (s) { if (anzahl >= s.anzahl) cent = s.cent; });
  return cent;
}

function naechsteStufe(ziel, anzahl) {
  var s = zielStufen(ziel);
  for (var i = 0; i < s.length; i++) if (s[i].anzahl > anzahl) return s[i];
  return null;
}

function hakenTage(zielId) {                  // Menge aller angehakten Tage eines Ziels
  var tage = {};
  belohnHaken.forEach(function (h) { if (h.ziel === zielId) tage[h.datum] = true; });
  return tage;
}

function anzahlInWoche(zielId, montag) {
  var tage = hakenTage(zielId);
  return wochenTage(montag).filter(function (t) { return tage[t]; }).length;
}

function zieleVon(personId, nurAktive) {
  return belohnZiele.filter(function (z) { return z.person === personId && (!nurAktive || z.aktiv); });
}

// Noch nicht festgeschriebene vergangene Wochen eines Ziels: [{ woche, anzahl, cent }]
function offeneVergangeneWochen(ziel) {
  var dieseWoche = datumText(wocheMontag(new Date()));
  var wochen = {};
  belohnHaken.forEach(function (h) {
    if (h.ziel !== ziel.id) return;
    var w = datumText(wocheMontag(textZuTag(h.datum)));
    if (w < dieseWoche) wochen[w] = true;
  });
  return Object.keys(wochen).filter(function (w) {
    return !belohnVerdient.some(function (v) { return v.ziel === ziel.id && v.woche === w; });
  }).map(function (w) {
    var anzahl = anzahlInWoche(ziel.id, textZuTag(w));
    return { woche: w, anzahl: anzahl, cent: centFuer(ziel, anzahl) };
  });
}

// Sparschwein: festgeschriebene Wochen + noch offene Wochen + diese Woche − Auszahlungen
function guthaben(personId) {
  var summe = 0;
  belohnVerdient.forEach(function (v) { if (v.person === personId) summe += v.cent; });
  var montag = wocheMontag(new Date());
  var montagText = datumText(montag);
  zieleVon(personId, false).forEach(function (z) {
    offeneVergangeneWochen(z).forEach(function (w) { summe += w.cent; });
    var schonFest = belohnVerdient.some(function (v) { return v.ziel === z.id && v.woche === montagText; });
    if (!schonFest) summe += centFuer(z, anzahlInWoche(z.id, montag));
  });
  belohnAuszahlungen.forEach(function (a) { if (a.person === personId) summe -= a.cent; });
  return summe;
}

// =====================================================================
// Laden und Festschreiben
// =====================================================================

function ladeBelohnungenAusSpeicher() {
  try {
    var g = JSON.parse(localStorage.getItem('belohnungen-cache') || 'null');
    if (g) {
      belohnZiele = g.ziele || []; belohnHaken = g.haken || [];
      belohnVerdient = g.verdient || []; belohnAuszahlungen = g.auszahlungen || [];
    }
  } catch (_) { /* egal */ }
}

async function ladeBelohnungen() {
  try {
    var r = await mitZeitlimit(Promise.all([
      db.from('belohnungs_ziele').select('*').order('erstellt_am', { ascending: true }),
      db.from('belohnungs_haken').select('*'),
      db.from('belohnungs_verdient').select('*').order('woche', { ascending: false }),
      db.from('belohnungs_auszahlungen').select('*').order('erstellt_am', { ascending: false })
    ]));
    for (var i = 0; i < r.length; i++) if (r[i].error) throw r[i].error;
    belohnZiele = r[0].data; belohnHaken = r[1].data;
    belohnVerdient = r[2].data; belohnAuszahlungen = r[3].data;
    try {
      localStorage.setItem('belohnungen-cache', JSON.stringify({
        ziele: belohnZiele, haken: belohnHaken, verdient: belohnVerdient, auszahlungen: belohnAuszahlungen
      }));
    } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der Belohnungen:', fehler);
  }
  belohnungenNeuZeichnen();
  festschreiben();
}

function belohnungenNeuZeichnen() {
  var tagesplan = document.querySelector('.seite[data-seite="tagesplan"]');
  if (tagesplan && !tagesplan.hidden) zeichneTagesplan();
  zeichneSterne();
}

// Vergangene Wochen festschreiben (einmalig, jedes Gerät darf; doppelte werden ignoriert)
async function festschreiben(auchDieseWoche, nurZiel) {
  if (belohnFestschreibenLaeuft) return;
  var zeilen = [];
  var montag = datumText(wocheMontag(new Date()));
  belohnZiele.forEach(function (z) {
    if (nurZiel && z.id !== nurZiel.id) return;
    var wochen = offeneVergangeneWochen(z);
    if (auchDieseWoche) {
      var anzahl = anzahlInWoche(z.id, textZuTag(montag));
      if (anzahl) wochen.push({ woche: montag, anzahl: anzahl, cent: centFuer(z, anzahl) });
    }
    wochen.forEach(function (w) {
      zeilen.push({ person: z.person, ziel: z.id, titel: z.titel, symbol: z.symbol, woche: w.woche, anzahl: w.anzahl, cent: w.cent });
    });
  });
  if (!zeilen.length) return;
  belohnFestschreibenLaeuft = true;
  var geklappt = await speichere(function () {
    return db.from('belohnungs_verdient').upsert(zeilen, { onConflict: 'ziel,woche', ignoreDuplicates: true });
  });
  belohnFestschreibenLaeuft = false;
  if (!geklappt) return;
  try {
    var neu = await mitZeitlimit(db.from('belohnungs_verdient').select('*').order('woche', { ascending: false }));
    if (!neu.error) { belohnVerdient = neu.data; belohnungenNeuZeichnen(); }
  } catch (_) { /* egal */ }
}

// =====================================================================
// Abhaken
// =====================================================================

async function belohnHakenSetzen(ziel, datum, quelleElement) {
  if (hakenTage(ziel.id)[datum]) return;
  var montag = wocheMontag(textZuTag(datum));
  var vorher = anzahlInWoche(ziel.id, montag);
  var centVorher = centFuer(ziel, vorher);
  var temp = { id: 'neu-' + Date.now(), ziel: ziel.id, datum: datum };
  belohnHaken.push(temp);
  var nachher = vorher + 1;
  var centNachher = centFuer(ziel, nachher);
  if (quelleElement && typeof feiern === 'function') feiern(quelleElement);
  belohnungenNeuZeichnen();
  if (centNachher > centVorher) zeigeBelohnungsFeier(ziel, nachher, centNachher, centVorher > 0);

  var geklappt = await speichere(function () {
    return db.from('belohnungs_haken').insert({ ziel: ziel.id, datum: datum });
  });
  if (!geklappt) {
    belohnHaken = belohnHaken.filter(function (h) { return h !== temp; });
    belohnungenNeuZeichnen();
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'tagesplan-hinweis');
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'sterne-hinweis');
    return;
  }
  ladeBelohnungen();
}

async function belohnHakenEntfernen(ziel, datum) {
  var alt = belohnHaken.slice();
  belohnHaken = belohnHaken.filter(function (h) { return !(h.ziel === ziel.id && h.datum === datum); });
  belohnungenNeuZeichnen();
  var geklappt = await speichere(function () {
    return db.from('belohnungs_haken').delete().eq('ziel', ziel.id).eq('datum', datum);
  });
  if (!geklappt) {
    belohnHaken = alt;
    belohnungenNeuZeichnen();
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'sterne-hinweis');
    return;
  }
  ladeBelohnungen();
}

// Knopf, der beim ersten Tippen nachfragt und erst beim zweiten Tippen auslöst
function zweimalTippen(knopf, frage, aktion) {
  var original = null;
  var timer = null;
  knopf.addEventListener('click', function (e) {
    e.stopPropagation();
    if (knopf.classList.contains('nachfragen')) {
      clearTimeout(timer);
      knopf.classList.remove('nachfragen');
      aktion();
      return;
    }
    original = knopf.innerHTML;
    knopf.classList.add('nachfragen');
    if (frage) knopf.textContent = frage;
    timer = setTimeout(function () {
      knopf.classList.remove('nachfragen');
      if (frage) knopf.innerHTML = original;
    }, 3500);
  });
}

// =====================================================================
// Tagesplan: Wochenziel-Karte pro Kind (nur heute abhakbar)
// =====================================================================

function belohnungsKasten(person) {
  var ziele = zieleVon(person.id, true);
  if (!ziele.length) return null;
  var kasten = document.createElement('div');
  kasten.className = 'bz-kasten';
  var titel = document.createElement('div');
  titel.className = 'plan-zeit';
  titel.textContent = 'Wochenziel' + (ziele.length > 1 ? 'e' : '');
  kasten.appendChild(titel);
  var heute = datumText(new Date());
  var montag = wocheMontag(new Date());
  ziele.forEach(function (z) { kasten.appendChild(wochenzielKarte(z, person, heute, montag)); });
  return kasten;
}

function wochenzielKarte(ziel, person, heute, montag) {
  var tage = hakenTage(ziel.id);
  var anzahl = anzahlInWoche(ziel.id, montag);
  var heuteGeschafft = !!tage[heute];

  var karte = document.createElement('div');
  karte.className = 'bz-karte';
  karte.style.setProperty('--farbe', person.farbe);

  var kopf = document.createElement('div');
  kopf.className = 'bz-kopf';
  var symbol = document.createElement('span');
  symbol.className = 'bz-symbol';
  symbol.textContent = ziel.symbol;
  var name = document.createElement('span');
  name.className = 'bz-titel';
  name.textContent = ziel.titel;
  kopf.appendChild(symbol);
  kopf.appendChild(name);
  karte.appendChild(kopf);

  karte.appendChild(tagesPunkte(ziel, montag, heute, null));
  karte.appendChild(stufenBalken(ziel, anzahl));

  var stand = document.createElement('div');
  stand.className = 'bz-stand';
  stand.textContent = standText(ziel, anzahl);
  karte.appendChild(stand);

  var knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.className = 'bz-heute' + (heuteGeschafft ? ' geschafft' : '');
  knopf.textContent = heuteGeschafft ? '✓ Heute geschafft' : '👆 Heute geschafft!';
  knopf.disabled = heuteGeschafft;
  knopf.setAttribute('aria-label', ziel.titel + (heuteGeschafft ? ': heute geschafft' : ': heute abhaken'));
  if (!heuteGeschafft) knopf.addEventListener('click', function () { belohnHakenSetzen(ziel, heute, knopf); });
  karte.appendChild(knopf);
  return karte;
}

// Sieben Tage Mo–So; mitKnopf: Funktion(tag, element) → Tage sind antippbar (Seite "Sterne")
function tagesPunkte(ziel, montag, heute, mitKnopf) {
  var tage = hakenTage(ziel.id);
  var reihe = document.createElement('div');
  reihe.className = 'bz-tage';
  wochenTage(montag).forEach(function (t, i) {
    var punkt = document.createElement(mitKnopf ? 'button' : 'span');
    if (mitKnopf) punkt.type = 'button';
    var an = !!tage[t];
    punkt.className = 'bz-tag' + (an ? ' an' : '') + (t === heute ? ' heute' : '') + (t > heute ? ' zukunft' : '');
    var stern = document.createElement('span');
    stern.className = 'bz-tag-stern';
    stern.textContent = an ? '⭐' : '';
    var kurz = document.createElement('span');
    kurz.className = 'bz-tag-name';
    kurz.textContent = BELOHN_TAGE[i];
    punkt.appendChild(stern);
    punkt.appendChild(kurz);
    punkt.title = BELOHN_TAGE[i] + ' ' + textZuTag(t).getDate() + '.' + (textZuTag(t).getMonth() + 1) + '.';
    if (mitKnopf) mitKnopf(t, punkt, an);
    reihe.appendChild(punkt);
  });
  return reihe;
}

// Balken mit Markierungen an den Stufen
function stufenBalken(ziel, anzahl) {
  var max = Math.max(zielMaxTage(ziel), 1);
  var balken = document.createElement('div');
  balken.className = 'bz-balken';
  var fuellung = document.createElement('span');
  fuellung.className = 'bz-fuellung';
  fuellung.style.width = Math.min(100, Math.round(anzahl / max * 100)) + '%';
  balken.appendChild(fuellung);
  zielStufen(ziel).forEach(function (s) {
    var marke = document.createElement('span');
    marke.className = 'bz-marke' + (anzahl >= s.anzahl ? ' erreicht' : '');
    marke.style.left = Math.min(100, s.anzahl / max * 100) + '%';
    marke.textContent = geldText(s.cent);
    balken.appendChild(marke);
  });
  return balken;
}

function standText(ziel, anzahl) {
  var naechste = naechsteStufe(ziel, anzahl);
  var cent = centFuer(ziel, anzahl);
  if (!naechste) return anzahl + '× geschafft – ' + geldText(cent) + '! 🎉';
  var fehlt = naechste.anzahl - anzahl;
  if (cent) return anzahl + '× · ' + geldText(cent) + ' sicher · noch ' + fehlt + '× bis ' + geldText(naechste.cent);
  return anzahl + ' von ' + naechste.anzahl + ' · noch ' + fehlt + '× bis ' + geldText(naechste.cent);
}

// =====================================================================
// Feier: Konfetti, Münze, Sparschwein
// =====================================================================

function zeigeBelohnungsFeier(ziel, anzahl, cent, hoeher) {
  var person = (typeof personen !== 'undefined' ? personen : []).filter(function (p) { return p.id === ziel.person; })[0];
  var feier = el('belohnung-feier');
  var konfetti = el('feier-konfetti');
  konfetti.innerHTML = '';
  var farben = ['#f2c14e', '#e76f51', '#2a9d8f', '#8ab17d', '#e9a0b8', '#6c9bd2', '#ffffff'];
  for (var i = 0; i < 70; i++) {
    var s = document.createElement('span');
    s.className = 'konfetti';
    s.style.left = Math.round(Math.random() * 100) + '%';
    s.style.background = farben[i % farben.length];
    s.style.animationDelay = (Math.random() * 0.8).toFixed(2) + 's';
    s.style.animationDuration = (2.2 + Math.random() * 1.8).toFixed(2) + 's';
    s.style.setProperty('--drehung', Math.round(Math.random() * 720 - 360) + 'deg');
    s.style.setProperty('--seite', Math.round(Math.random() * 160 - 80) + 'px');
    if (i % 3 === 0) s.style.borderRadius = '50%';
    konfetti.appendChild(s);
  }
  var voll = !naechsteStufe(ziel, anzahl);
  el('feier-titel').textContent = (voll ? 'Wahnsinn' : 'Super') + (person ? ', ' + person.name : '') + '!';
  el('feier-text').textContent = ziel.symbol + ' ' + anzahl + '× ' + ziel.titel + ' diese Woche' + (voll ? ' – alles geschafft!' : '');
  el('feier-muenze-wert').textContent = geldText(cent);
  el('feier-betrag').textContent = (hoeher ? 'Jetzt sogar ' : '') + geldText(cent) + ' fürs Sparschwein!';
  // Animation neu starten
  feier.hidden = false;
  feier.classList.remove('laeuft');
  void feier.offsetWidth;
  feier.classList.add('laeuft');
  clearTimeout(belohnFeierTimer);
  belohnFeierTimer = setTimeout(schliesseBelohnungsFeier, 7000);
}

function schliesseBelohnungsFeier() {
  clearTimeout(belohnFeierTimer);
  var feier = el('belohnung-feier');
  feier.hidden = true;
  feier.classList.remove('laeuft');
  el('feier-konfetti').innerHTML = '';
}

// =====================================================================
// Seite "Sterne": Sparschwein, Wochen, Verlauf, Auszahlen
// =====================================================================

function zeichneSterne() {
  var box = el('sterne-inhalt');
  if (!box) return;
  box.innerHTML = '';
  var heute = datumText(new Date());
  var montag = wocheMontag(new Date());
  var leute = (typeof personen !== 'undefined' ? personen : []).filter(function (p) {
    return zieleVon(p.id, false).length || guthaben(p.id) !== 0;
  }).sort(function (a, b) {
    if (a.rolle !== b.rolle) return a.rolle === 'kind' ? -1 : 1;
    return 0;
  });
  el('sterne-leer').hidden = leute.length > 0;
  el('sterne-woche').textContent = 'KW ' + kalenderwoche(montag) + ' · ' + montag.getDate() + '.' + (montag.getMonth() + 1) + '.–' +
    textZuTag(wochenTage(montag)[6]).getDate() + '.' + (textZuTag(wochenTage(montag)[6]).getMonth() + 1) + '.';

  leute.forEach(function (p) {
    var karte = document.createElement('section');
    karte.className = 'sterne-kind';
    karte.style.setProperty('--farbe', p.farbe);

    // Kopf: Avatar, Name, Sparschwein
    var kopf = document.createElement('div');
    kopf.className = 'sterne-kopf';
    var avatar = document.createElement('span');
    avatar.className = 'avatar avatar-plan';
    avatar.style.background = p.farbe;
    avatar.textContent = p.symbol;
    var name = document.createElement('div');
    name.className = 'sterne-name';
    name.textContent = p.name;
    var schwein = document.createElement('div');
    schwein.className = 'sparschwein';
    var betrag = guthaben(p.id);
    schwein.innerHTML = '<span class="sparschwein-bild" aria-hidden="true">🐷</span>';
    var wert = document.createElement('span');
    wert.className = 'sparschwein-wert';
    wert.textContent = geldText(betrag);
    schwein.appendChild(wert);
    kopf.appendChild(avatar);
    kopf.appendChild(name);
    kopf.appendChild(schwein);
    karte.appendChild(kopf);

    if (betrag > 0) {
      var auszahlen = document.createElement('button');
      auszahlen.type = 'button';
      auszahlen.className = 'knopf-zweit sterne-auszahlen';
      auszahlen.textContent = '💰 ' + geldText(betrag) + ' auszahlen';
      zweimalTippen(auszahlen, 'Wirklich ' + geldText(betrag) + ' auszahlen? Nochmal tippen', function () { auszahlung(p, betrag); });
      karte.appendChild(auszahlen);
    }

    // Ziele dieser Woche
    zieleVon(p.id, false).forEach(function (z) {
      var anzahl = anzahlInWoche(z.id, montag);
      var zeile = document.createElement('div');
      zeile.className = 'sterne-ziel' + (z.aktiv ? '' : ' pausiert');
      var zk = document.createElement('div');
      zk.className = 'sterne-ziel-kopf';
      var zt = document.createElement('span');
      zt.className = 'sterne-ziel-titel';
      zt.textContent = z.symbol + ' ' + z.titel + (z.aktiv ? '' : ' (pausiert)');
      var bearbeiten = document.createElement('button');
      bearbeiten.type = 'button';
      bearbeiten.className = 'knopf-leise';
      bearbeiten.textContent = 'Bearbeiten';
      bearbeiten.addEventListener('click', function () { oeffneBelohnZiel(z); });
      zk.appendChild(zt);
      zk.appendChild(bearbeiten);
      zeile.appendChild(zk);

      zeile.appendChild(tagesPunkte(z, montag, heute, z.aktiv ? function (tag, punkt, an) {
        if (tag > heute) { punkt.disabled = true; return; }
        if (an) {
          punkt.setAttribute('aria-label', 'Haken entfernen');
          zweimalTippen(punkt, null, function () { belohnHakenEntfernen(z, tag); });
        } else {
          punkt.setAttribute('aria-label', 'Abhaken');
          punkt.addEventListener('click', function () { belohnHakenSetzen(z, tag, punkt); });
        }
      } : null));
      zeile.appendChild(stufenBalken(z, anzahl));
      var stand = document.createElement('div');
      stand.className = 'bz-stand';
      stand.textContent = standText(z, anzahl);
      zeile.appendChild(stand);
      karte.appendChild(zeile);
    });

    // Verlauf: letzte Wochen und Auszahlungen
    var verlauf = verlaufZeilen(p.id);
    if (verlauf.length) {
      var vt = document.createElement('div');
      vt.className = 'plan-zeit';
      vt.textContent = 'Bisher';
      karte.appendChild(vt);
      var liste = document.createElement('ul');
      liste.className = 'sterne-verlauf';
      verlauf.slice(0, 8).forEach(function (v) {
        var li = document.createElement('li');
        li.className = v.art === 'auszahlung' ? 'verlauf-auszahlung' : '';
        var links = document.createElement('span');
        links.textContent = v.text;
        var rechts = document.createElement('span');
        rechts.className = 'verlauf-betrag';
        rechts.textContent = v.betrag;
        li.appendChild(links);
        li.appendChild(rechts);
        liste.appendChild(li);
      });
      karte.appendChild(liste);
    }
    box.appendChild(karte);
  });
}

function verlaufZeilen(personId) {
  var zeilen = [];
  var gesehen = {};
  belohnVerdient.forEach(function (v) {
    if (v.person !== personId) return;
    gesehen[v.ziel + '|' + v.woche] = true;
    zeilen.push({ zeit: v.woche + 'T23:59', art: 'woche', text: 'KW ' + kalenderwoche(textZuTag(v.woche)) + ' · ' + v.symbol + ' ' + v.titel + ' ' + v.anzahl + '×', betrag: v.cent ? '+' + geldText(v.cent) : '–' });
  });
  zieleVon(personId, false).forEach(function (z) {
    offeneVergangeneWochen(z).forEach(function (w) {
      if (gesehen[z.id + '|' + w.woche]) return;
      zeilen.push({ zeit: w.woche + 'T23:59', art: 'woche', text: 'KW ' + kalenderwoche(textZuTag(w.woche)) + ' · ' + z.symbol + ' ' + z.titel + ' ' + w.anzahl + '×', betrag: w.cent ? '+' + geldText(w.cent) : '–' });
    });
  });
  belohnAuszahlungen.forEach(function (a) {
    if (a.person !== personId) return;
    var d = new Date(a.erstellt_am);
    zeilen.push({ zeit: datumText(d) + 'T' + String(d.getHours()).padStart(2, '0'), art: 'auszahlung', text: d.getDate() + '.' + (d.getMonth() + 1) + '. · 💰 ausgezahlt', betrag: '−' + geldText(a.cent) });
  });
  return zeilen.sort(function (a, b) { return a.zeit < b.zeit ? 1 : -1; });
}

async function auszahlung(person, cent) {
  var geklappt = await speichere(function () {
    return db.from('belohnungs_auszahlungen').insert({ person: person.id, cent: cent });
  });
  if (!geklappt) { zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'sterne-hinweis'); return; }
  zeigeHinweis('💰 ' + geldText(cent) + ' für ' + person.name + ' ausgezahlt.', 'info', 'sterne-hinweis');
  ladeBelohnungen();
}

// =====================================================================
// Editor: Ziel anlegen / bearbeiten
// =====================================================================

function oeffneBelohnZiel(ziel) {
  belohnZielImEditor = ziel || null;
  var kinder = (typeof haushalt === 'function' ? haushalt() : []).filter(function (p) { return p.rolle === 'kind'; });
  belohnEditorStand = {
    person: ziel ? ziel.person : (kinder[0] ? kinder[0].id : null),
    symbol: ziel ? ziel.symbol : '📖',
    stufen: ziel ? zielStufen(ziel).map(function (s) { return { anzahl: s.anzahl, cent: s.cent }; })
                 : [{ anzahl: 5, cent: 50 }, { anzahl: 7, cent: 100 }],
    aktiv: ziel ? ziel.aktiv : true
  };
  el('bziel-ueberschrift').textContent = ziel ? 'Wochenziel bearbeiten' : 'Neues Wochenziel';
  el('bziel-titel').value = ziel ? ziel.titel : '';
  el('bziel-loeschen').hidden = !ziel;
  el('bziel-pausieren').hidden = !ziel;
  zeigeHinweis('', 'info', 'bziel-hinweis');
  zeichneBelohnEditor();
  el('bziel-editor').hidden = false;
}

function zeichneBelohnEditor() {
  var st = belohnEditorStand;
  el('bziel-vorschau').textContent = st.symbol;

  // Wer?
  var wer = el('bziel-wer');
  wer.innerHTML = '';
  var leute = (typeof haushalt === 'function' ? haushalt() : []).slice().sort(function (a, b) {
    if (a.rolle !== b.rolle) return a.rolle === 'kind' ? -1 : 1;
    return 0;
  });
  leute.forEach(function (p) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'chip wer-chip' + (st.person === p.id ? ' gewaehlt' : '');
    var a = document.createElement('span');
    a.className = 'avatar avatar-mini';
    a.style.background = p.farbe;
    a.textContent = p.symbol;
    k.appendChild(a);
    k.appendChild(document.createTextNode(p.name));
    k.addEventListener('click', function () { st.person = p.id; zeichneBelohnEditor(); });
    wer.appendChild(k);
  });

  // Bild
  var bilder = el('bziel-symbole');
  bilder.innerHTML = '';
  BELOHN_SYMBOLE.forEach(function (s) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'symbol-wahl' + (st.symbol === s ? ' gewaehlt' : '');
    k.textContent = s;
    k.addEventListener('click', function () { st.symbol = s; zeichneBelohnEditor(); });
    bilder.appendChild(k);
  });

  // Stufen
  var box = el('bziel-stufen');
  box.innerHTML = '';
  st.stufen.forEach(function (s, i) {
    var zeile = document.createElement('div');
    zeile.className = 'bziel-stufe';
    var ab = document.createElement('span');
    ab.textContent = 'ab';
    var anzahl = document.createElement('select');
    anzahl.setAttribute('aria-label', 'Wie oft pro Woche');
    for (var n = 1; n <= 7; n++) {
      var o = document.createElement('option');
      o.value = n; o.textContent = n + '×';
      if (n === s.anzahl) o.selected = true;
      anzahl.appendChild(o);
    }
    anzahl.addEventListener('change', function () { s.anzahl = parseInt(anzahl.value, 10); });
    var pfeil = document.createElement('span');
    pfeil.textContent = '→';
    var betrag = document.createElement('input');
    betrag.type = 'text';
    betrag.inputMode = 'decimal';
    betrag.className = 'bziel-betrag';
    betrag.setAttribute('aria-label', 'Betrag in Euro');
    betrag.value = (s.cent / 100).toFixed(2).replace('.', ',');
    betrag.addEventListener('input', function () { s.cent = euroZuCent(betrag.value); });
    var euro = document.createElement('span');
    euro.textContent = '€';
    var weg = document.createElement('button');
    weg.type = 'button';
    weg.className = 'knopf-leise';
    weg.textContent = '✕';
    weg.setAttribute('aria-label', 'Stufe entfernen');
    weg.hidden = st.stufen.length <= 1;
    weg.addEventListener('click', function () { st.stufen.splice(i, 1); zeichneBelohnEditor(); });
    [ab, anzahl, pfeil, betrag, euro, weg].forEach(function (x) { zeile.appendChild(x); });
    box.appendChild(zeile);
  });
  el('bziel-stufe-neu').hidden = st.stufen.length >= 3;
  el('bziel-pausieren').textContent = st.aktiv ? 'Pausieren' : 'Wieder aktivieren';
}

function euroZuCent(text) {
  var t = String(text).replace(/[€\s]/g, '').replace(',', '.');
  var wert = parseFloat(t);
  if (isNaN(wert) || wert < 0) return -1;
  return Math.round(wert * 100);
}

async function speichereBelohnZiel(ereignis) {
  if (ereignis) ereignis.preventDefault();
  var st = belohnEditorStand;
  var titel = el('bziel-titel').value.trim();
  if (!titel) { zeigeHinweis('Bitte eintragen, was geschafft werden soll – z. B. „Lesen“.', 'fehler', 'bziel-hinweis'); return; }
  if (!st.person) { zeigeHinweis('Bitte auswählen, für wen das Ziel ist.', 'fehler', 'bziel-hinweis'); return; }
  var stufen = st.stufen.slice().sort(function (a, b) { return a.anzahl - b.anzahl; });
  for (var i = 0; i < stufen.length; i++) {
    if (stufen[i].cent <= 0) { zeigeHinweis('Bitte bei jeder Stufe einen Betrag eintragen, z. B. 0,50.', 'fehler', 'bziel-hinweis'); return; }
    if (i > 0 && stufen[i].anzahl === stufen[i - 1].anzahl) { zeigeHinweis('Zwei Stufen haben dieselbe Anzahl.', 'fehler', 'bziel-hinweis'); return; }
    if (i > 0 && stufen[i].cent <= stufen[i - 1].cent) { zeigeHinweis('Höhere Stufen brauchen einen höheren Betrag.', 'fehler', 'bziel-hinweis'); return; }
  }
  var daten = { person: st.person, titel: titel.slice(0, 60), symbol: st.symbol, stufen: stufen, aktiv: st.aktiv };
  var ziel = belohnZielImEditor;
  // Wechselt das Ziel die Person, bleibt Verdientes beim bisherigen Kind
  if (ziel && ziel.person !== st.person) await festschreiben(true, ziel);
  var geklappt = await speichere(function () {
    return ziel ? db.from('belohnungs_ziele').update(daten).eq('id', ziel.id)
                : db.from('belohnungs_ziele').insert(daten);
  });
  if (!geklappt) { zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'bziel-hinweis'); return; }
  el('bziel-editor').hidden = true;
  ladeBelohnungen();
}

async function loescheBelohnZiel() {
  var ziel = belohnZielImEditor;
  if (!ziel) return;
  await festschreiben(true, ziel);        // Verdientes (auch diese Woche) bleibt im Sparschwein
  var geklappt = await speichere(function () { return db.from('belohnungs_ziele').delete().eq('id', ziel.id); });
  if (!geklappt) { zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'bziel-hinweis'); return; }
  el('bziel-editor').hidden = true;
  ladeBelohnungen();
}

function richteBelohnungenEin() {
  ladeBelohnungenAusSpeicher();
  el('sterne-ziel-neu').addEventListener('click', function () { oeffneBelohnZiel(null); });
  el('bziel-form').addEventListener('submit', speichereBelohnZiel);
  el('bziel-speichern').addEventListener('click', speichereBelohnZiel);
  el('bziel-zurueck').addEventListener('click', function () { el('bziel-editor').hidden = true; });
  el('bziel-stufe-neu').addEventListener('click', function () {
    var letzte = belohnEditorStand.stufen[belohnEditorStand.stufen.length - 1];
    belohnEditorStand.stufen.push({ anzahl: Math.min(7, (letzte ? letzte.anzahl : 0) + 1), cent: (letzte ? letzte.cent : 0) + 50 });
    zeichneBelohnEditor();
  });
  el('bziel-pausieren').addEventListener('click', function () {
    belohnEditorStand.aktiv = !belohnEditorStand.aktiv;
    zeichneBelohnEditor();
  });
  zweimalTippen(el('bziel-loeschen'), 'Wirklich löschen? Nochmal tippen', loescheBelohnZiel);
  el('belohnung-feier').addEventListener('click', schliesseBelohnungsFeier);
}
