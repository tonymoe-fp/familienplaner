// Familienplaner – Lieblingsgerichte mit Zutaten und "Zutaten einkaufen"
// Benutzt Helfer aus app.js (el, db, speichere, zeigeHinweis, einkaufListe, ladeEinkauf),
// essen.js (gerichte, essensplan, familientage, datumText, tagPlus, ladeEssen, editorAktivitaet)

var gerichtImEditor = null;      // bearbeitetes Gericht oder { neu: true, name }
var gerichtZutaten = [];         // Zutaten im Editor
var zutatenAuswahl = [];         // Abhakliste: { name, gerichte: [..], gewaehlt, schonDa }

function gerichtNachName(name) {
  var klein = name.toLowerCase();
  return gerichte.filter(function (g) { return g.name.toLowerCase() === klein; })[0] || null;
}

// =====================================================================
// Übersicht "Gerichte & Zutaten"
// =====================================================================

function oeffneGerichteVerwaltung() {
  el('gerichte-verwaltung').hidden = false;      // erst sichtbar machen, dann zeichnen
  zeichneGerichteVerwaltung();
}

function schliesseGerichteVerwaltung() {
  el('gerichte-verwaltung').hidden = true;
}

function zeichneGerichteVerwaltung() {
  var liste = el('gerichte-verwaltung-liste');
  if (!liste || el('gerichte-verwaltung').hidden) return;
  liste.innerHTML = '';
  if (gerichte.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'Noch keine Lieblingsgerichte.';
    liste.appendChild(leer);
  }
  gerichte.forEach(function (g) {
    var zeile = document.createElement('li');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'routine-zeile';
    var name = document.createElement('span');
    name.className = 'routine-text';
    name.textContent = g.name;
    var info = document.createElement('span');
    var anzahl = (g.zutaten || []).length;
    info.className = 'person-info' + (anzahl ? '' : ' hinweis-fehlt');
    info.textContent = anzahl ? anzahl + (anzahl === 1 ? ' Zutat' : ' Zutaten') : 'keine Zutaten';
    knopf.appendChild(name);
    knopf.appendChild(info);
    knopf.addEventListener('click', function () { oeffneGericht(g); });
    zeile.appendChild(knopf);
    liste.appendChild(zeile);
  });
}

// =====================================================================
// Ein Gericht bearbeiten: Name + Zutaten
// =====================================================================

function oeffneGericht(gericht) {
  gerichtImEditor = gericht;
  gerichtZutaten = (gericht.zutaten || []).slice();
  el('gericht-titel').textContent = gericht.neu ? 'Neues Gericht' : 'Gericht bearbeiten';
  el('gericht-name').value = gericht.name || '';
  el('gericht-loeschen').hidden = !!gericht.neu;
  el('zutat-eingabe').value = '';
  zeigeHinweis('', 'info', 'gericht-hinweis');
  zeichneGerichtZutaten();
  el('gericht-editor').hidden = false;
}

function schliesseGericht() {
  gerichtImEditor = null;
  el('gericht-editor').hidden = true;
  el('zutat-eingabe').blur();
  if (!el('essen-editor').hidden) zeichneGerichte();
}

function zeichneGerichtZutaten() {
  var box = el('gericht-zutaten');
  box.innerHTML = '';
  if (gerichtZutaten.length === 0) {
    var leer = document.createElement('p');
    leer.className = 'einstellung-info';
    leer.textContent = 'Noch keine Zutaten. Nur das eintragen, was ihr meist nachkaufen müsst – Salz & Co. könnt ihr weglassen.';
    box.appendChild(leer);
  }
  gerichtZutaten.forEach(function (z, i) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip chip-zutat';
    chip.textContent = z + '  ✕';
    chip.setAttribute('aria-label', z + ' entfernen');
    chip.addEventListener('click', function () {
      gerichtZutaten.splice(i, 1);
      zeichneGerichtZutaten();
    });
    box.appendChild(chip);
  });
}

function zutatHinzufuegen(ereignis) {
  ereignis.preventDefault();
  if (!el('essen-editor').hidden) editorAktivitaet();
  // Mehrere auf einmal möglich: "Nudeln, Hackfleisch, Tomaten"
  el('zutat-eingabe').value.split(',').forEach(function (teil) {
    var z = teil.trim();
    if (!z) return;
    var schonDa = gerichtZutaten.some(function (x) { return x.toLowerCase() === z.toLowerCase(); });
    if (!schonDa) gerichtZutaten.push(z);
  });
  el('zutat-eingabe').value = '';
  zeichneGerichtZutaten();
}

async function gerichtSpeichern() {
  var name = el('gericht-name').value.trim();
  if (!name) { zeigeHinweis('Bitte einen Namen eintragen', 'info', 'gericht-hinweis'); return; }
  // Noch nicht übernommene Eingabe im Zutaten-Feld mitnehmen
  if (el('zutat-eingabe').value.trim()) zutatHinzufuegen({ preventDefault: function () {} });

  var g = gerichtImEditor;
  var andereMitName = gerichte.some(function (x) { return x.name.toLowerCase() === name.toLowerCase() && x.id !== g.id; });
  if (andereMitName) { zeigeHinweis('Ein Gericht mit diesem Namen gibt es schon', 'info', 'gericht-hinweis'); return; }

  var daten = { name: name, zutaten: gerichtZutaten };
  zeigeHinweis('Speichere …', 'info', 'gericht-hinweis');
  var geklappt = await speichere(function () {
    return g.neu ? db.from('gerichte').insert(daten) : db.from('gerichte').update(daten).eq('id', g.id);
  });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'gericht-hinweis');
    return;
  }
  schliesseGericht();
  await ladeEssen();
  if (!el('zutaten-einkauf').hidden) zeichneZutatenEinkauf();
}

async function gerichtLoeschen() {
  var g = gerichtImEditor;
  if (!g || g.neu) return;
  var geklappt = await speichere(function () { return db.from('gerichte').delete().eq('id', g.id); });
  if (!geklappt) {
    zeigeHinweis('Nicht gelöscht – keine Internetverbindung?', 'fehler', 'gericht-hinweis');
    return;
  }
  schliesseGericht();
  ladeEssen();
}

// =====================================================================
// Zutaten einkaufen: Abhakliste aus allen geplanten Gerichten ab heute
// =====================================================================

function oeffneZutatenEinkauf() {
  zeichneZutatenEinkauf();
  el('zutaten-einkauf').hidden = false;
}

function schliesseZutatenEinkauf() {
  el('zutaten-einkauf').hidden = true;
}

function zeichneZutatenEinkauf() {
  var heute = datumText(tagPlus(0));
  var bis = datumText(tagPlus(PLAN_TAGE - 1));
  var geplant = essensplan.filter(function (e) { return e.datum >= heute && e.datum <= bis; });

  var offen = einkaufListe.filter(function (e) { return !e.erledigt; })
    .map(function (e) { return e.text.toLowerCase(); });

  var sammlung = {};
  var ohneZutaten = [];
  geplant.forEach(function (e) {
    var g = gerichtNachName(e.gericht);
    if (!g || !(g.zutaten || []).length) {
      if (ohneZutaten.indexOf(e.gericht) === -1) ohneZutaten.push(e.gericht);
      return;
    }
    g.zutaten.forEach(function (z) {
      var schluessel = z.toLowerCase();
      if (!sammlung[schluessel]) sammlung[schluessel] = { name: z, gerichte: [] };
      if (sammlung[schluessel].gerichte.indexOf(g.name) === -1) sammlung[schluessel].gerichte.push(g.name);
    });
  });

  // Auswahl übernehmen, wenn das Fenster schon offen war (abgewählte bleiben abgewählt)
  var vorher = {};
  zutatenAuswahl.forEach(function (z) { vorher[z.name.toLowerCase()] = z.gewaehlt; });
  zutatenAuswahl = Object.keys(sammlung).sort().map(function (k) {
    var schonDa = offen.indexOf(k) !== -1;
    return {
      name: sammlung[k].name,
      gerichte: sammlung[k].gerichte,
      schonDa: schonDa,
      gewaehlt: !schonDa && (k in vorher ? vorher[k] : true)
    };
  });

  var liste = el('zutaten-liste');
  liste.innerHTML = '';
  if (geplant.length === 0) {
    var leer = document.createElement('li');
    leer.className = 'leer';
    leer.textContent = 'Für die nächsten 14 Tage ist noch nichts geplant.';
    liste.appendChild(leer);
  }
  zutatenAuswahl.forEach(function (z) {
    var zeile = document.createElement('li');
    var knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'zutat-zeile' + (z.gewaehlt ? ' gewaehlt' : '') + (z.schonDa ? ' schon-da' : '');
    knopf.disabled = z.schonDa;
    var kasten = document.createElement('span');
    kasten.className = 'zutat-kasten';
    kasten.textContent = z.gewaehlt ? '✓' : '';
    var name = document.createElement('span');
    name.className = 'zutat-name';
    name.textContent = z.name;
    var fuer = document.createElement('span');
    fuer.className = 'person-info';
    fuer.textContent = z.schonDa ? 'steht schon auf der Liste' : z.gerichte.join(', ');
    knopf.appendChild(kasten);
    knopf.appendChild(name);
    knopf.appendChild(fuer);
    knopf.addEventListener('click', function () {
      z.gewaehlt = !z.gewaehlt;
      zeichneZutatenAuswahlStand();
      knopf.classList.toggle('gewaehlt', z.gewaehlt);
      kasten.textContent = z.gewaehlt ? '✓' : '';
    });
    zeile.appendChild(knopf);
    liste.appendChild(zeile);
  });

  // Gerichte ohne Zutaten: direkt nachtragen
  var ohne = el('zutaten-ohne');
  ohne.innerHTML = '';
  el('zutaten-ohne-bereich').hidden = ohneZutaten.length === 0;
  ohneZutaten.forEach(function (name) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip chip-bearbeiten';
    chip.textContent = '✎  ' + name;
    chip.addEventListener('click', function () {
      oeffneGericht(gerichtNachName(name) || { neu: true, name: name, zutaten: [] });
    });
    ohne.appendChild(chip);
  });

  zeichneZutatenAuswahlStand();
}

function zeichneZutatenAuswahlStand() {
  var anzahl = zutatenAuswahl.filter(function (z) { return z.gewaehlt; }).length;
  var knopf = el('zutaten-uebernehmen');
  knopf.textContent = anzahl
    ? anzahl + (anzahl === 1 ? ' Zutat' : ' Zutaten') + ' auf die Einkaufsliste'
    : 'Nichts ausgewählt';
  knopf.disabled = anzahl === 0;
}

async function zutatenUebernehmen() {
  var neu = zutatenAuswahl.filter(function (z) { return z.gewaehlt; })
    .map(function (z) { return { text: z.name }; });
  if (neu.length === 0) return;

  zeigeHinweis('Speichere …', 'info', 'zutaten-hinweis');
  var geklappt = await speichere(function () { return db.from('einkauf').insert(neu); });
  if (!geklappt) {
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'zutaten-hinweis');
    return;
  }
  zutatenAuswahl = [];
  schliesseZutatenEinkauf();
  zeigeHinweis(neu.length + (neu.length === 1 ? ' Zutat' : ' Zutaten') + ' auf die Einkaufsliste gesetzt', 'info', 'essen-karten-hinweis');
  ladeEinkauf();
}

function richteZutatenEin() {
  el('gerichte-oeffnen').addEventListener('click', oeffneGerichteVerwaltung);
  el('gerichte-verwaltung-schliessen').addEventListener('click', schliesseGerichteVerwaltung);
  el('gericht-neu').addEventListener('click', function () { oeffneGericht({ neu: true, name: '', zutaten: [] }); });
  el('gericht-speichern').addEventListener('click', gerichtSpeichern);
  el('gericht-zurueck').addEventListener('click', schliesseGericht);
  el('gericht-loeschen').addEventListener('click', gerichtLoeschen);
  el('zutat-form').addEventListener('submit', zutatHinzufuegen);
  el('zutaten-oeffnen').addEventListener('click', oeffneZutatenEinkauf);
  el('zutaten-schliessen').addEventListener('click', schliesseZutatenEinkauf);
  el('zutaten-uebernehmen').addEventListener('click', zutatenUebernehmen);
  ['gerichte-verwaltung', 'gericht-editor', 'zutaten-einkauf'].forEach(function (id) {
    el(id).addEventListener('click', function (ereignis) {
      if (ereignis.target !== el(id)) return;
      if (id === 'gericht-editor') schliesseGericht();
      else if (id === 'gerichte-verwaltung') schliesseGerichteVerwaltung();
      else schliesseZutatenEinkauf();
    });
  });
}
