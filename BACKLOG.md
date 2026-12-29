# Familienplaner – Backlog

Stand: 29. Dezember 2026 · App-Version 1.19.1 · Familientest läuft bis Anfang Januar

Priorisierung erfolgt **nach dem Familientest** anhand der Beobachtungen.
Aufwand: S = klein (ein Abend), M = mittel (2–3 Etappen), L = groß.

---

## Fundament (Voraussetzung für vieles andere)

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| F1 | ✅ **Familienmitglieder hinterlegen** (v1.2.0) | hoch | S | Name, Farbe, Symbol/Emoji, Kind/Erwachsener, Geburtstag. Kein eigener Login pro Person – das Familienkonto bleibt; „wer" wird ausgewählt, nicht angemeldet. Grundlage für F2–F6, R1–R2. |
| N1 | ✅ **Dashboard + Untermenüs** (v1.3.0) | hoch | M–L | **Pflicht auf einen Blick (Familientest): aktuelle Termine und Aufgaben.** Startseite = „Heute" (Uhr, Wetter, heutige Termine, fällige Aufgaben, Essen heute, Einkauf kurz). Weitere Bereiche über Menü (Termine/Woche, Aufgaben, Routinen, Einkauf, Essensplan, Familie). Nach 60 s ohne Bedienung automatisch zurück zum Dashboard. Vor weiteren Inhalten umsetzen, weil der Bildschirm voll ist. |

## Familie & Zuständigkeiten

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| F2 | ✅ **Geburtstage im Kalender** (v1.2.0) | hoch | S | Aus F1 + zusätzliche Personen nur für Geburtstage (Oma, Opa, Freunde). Mit Alter („Lea wird 8") und Countdown („noch 5 Tage"). |
| F3 | ✅ **Aufgaben mit Zuständigkeit** (v1.5.0) | hoch | S–M | Auswahl Person(en) aus F1; Farbe/Symbol an der Aufgabe; Filter „meine Aufgaben". |
| F4 | ✅ **Kinder-Visualisierung** (v1.6.0, Seite „Tagesplan“) | hoch | M | Große Symbole/Bilder statt Text für die Kinder (4 + 7 Jahre), pro Kind eine eigene Spalte „Heute habe ich …". Kinder dürfen abhaken. Ersetzt die frühere „Kinderansicht" aus Paket B. |
| R1 | ✅ **Wöchentliche Routinen mit Zuständigkeit** (v1.6.0) | hoch | M | Z. B. „Mo/Mi/Fr: Spülmaschine ausräumen – Max". Setzen sich selbst zurück. Morgen-/Abendroutinen für Kinder als Bildkarten. |
| R2 | **Belohnungen für die Kinder** → siehe **B1** (Abschnitt „Aus dem Familientest“) | hoch | M | Am 20.12. konkretisiert und vorgezogen. |

## Kalender

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| K1 | **Kalender pro Familienmitglied** | später | M | **Zurückgestellt (8.12.):** derzeit laufen alle Termine über den gemeinsamen Kalender. Wird relevant, wenn die Kinder eigene Termine haben. Dann: je Person ein eigener iCloud-Kalender, per Link eingebunden, in der Farbe der Person. |
| K2 | ✅ **Wochenübersicht** (v1.7.0) | hoch | M | Spalten = Tage, Farben = Personen. Als Untermenü (N1). |
| K3 | ✅ **Stundenplan & Kita-Schließtage pro Kind** (v1.13.0) | mittel | M | Idee aus NestPlan; inkl. A/B-Wochen. Schulferien kommen bereits über den Schulkalender. |
| K4 | ✅ **Countdown für besondere Tage** (v1.11.0) | mittel | S | Eigene Tage (einmalig, mehrtägig, jährlich) + Geburtstage; Kachel, Fenster „Vorfreude“, Streifen im Tagesplan mit Monden zum Abzählen. |

## Essen (bisher Paket B)

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| E1 | ✅ **Familientage im Essensplan** (v1.8.0) | hoch | M | Wochenenden + Feiertage (vorhanden) + Ferien (Schulkalender) + manuell markierte Tage. |
| E2 | ✅ **Zutaten → Einkaufsliste mit Abhakliste** (v1.8.0) | hoch | M | Zutaten ohne Mengen; vor dem Übernehmen abwählen, was da ist. |
| E3 | **KI-Vorschläge, auch für Zutatenlisten** | mittel | M | **Zurückgestellt (9.12.):** braucht separates Claude-Console-Konto (API, Prepaid) – Claude Pro reicht nicht. |

## Ausflüge & Veranstaltungstipps

Grundsatz: Vorschläge stehen nur auf der Seite „Tipps“. Im Kalender erscheinen ausschließlich **angenommene** Ausflüge (Etikett „Ausflug“). Ein Ausflug gilt immer für die ganze Familie. Unpassende Altersangaben werden gekennzeichnet, nicht ausgeblendet.

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| T1 | ✅ **Veranstaltungstipps aus LipzKidz** (v1.9.0) | hoch | M | Öffentliches Kalender-Abo, 3 Wochen, über die Funktion „kalender“. Filter Familientage/alle Tage, Alterskennzeichnung, Merken/Ausblenden/Annehmen, Abzeichen für neue Tipps. |
| T2 | ✅ **Eigene Ausflugsziele mit Wettervorschlag** (v1.9.0) | hoch | M | Startliste mit 18 Leipziger Zielen; Sortierung nach Wetter, Alter und „lange nicht da gewesen“; Würfel. |
| T3 | **Zurückgestellt (10.12.):** „+ Tipp“ per Link für andere Quellen (Ahoi, Kindaling, Kind+Kegel, Rosa Krokodil, L-IZ) | mittel | S | Kein automatisches Auslesen fremder Webseiten. |
| T4 | ✅ **Ausflüge in den iPhone-Kalender übernehmen** (v1.10.0) | mittel | S–M | Variante C: Knopf öffnet Kalenderdatei (Funktion „ausflug-ics“), Übernahme per „Hinzufügen“. Kein Apple-Passwort. Planer merkt sich Übernahme und warnt bei Änderungen/Absage. Automatisches Eintragen per CalDAV (eigene Apple-ID) bewusst nicht umgesetzt. |

## Nächste Wünsche (13.12.)

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| D1 | ✅ **Dashboard überarbeiten** (v1.14.0, v1.15.0: Kennzahl-Kacheln entfernt, Countdown unter den Terminen), Kalender-Karte nutzt den Platz besser | hoch | M | Heute leer → trotzdem die nächsten Termine zeigen. |
| W7 | ✅ **Auto-Vervollständigung** (v1.14.0) in der Einkaufsliste | mittel | S | Vorschläge aus früheren Einträgen beim Tippen. |

## Aus dem Familientest (ab 19.12.)

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| A0 | ✅ **Schultermine ausblenden** (v1.17.0) | hoch | S | Antippen → nur diesen / alle mit diesem Titel; Wiedereinblenden in den Einstellungen; gilt auch für die Abend-Vorschau. |
| A0b | ✅ **Einkauf: Zuordnung für alle Schreibweisen merken** (v1.17.1) | mittel | S | Mengen, Einheiten, Klammern und Mehrzahl werden beim Merken ignoriert. |
| B1 | ✅ **Belohnungssystem** (v1.18.0) | hoch | M | Wöchentliche Ziele pro Kind mit Stufen, z. B. Lotte: „Lesen“ 5×/Woche → 50 ct, 7× → 1 €; Freda: „Im Haushalt helfen“. Kinder haken selbst ab (Tagesplan, große Bildkarten), Fortschritt als Sterne/Kästchen, Belohnung erreicht → hübsche Animation (Konfetti, Münze). Ersetzt R2. **Entschieden (20.12.):** Abhaken im Tagesplan **und** Übersicht auf eigener Seite; Sparschwein (Guthaben sammelt sich, Eltern markieren „ausgezahlt“); Kinder haken frei ab, Eltern können Haken zurücknehmen. Woche Mo–So, höchstens 1× pro Tag. Umsetzung: Wochenziel-Karte im Tagesplan, Seite „Sterne“ (iPad: Menü, iPhone: Knopf im Tagesplan), Feier mit Konfetti/Münze/Sparschwein, abgeschlossene Wochen werden festgeschrieben. |
| A3 | ✅ **Alle Kalendertermine ausblenden** (v1.18.1) | hoch | S | Erweiterung von A0 auf Familienkalender und Feiertage. Kita-Termine/Ausflüge werden in ihren Editoren gelöscht. Im iCloud-Kalender bleibt alles unverändert. |
| J1 | **Jahreskalender: Urlaube & Schulferien** (nahe Zukunft) | hoch | M | Jahresübersicht (12 Monate) mit Schulferien Sachsen, Feiertagen, Kita-Schließtagen und Familienurlauben – zum Planen von Urlaub und Betreuung. Offen: Woher kommen Urlaube (Einträge im iCloud-Kalender mit „Urlaub“ im Titel, eigene Einträge im Planer, oder beides)? Ferien aus Schulkalender oder fest hinterlegt (Sachsen 2026/27)? Ansicht: eigene Seite oder Umschalter unter „Termine“ (Liste · Woche · Jahr)? Auf dem iPhone eher als Monatsliste. |
| L1 | ✅ **iPad-Feinschliff** (v1.19.1) | hoch | S | Wochenziel-Karte in schmalen Spalten, Schulkasten nicht mehr abgeschnitten, Termin-Badges, Titel auf 2 Zeilen, Aufgaben „Demnächst“, große Temperatur, Leiste passt bis „Einstellungen“, Kita-Termine ausblendbar. |
| E5 | ✅ **Essensplan: Gerichte per Ziehen verschieben** (v1.19.0) | mittel | S | Gedrückt halten (Finger) bzw. ziehen (Maus); freier Platz → verschieben, belegter → tauschen. |
| A1 | **Kategorien für Aufgaben** | mittel | S–M | Aufgaben frei wählbaren Kategorien zuordnen (z. B. „Weihnachten“, „Geburtstag Kuno“). Offen: Filter/Gruppierung auf der Aufgabenseite, Farbe/Symbol je Kategorie, Kategorie erledigt → archivieren? Berührt W4 (Listen ohne Datum). |
| A2 | ✅ **Bug: Personen-Filter abwählen** (v1.17.1) | hoch | S | Erneuter Klick auf einen Namen in der Filterzeile der Aufgabenseite hebt den Filter wieder auf. (Im Aufgaben-Editor funktionierte das Abwählen bereits.) |

## Aus dem Yuvomi-Abgleich (29.12.)

| # | Feature | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| Y1 | **Rezepte → Einkauf** (Ausbau von E2) | mittel | M | Gerichte haben schon Zutaten, die auf die Einkaufsliste wandern. Neu: Mengen pro Zutat, Portionen umrechnen (z. B. 4 → 6 Personen), Zubereitung bzw. Link zum Rezept, Rezept beim Kochen auf dem iPad anzeigen (Bildschirm bleibt an). |
| Y2 | **Fotos auf dem iPad** | mittel | S–M | Bilderrahmen auf dem Wand-iPad: nachts statt Nachtbildschirm und/oder nach X Minuten ohne Benutzung; Antippen → zurück zum Planer. Offen: Quelle (geteiltes iCloud-Album als öffentlicher Link vs. Upload in Supabase Storage – Fotos der Kinder, daher Datenschutz klären), Wechsel-Intervall. |
| Y3 | **Belohnungskatalog** (Ausbau von B1) | mittel | M | Wünsche wie „Eis essen“, „Kinoabend“, „Länger aufbleiben“ mit Sternpreis; Kinder lösen Sterne ein, Eltern geben frei. Offen: Sterne zusätzlich zum Geld oder alternativ pro Ziel? Bilder für die Wünsche (Kinder können noch nicht/kaum lesen). |
| Y4 | **Aufgaben mit Unteraufgaben und Schlagworten** (zusammen mit A1) | mittel | M | Unteraufgaben als Checkliste in einer Aufgabe („Kunos Geburtstag“: Einladungen, Kuchen, Geschenk), Fortschritt „2/5“; Schlagworte bzw. Kategorien zum Filtern. Mit A1 gemeinsam umsetzen. |

## Weitere Ideen (aus Wettbewerbsanalyse, zu bewerten)

| # | Idee | Nutzen | Aufwand | Notizen |
|---|---|---|---|---|
| W1 | Pinnwand / kurze Familien-Notizen | mittel | S | „Turnbeutel nicht vergessen!" |
| W2 | Familien-Infos: Notfallnummern, Kinderarzt, Allergien | mittel | S | Achtung: Wanddisplay ist für Besucher sichtbar – keine Codes/PINs dort. |
| W3 | ✅ Einkaufsliste nach Bereichen/Ladenroute (v1.12.0) | mittel | S | 11 Bereiche, automatische Zuordnung, Korrektur wird gemerkt, Reihenfolge anpassbar. |
| W4 | Listen ohne Datum (Packlisten, Geschenkideen, Kita-Tasche) | mittel | S | Eintrag in Aufgabe umwandelbar. |
| W5 | ✅ **Mitteilungen aufs iPhone** (v1.16.0) | hoch | M | Web Push, Opt-in pro Gerät: Abend-Vorschau 20:00, Aufgaben 6:30. Eigene Verschlüsselung (RFC 8291/8292), Zeitplan per pg_cron. |
| W6 | ✅ Design „Waldgrün & Senf“ (v1.4.0) | mittel | S | Seitenleiste, Kennzahl-Kacheln, Linien-Symbole. Feinschliff ggf. mit Foto vom iPad am Kühlschrank. |

## Bewusst nicht geplant

Standortfreigabe, Familien-Chat, Fotoalben, Haushaltsbuch – gibt es bereits gut in iPhone-Apps (Wo ist?, iMessage, geteilte Alben) bzw. kein Bezug zu den Ausgangsproblemen.
Eigene Logins pro Person – erhöht Aufwand und Pflege stark; „wer" wird stattdessen ausgewählt.

---

## Empfohlene Reihenfolge (vorläufig, wird nach dem Test bestätigt)

1. ✅ **F1 Familienmitglieder** + **F2 Geburtstage** (v1.2.0)
2. ✅ **N1 Dashboard + Untermenüs** (v1.3.0)
3. ✅ **F3 Zuständigkeiten** (v1.5.0)
4. ✅ **K2 Wochenübersicht** (v1.7.0; K1 Kalender pro Person später)
5. ✅ **R1 Routinen** + **F4 Kinder-Visualisierung** (v1.6.0)
6. ✅ **E1–E2 Essen** (v1.8.0) · **E3 KI-Vorschläge** zurückgestellt
7. ✅ **T1–T2 Ausflüge & Tipps** (v1.9.0) · ✅ **T4** (v1.10.0) · T3 zurückgestellt
8. ✅ **Neues App-Icon** (v1.10.1): Kalender mit Familie und Einhorn auf Senf-Gelb
9. ✅ **B1 Belohnungen** (v1.18.0) · ✅ A0/A3 Ausblenden · ✅ E5 Essen ziehen (v1.19.0)
10. Als Nächstes zur Wahl: **J1 Jahreskalender**, **A1 + Y4 Aufgaben-Kategorien & Unteraufgaben**, **Y1 Rezepte**, **Y3 Belohnungskatalog**, **Y2 Fotos**, W1 Pinnwand
