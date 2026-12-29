// Familienplaner – Gerichte im Essensplan per Ziehen verschieben
// iPad/iPhone: Gericht kurz gedrückt halten, dann ziehen. Mac: mit der Maus ziehen.
// Auf freien Platz → verschieben, auf belegten Platz → tauschen.
// Kurzes Antippen öffnet weiter den Editor, normales Wischen scrollt weiter.
// Benutzt aus essen.js: essensplan, planEintrag, ladeEssen, zeichneEssen; aus app.js: db, speichere, zeigeHinweis

var ZIEHEN_HALTEN_MS = 350;      // so lange gedrückt halten (Finger), bevor das Gericht "abhebt"
var ZIEHEN_TOLERANZ = 10;        // so weit darf der Finger beim Halten wackeln (px)
var ZIEHEN_MAUS_START = 6;       // Maus: ab dieser Strecke beginnt das Ziehen (px)

var ziehen = null;               // { quelle, start: {x,y}, art, timer, aktiv, geist, ziel, versatz }
var ziehenKlickSperre = false;

// Wird von zeichneEssen() für jeden belegten Platz aufgerufen
function ziehbarMachen(knopf) {
  knopf.addEventListener('pointerdown', ziehenStart);
}

function ziehenStart(e) {
  if (e.button !== undefined && e.button !== 0) return;
  if (ziehen) ziehenAbbrechen();
  var knopf = e.currentTarget;
  var rahmen = knopf.getBoundingClientRect();
  ziehen = {
    quelle: knopf,
    start: { x: e.clientX, y: e.clientY },
    versatz: { x: e.clientX - rahmen.left, y: e.clientY - rahmen.top },
    art: e.pointerType || 'mouse',
    aktiv: false,
    geist: null,
    ziel: null,
    timer: null,
    id: e.pointerId
  };
  if (ziehen.art !== 'mouse') {
    ziehen.timer = setTimeout(function () { if (ziehen) ziehenAktivieren(ziehen.start.x, ziehen.start.y); }, ZIEHEN_HALTEN_MS);
  }
  document.addEventListener('pointermove', ziehenBewegen);
  document.addEventListener('pointerup', ziehenEnde);
  document.addEventListener('pointercancel', ziehenAbbruchDurchBrowser);
}

function ziehenAktivieren(x, y) {
  var z = ziehen;
  z.aktiv = true;
  clearTimeout(z.timer);
  var rahmen = z.quelle.getBoundingClientRect();
  var geist = z.quelle.cloneNode(true);
  geist.className += ' mahlzeit-geist';
  geist.style.width = rahmen.width + 'px';
  geist.style.height = rahmen.height + 'px';
  document.body.appendChild(geist);
  z.geist = geist;
  z.quelle.classList.add('mahlzeit-gezogen');
  document.body.classList.add('zieht');
  geistBewegen(x, y);
  if (navigator.vibrate) { try { navigator.vibrate(15); } catch (_) { /* egal */ } }
}

function geistBewegen(x, y) {
  var z = ziehen;
  z.geist.style.transform = 'translate(' + (x - z.versatz.x) + 'px,' + (y - z.versatz.y) + 'px) rotate(-2deg) scale(1.04)';
  // Ziel unter dem Finger suchen (Geist selbst ist durchklickbar)
  var unten = document.elementFromPoint(x, y);
  var ziel = unten && unten.closest ? unten.closest('#essen-liste .mahlzeit') : null;
  if (ziel === z.quelle) ziel = null;
  if (ziel !== z.ziel) {
    if (z.ziel) z.ziel.classList.remove('mahlzeit-ziel');
    if (ziel) ziel.classList.add('mahlzeit-ziel');
    z.ziel = ziel;
  }
  // erst mitscrollen, wenn der Finger sich bewegt hat (nicht schon beim Abheben am Rand)
  if (Math.abs(y - z.start.y) > 24 || Math.abs(x - z.start.x) > 24) z.bewegt = true;
  if (z.bewegt) randScrollen(y);
}

// Beim Ziehen an den oberen/unteren Rand: Liste bzw. Seite mitscrollen
function randScrollen(y) {
  var behaelter = scrollBehaelter(el('essen-liste'));
  var oben = 0, unten = window.innerHeight;
  if (behaelter !== document.scrollingElement) {
    var r = behaelter.getBoundingClientRect();
    oben = r.top; unten = r.bottom;
  }
  var rand = 70;
  var schritt = 0;
  if (y < oben + rand) schritt = -Math.ceil((oben + rand - y) / 6);
  else if (y > unten - rand) schritt = Math.ceil((y - (unten - rand)) / 6);
  if (ziehen) ziehen.schritt = schritt;
  if (schritt && ziehen && !ziehen.scrollLaeuft) {
    ziehen.scrollLaeuft = true;
    var lauf = function () {
      if (!ziehen || !ziehen.aktiv || !ziehen.schritt) { if (ziehen) ziehen.scrollLaeuft = false; return; }
      behaelter.scrollTop += ziehen.schritt;
      requestAnimationFrame(lauf);
    };
    requestAnimationFrame(lauf);
  }
}

function scrollBehaelter(element) {
  var e = element;
  while (e && e !== document.body) {
    var stil = getComputedStyle(e);
    if (/(auto|scroll)/.test(stil.overflowY) && e.scrollHeight > e.clientHeight) return e;
    e = e.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}

function ziehenBewegen(e) {
  var z = ziehen;
  if (!z || e.pointerId !== z.id) return;
  var dx = e.clientX - z.start.x, dy = e.clientY - z.start.y;
  var strecke = Math.sqrt(dx * dx + dy * dy);
  if (!z.aktiv) {
    if (z.art === 'mouse') {
      if (strecke >= ZIEHEN_MAUS_START) ziehenAktivieren(e.clientX, e.clientY);
      else return;
    } else {
      if (strecke > ZIEHEN_TOLERANZ) ziehenAbbrechen();     // Finger wischt → normal scrollen
      return;
    }
  }
  e.preventDefault();
  geistBewegen(e.clientX, e.clientY);
}

// Während des Ziehens darf die Seite nicht mit dem Finger scrollen
document.addEventListener('touchmove', function (e) {
  if (ziehen && ziehen.aktiv) e.preventDefault();
}, { passive: false });

// Lange drücken soll kein Text-/Kontextmenü öffnen
document.addEventListener('contextmenu', function (e) {
  if (ziehen) e.preventDefault();
});

function ziehenEnde(e) {
  var z = ziehen;
  if (!z || e.pointerId !== z.id) return;
  if (z.aktiv) {
    var ziel = z.ziel;
    var quelle = z.quelle;
    ziehenKlickSperre = true;                 // der folgende "click" soll den Editor nicht öffnen
    setTimeout(function () { ziehenKlickSperre = false; }, 400);
    ziehenAbbrechen();
    if (ziel) gerichtVerschieben(quelle.dataset.datum, quelle.dataset.mahlzeit, ziel.dataset.datum, ziel.dataset.mahlzeit);
  } else {
    ziehenAbbrechen();
  }
}

function ziehenAbbruchDurchBrowser(e) {
  if (ziehen && e.pointerId === ziehen.id) ziehenAbbrechen();
}

function ziehenAbbrechen() {
  var z = ziehen;
  if (!z) return;
  clearTimeout(z.timer);
  if (z.geist) z.geist.remove();
  if (z.ziel) z.ziel.classList.remove('mahlzeit-ziel');
  z.quelle.classList.remove('mahlzeit-gezogen');
  document.body.classList.remove('zieht');
  document.removeEventListener('pointermove', ziehenBewegen);
  document.removeEventListener('pointerup', ziehenEnde);
  document.removeEventListener('pointercancel', ziehenAbbruchDurchBrowser);
  ziehen = null;
}

// =====================================================================
// Speichern: verschieben oder tauschen
// =====================================================================

async function gerichtVerschieben(vonDatum, vonMahlzeit, nachDatum, nachMahlzeit) {
  var von = planEintrag(vonDatum, vonMahlzeit);
  if (!von) return;
  var nach = planEintrag(nachDatum, nachMahlzeit);
  var jetzt = new Date().toISOString();
  var vorher = essensplan.slice();

  // sofort anzeigen
  essensplan = essensplan.filter(function (e) {
    return !(e.datum === vonDatum && e.mahlzeit === vonMahlzeit) && !(e.datum === nachDatum && e.mahlzeit === nachMahlzeit);
  });
  essensplan.push({ datum: nachDatum, mahlzeit: nachMahlzeit, gericht: von.gericht, geaendert_am: jetzt });
  if (nach) essensplan.push({ datum: vonDatum, mahlzeit: vonMahlzeit, gericht: nach.gericht, geaendert_am: jetzt });
  zeichneEssen();
  var markiert = document.querySelector('#essen-liste .mahlzeit[data-datum="' + nachDatum + '"][data-mahlzeit="' + nachMahlzeit + '"]');
  if (markiert) markiert.classList.add('mahlzeit-gelandet');

  var geklappt;
  if (nach) {
    // tauschen: beide Plätze in einem Schritt überschreiben
    geklappt = await speichere(function () {
      return db.from('essensplan').upsert([
        { datum: nachDatum, mahlzeit: nachMahlzeit, gericht: von.gericht, geaendert_am: jetzt },
        { datum: vonDatum, mahlzeit: vonMahlzeit, gericht: nach.gericht, geaendert_am: jetzt }
      ], { onConflict: 'datum,mahlzeit' });
    });
  } else {
    // verschieben: erst am neuen Platz eintragen, dann den alten leeren
    geklappt = await speichere(function () {
      return db.from('essensplan').upsert(
        { datum: nachDatum, mahlzeit: nachMahlzeit, gericht: von.gericht, geaendert_am: jetzt },
        { onConflict: 'datum,mahlzeit' });
    });
    if (geklappt) {
      geklappt = await speichere(function () {
        return db.from('essensplan').delete().eq('datum', vonDatum).eq('mahlzeit', vonMahlzeit);
      });
    }
  }
  if (!geklappt) {
    essensplan = vorher;
    zeichneEssen();
    zeigeHinweis('Nicht verschoben – keine Internetverbindung?', 'fehler', 'essen-karten-hinweis');
    return;
  }
  zeigeHinweis(nach ? '„' + von.gericht + '“ und „' + nach.gericht + '“ getauscht.' : '„' + von.gericht + '“ verschoben.', 'info', 'essen-karten-hinweis');
  ladeEssen();
}
