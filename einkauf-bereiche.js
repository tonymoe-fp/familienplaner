// Familienplaner – Einkaufsliste nach Bereichen (Ladenroute)
// Jeder Eintrag bekommt automatisch einen Bereich (Obst & Gemüse, Kühlregal …).
// Korrekturen merkt sich die App pro Artikel (Tabelle einkauf_bereiche) für alle Geräte.
// Die Reihenfolge der Bereiche lässt sich an den eigenen Laden anpassen (Tabelle meta).
// Benutzt Helfer aus app.js (el, db, speichere, mitZeitlimit, zeigeHinweis, einkaufListe, zeichneEinkauf)

// Reihenfolge = typischer Weg durch einen deutschen Supermarkt
// Wörter: ganze Wörter oder Wortanfänge/-enden ("Vollkornbrot" endet auf "brot")
var BEREICHE = [
  { id: 'obst', name: 'Obst & Gemüse', symbol: '🥕', woerter: ['obst', 'gemüse', 'apfel', 'äpfel', 'birne', 'banane', 'orange', 'mandarine', 'clementine', 'zitrone', 'limette', 'traube', 'beere', 'kiwi', 'mango', 'ananas', 'melone', 'pfirsich', 'nektarine', 'pflaume', 'kirsche', 'tomate', 'gurke', 'paprika', 'salat', 'karotte', 'möhre', 'zwiebel', 'knoblauch', 'kartoffel', 'zucchini', 'aubergine', 'brokkoli', 'blumenkohl', 'kohl', 'kohlrabi', 'spinat', 'lauch', 'porree', 'sellerie', 'pilz', 'pilze', 'champignon', 'avocado', 'ingwer', 'kräuter', 'petersilie', 'basilikum', 'schnittlauch', 'dill', 'radieschen', 'rucola', 'kürbis', 'spargel', 'fenchel', 'rote bete', 'süßkartoffel', 'frühlingszwiebel'] },
  { id: 'brot', name: 'Brot & Backwaren', symbol: '🥖', woerter: ['brot', 'brötchen', 'semmel', 'toast', 'baguette', 'brezel', 'breze', 'croissant', 'kuchen', 'laugen', 'wraps', 'tortilla', 'fladenbrot', 'zopf', 'stollen'] },
  { id: 'kuehl', name: 'Milch, Käse & Kühlregal', symbol: '🧀', woerter: ['milch', 'butter', 'käse', 'quark', 'joghurt', 'jogurt', 'sahne', 'schmand', 'creme fraiche', 'crème fraîche', 'frischkäse', 'mozzarella', 'parmesan', 'feta', 'gouda', 'ei', 'eier', 'margarine', 'pudding', 'skyr', 'kefir', 'buttermilch', 'frischhefe', 'tofu', 'hummus', 'gnocchi', 'blätterteig', 'pizzateig', 'schmelzkäse', 'kräuterbutter', 'nudelsalat', 'kartoffelsalat', 'hafermilch', 'sojamilch'] },
  { id: 'fleisch', name: 'Fleisch, Wurst & Fisch', symbol: '🥩', woerter: ['fleisch', 'hack', 'hackfleisch', 'hähnchen', 'huhn', 'hühnchen', 'pute', 'schnitzel', 'wurst', 'würstchen', 'salami', 'schinken', 'speck', 'aufschnitt', 'lachs', 'fisch', 'garnelen', 'wiener', 'filet', 'steak', 'rind', 'schwein', 'lamm', 'frikadelle', 'bulette', 'gulasch', 'leberwurst', 'mortadella'] },
  { id: 'vorrat', name: 'Vorrat & Konserven', symbol: '🍝', woerter: ['nudeln', 'nudel', 'spaghetti', 'pasta', 'penne', 'fusilli', 'lasagne', 'reis', 'milchreis', 'mehl', 'zucker', 'salz', 'pfeffer', 'öl', 'olivenöl', 'rapsöl', 'essig', 'gewürz', 'brühe', 'konserve', 'dose', 'tomatenmark', 'passata', 'tomaten passiert', 'soße', 'sauce', 'ketchup', 'senf', 'mayo', 'mayonnaise', 'linsen', 'bohnen', 'kichererbsen', 'mais', 'thunfisch', 'backpulver', 'vanillezucker', 'trockenhefe', 'couscous', 'bulgur', 'semmelbrösel', 'paniermehl', 'oliven', 'gewürzgurken', 'zimt', 'paprikapulver', 'puderzucker', 'stärke', 'speisestärke', 'kokosmilch', 'sojasoße', 'pesto', 'sonnenblumenöl', 'brühwürfel', 'haferdrink'] },
  { id: 'fruehstueck', name: 'Frühstück & Süßes', symbol: '🍯', woerter: ['müsli', 'cornflakes', 'haferflocken', 'marmelade', 'konfitüre', 'honig', 'nutella', 'nuss-nougat-creme', 'kaffee', 'tee', 'kakao', 'schokolade', 'schoki', 'keks', 'kekse', 'gummibärchen', 'chips', 'süßigkeiten', 'bonbon', 'bonbons', 'riegel', 'cracker', 'salzstangen', 'popcorn', 'nüsse', 'rosinen', 'zwieback', 'erdnussbutter', 'waffeln', 'lebkuchen', 'plätzchen', 'schokocreme', 'nusscreme', 'zwiebäcke'] },
  { id: 'tk', name: 'Tiefkühl', symbol: '❄️', woerter: ['tiefkühl', 'tk', 'pizza', 'pommes', 'fischstäbchen', 'eis', 'eiscreme', 'erbsen', 'rahmspinat', 'kroketten', 'gemüsepfanne', 'tiefkühlbeeren'] },
  { id: 'getraenke', name: 'Getränke', symbol: '🧃', woerter: ['wasser', 'sprudel', 'saft', 'schorle', 'limo', 'limonade', 'cola', 'bier', 'wein', 'sekt', 'sirup', 'eistee', 'mate', 'kinderpunsch', 'glühwein'] },
  { id: 'drogerie', name: 'Drogerie & Haushalt', symbol: '🧴', woerter: ['zahnpasta', 'zahncreme', 'zahnbürste', 'shampoo', 'duschgel', 'seife', 'creme', 'deo', 'klopapier', 'toilettenpapier', 'küchenrolle', 'taschentücher', 'spülmittel', 'waschmittel', 'weichspüler', 'spülmaschinentabs', 'tabs', 'müllbeutel', 'mülltüten', 'schwamm', 'putzmittel', 'reiniger', 'alufolie', 'frischhaltefolie', 'backpapier', 'gefrierbeutel', 'batterien', 'pflaster', 'sonnencreme', 'tampons', 'binden', 'rasierer', 'wattepads', 'wattestäbchen', 'glühbirne', 'kerzen', 'kerze', 'servietten', 'haargummis', 'handseife', 'zahnseide'] },
  { id: 'baby', name: 'Baby & Kind', symbol: '🧸', woerter: ['windel', 'windeln', 'feuchttücher', 'gläschen', 'babybrei', 'brei', 'pre-milch', 'folgemilch', 'schnuller', 'baby', 'quetschie', 'quetschies', 'kinderzahnpasta', 'wundschutzcreme'] },
  { id: 'sonstiges', name: 'Sonstiges', symbol: '📦', woerter: [] }
];

var bereichGelernt = {};          // "milch" -> "kuehl" (von euch korrigiert)
var bereichReihenfolge = null;    // ['obst', 'brot', …] – eigene Ladenroute, sonst Standard
var einkaufSortieren = false;     // Modus "Sortieren": Antippen ändert den Bereich statt abzuhaken
var bereichEintrag = null;        // Eintrag im Fenster "Bereich wählen"

function bereichNachId(id) {
  for (var i = 0; i < BEREICHE.length; i++) if (BEREICHE[i].id === id) return BEREICHE[i];
  return BEREICHE[BEREICHE.length - 1];
}

function bereicheGeordnet() {
  var ids = (bereichReihenfolge || []).filter(function (id) {
    return BEREICHE.some(function (b) { return b.id === id; });
  });
  BEREICHE.forEach(function (b) { if (ids.indexOf(b.id) === -1) ids.push(b.id); });   // neue Bereiche hinten anhängen
  return ids.map(bereichNachId);
}

function artikelSchluessel(text) {
  return text.trim().toLowerCase();
}

// Für gemerkte Zuordnungen: Mengen, Einheiten und Klammern weg
// ("2x Hafermilch (1,5 l)" -> "hafermilch", "Kasten Wasser" -> "wasser")
var EINHEITEN = '%|x|×|g|gr|kg|mg|ml|cl|l|ltr|liter|st|stk|stck|stück|pck|pkg|pack|packung|packungen|packerl|' +
                'fl|flasche|flaschen|dose|dosen|glas|gläser|becher|beutel|bund|netz|netze|tüte|tüten|' +
                'kasten|kästen|kiste|kisten|rolle|rollen|tafel|tafeln|schale|schalen|tube|tuben|portion|portionen';
var MENGE_RE = new RegExp('(^|\\s)\\d+(?:[.,/]\\d+)?\\s*(?:(?:' + EINHEITEN + ')(?=\\s|$|\\.))?\\.?', 'g');
var VORNE_RE = new RegExp('^(?:(?:' + EINHEITEN + ')\\.?\\s+)+');

function ohneMengen(text) {
  var t = artikelSchluessel(text).replace(/\([^)]*\)/g, ' ');
  t = t.replace(/(\d)\s*[x×](?=\s|$)/g, '$1');          // "2x", "2 x"
  t = t.replace(/(^|\s)[x×]\s*(?=\d)/g, ' ');            // "x2"
  t = t.replace(MENGE_RE, ' ').replace(/(^|\s)[^a-zäöüß0-9\s]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  var ohneVorne = t.replace(VORNE_RE, '');              // "Kasten Wasser" -> "wasser"
  if (ohneVorne) t = ohneVorne;
  t = t.replace(/^(?:à|a|je|ca\.?)\s+/, '').trim();
  return t || artikelSchluessel(text);
}

// Grober Wortstamm für Mehrzahl und Beugung: "tomaten"/"tomate" -> "tomat"
function wortStamm(text) {
  return ohneMengen(text).split(' ').map(function (w) {
    // zweimal kürzen, damit "kekse" und "keks" gleich enden
    for (var runde = 0; runde < 2; runde++) w = ohneEndung(w);
    return w;
  }).join(' ');
}

function ohneEndung(w) {
  var endungen = ['ern', 'en', 'er', 'e', 'n', 's'];
  for (var i = 0; i < endungen.length; i++) {
    var e = endungen[i];
    if (w.length - e.length >= 3 && w.slice(-e.length) === e) return w.slice(0, -e.length);
  }
  return w;
}

// gemerkte Zuordnungen: genau (ohne Mengen) und nach Wortstamm
var bereichGelerntStamm = {};
function baueGelernteIndizes(roh) {
  var genau = {}, stamm = {};
  Object.keys(roh).forEach(function (k) {
    genau[ohneMengen(k)] = roh[k];
    stamm[wortStamm(k)] = roh[k];
  });
  bereichGelernt = roh;
  bereichGelerntGenau = genau;
  bereichGelerntStamm = stamm;
}
var bereichGelerntGenau = {};

// Bereich nach Regeln: erst ganze Wörter, dann Wortenden (Hauptwort bei zusammengesetzten
// Wörtern: "Vollkornbrot"), dann Wortanfänge ("Bananen")
function bereichNachRegel(text) {
  var t = artikelSchluessel(text);
  var woerter = t.replace(/[^a-zäöüß\- ]/g, ' ').split(/[\s\-]+/).filter(Boolean);
  var i, j, b;
  // 0. mehrteilige Begriffe ("rote bete", "nuss-nougat-creme")
  for (i = 0; i < BEREICHE.length; i++) {
    b = BEREICHE[i];
    for (j = 0; j < b.woerter.length; j++) if (/[ \-]/.test(b.woerter[j]) && t.indexOf(b.woerter[j]) !== -1) return b.id;
  }
  // Mehrzahl und Beugung: "Tomaten", "Himbeeren", "Eiern"
  var ENDUNGEN = ['', 'n', 'en', 's', 'e', 'er', 'ern'];
  function endetAuf(w, kw) {
    for (var e = 0; e < ENDUNGEN.length; e++) {
      var lang = kw.length + ENDUNGEN[e].length;
      if (w.length >= lang && w.slice(w.length - lang) === kw + ENDUNGEN[e]) return w.length > lang ? 'teil' : 'ganz';
    }
    return '';
  }
  var pruefungen = [
    function (w, kw) { return w === kw || (kw.length >= 3 && endetAuf(w, kw) === 'ganz'); },
    function (w, kw) { return kw.length >= 4 && endetAuf(w, kw) === 'teil'; },
    function (w, kw) { return kw.length >= 4 && w.indexOf(kw) === 0; }
  ];
  for (var p = 0; p < pruefungen.length; p++) {
    for (var w = woerter.length - 1; w >= 0; w--) {          // hintere Wörter zuerst ("2 Liter Milch")
      for (i = 0; i < BEREICHE.length; i++) {
        b = BEREICHE[i];
        for (j = 0; j < b.woerter.length; j++) {
          if (pruefungen[p](woerter[w], b.woerter[j])) return b.id;
        }
      }
    }
  }
  return 'sonstiges';
}

function bereichFuer(text) {
  return bereichGelernt[artikelSchluessel(text)] || bereichGelerntGenau[ohneMengen(text)] ||
         bereichGelerntStamm[wortStamm(text)] || bereichNachRegel(text);
}

// Offene Einträge in Ladenreihenfolge: [{ bereich, eintraege: [...] }]
function einkaufNachBereichen(eintraege) {
  var gruppen = {};
  eintraege.forEach(function (e) {
    var id = bereichFuer(e.text);
    (gruppen[id] = gruppen[id] || []).push(e);
  });
  return bereicheGeordnet().filter(function (b) { return gruppen[b.id]; }).map(function (b) {
    return { bereich: b, eintraege: gruppen[b.id] };
  });
}

function einkaufSortiert(eintraege) {
  var liste = [];
  einkaufNachBereichen(eintraege).forEach(function (g) { liste = liste.concat(g.eintraege); });
  return liste;
}

// =====================================================================
// Laden und speichern
// =====================================================================

function ladeBereicheAusSpeicher() {
  try {
    var g = JSON.parse(localStorage.getItem('einkauf-bereiche-cache') || 'null');
    if (g) { baueGelernteIndizes(g.gelernt || {}); bereichReihenfolge = g.reihenfolge || null; }
  } catch (_) { /* egal */ }
}

async function ladeBereiche() {
  try {
    var r = await mitZeitlimit(Promise.all([
      db.from('einkauf_bereiche').select('*'),
      db.from('meta').select('wert').eq('schluessel', 'einkauf_reihenfolge')
    ]));
    if (r[0].error) throw r[0].error;
    if (r[1].error) throw r[1].error;
    var gelernt = {};
    r[0].data.forEach(function (z) { gelernt[z.schluessel] = z.bereich; });
    baueGelernteIndizes(gelernt);
    bereichReihenfolge = r[1].data.length ? r[1].data[0].wert.split(',') : null;
    try {
      localStorage.setItem('einkauf-bereiche-cache', JSON.stringify({ gelernt: bereichGelernt, reihenfolge: bereichReihenfolge }));
    } catch (_) { /* egal */ }
  } catch (fehler) {
    console.log('Fehler beim Laden der Einkaufsbereiche:', fehler);
  }
  zeichneEinkauf();
}

async function bereichSetzen(eintrag, id) {
  // gemerkt wird der Artikel ohne Mengen; ältere Schreibweisen desselben Artikels werden ersetzt
  var schluessel = ohneMengen(eintrag.text).slice(0, 100);
  var stamm = wortStamm(schluessel);
  var vorher = Object.assign({}, bereichGelernt);
  var alte = Object.keys(bereichGelernt).filter(function (k) { return k !== schluessel && wortStamm(k) === stamm; });
  var neu = Object.assign({}, bereichGelernt);
  alte.forEach(function (k) { delete neu[k]; });
  neu[schluessel] = id;
  baueGelernteIndizes(neu);
  zeichneEinkauf();
  var geklappt = await speichere(function () {
    return db.from('einkauf_bereiche').upsert({ schluessel: schluessel, bereich: id }, { onConflict: 'schluessel' });
  });
  if (geklappt && alte.length) {
    await speichere(function () { return db.from('einkauf_bereiche').delete().in('schluessel', alte); });
  }
  if (!geklappt) {
    baueGelernteIndizes(vorher);
    zeichneEinkauf();
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'einkauf-hinweis');
  }
}

// Verschiebt einen Bereich am nächsten SICHTBAREN Bereich vorbei (leere Bereiche sind ausgeblendet)
async function bereichVerschieben(id, richtung) {
  var ids = bereicheGeordnet().map(function (b) { return b.id; });
  var sichtbar = einkaufNachBereichen(einkaufListe.filter(function (e) { return !e.erledigt; }))
    .map(function (g) { return g.bereich.id; });
  var nachbar = sichtbar[sichtbar.indexOf(id) + richtung];
  if (!nachbar) return;
  ids.splice(ids.indexOf(id), 1);
  var ziel = ids.indexOf(nachbar);
  ids.splice(richtung < 0 ? ziel : ziel + 1, 0, id);
  var vorher = bereichReihenfolge;
  bereichReihenfolge = ids;
  zeichneEinkauf();
  var geklappt = await speichere(function () {
    return db.from('meta').upsert({ schluessel: 'einkauf_reihenfolge', wert: ids.join(',') }, { onConflict: 'schluessel' });
  });
  if (!geklappt) {
    bereichReihenfolge = vorher;
    zeichneEinkauf();
    zeigeHinweis('Nicht gespeichert – keine Internetverbindung?', 'fehler', 'einkauf-hinweis');
  }
}

// =====================================================================
// Anzeige
// =====================================================================

// Kopfzeile eines Bereichs (im Sortieren-Modus mit Pfeilen für die Ladenroute)
function bereichKopf(bereich, anzahl, ersterBereich, letzterBereich) {
  var kopf = document.createElement('li');
  kopf.className = 'bereich-kopf';
  var titel = document.createElement('span');
  titel.className = 'bereich-titel';
  titel.textContent = bereich.symbol + ' ' + bereich.name;
  kopf.appendChild(titel);
  if (einkaufSortieren) {
    var pfeile = document.createElement('span');
    pfeile.className = 'bereich-pfeile';
    [[-1, '↑', 'Früher im Laden'], [1, '↓', 'Später im Laden']].forEach(function (p) {
      var k = document.createElement('button');
      k.type = 'button';
      k.className = 'knopf-rund knopf-rund-klein';
      k.textContent = p[1];
      k.setAttribute('aria-label', bereich.name + ': ' + p[2]);
      k.disabled = (p[0] < 0 && ersterBereich) || (p[0] > 0 && letzterBereich);
      k.addEventListener('click', function () { bereichVerschieben(bereich.id, p[0]); });
      pfeile.appendChild(k);
    });
    kopf.appendChild(pfeile);
  } else {
    var zahl = document.createElement('span');
    zahl.className = 'bereich-zahl';
    zahl.textContent = anzahl;
    kopf.appendChild(zahl);
  }
  return kopf;
}

function sortierenUmschalten() {
  einkaufSortieren = !einkaufSortieren;
  el('einkauf-sortieren').textContent = einkaufSortieren ? 'Fertig' : 'Sortieren';
  el('einkauf-sortieren').classList.toggle('aktiv', einkaufSortieren);
  zeigeHinweis(einkaufSortieren ? 'Eintrag antippen, um seinen Bereich zu ändern. Mit ↑ ↓ ordnet ihr die Bereiche wie in eurem Laden.' : '', 'info', 'einkauf-hinweis');
  zeichneEinkauf();
}

// Fenster: Bereich für einen Eintrag wählen
function oeffneBereichWahl(eintrag) {
  bereichEintrag = eintrag;
  el('bereich-wahl-titel').textContent = '„' + eintrag.text + '“';
  var box = el('bereich-wahl-liste');
  box.innerHTML = '';
  var aktuell = bereichFuer(eintrag.text);
  bereicheGeordnet().forEach(function (b) {
    var k = document.createElement('button');
    k.type = 'button';
    k.className = 'chip' + (b.id === aktuell ? ' gewaehlt' : '');
    k.textContent = b.symbol + ' ' + b.name;
    k.addEventListener('click', function () {
      el('bereich-wahl').hidden = true;
      bereichSetzen(bereichEintrag, b.id);
    });
    box.appendChild(k);
  });
  el('bereich-wahl').hidden = false;
}

function richteBereicheEin() {
  ladeBereicheAusSpeicher();
  el('einkauf-sortieren').addEventListener('click', sortierenUmschalten);
  el('bereich-wahl-schliessen').addEventListener('click', function () { el('bereich-wahl').hidden = true; });
}
