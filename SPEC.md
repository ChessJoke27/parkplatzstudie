# Spezifikation: Parkplatzstudie-App (iPhone-Web-App)

Version 0.1 (Entwurf) · Stand 17.12.2026 · Grundlage: `Parkplatzstudie_2.xlsx`

---

## 1. Ziel und Zweck

Die bisherige Excel-Erfassung (Blatt „Erfassung“, 78 Plätze P01–P78) soll durch eine Web-App ersetzt werden, die auf dem iPhone als App auf dem Home-Bildschirm liegt. Sie soll

1. einen Rundgang um den Parkplatz **so schnell wie möglich** erfassen: **ein Tipp pro Platz**, alles andere (Datum, Uhrzeit, Wochentag, Zeitfenster, Wetter) setzt die App selbst,
2. **alle Auswertungen der Excel-Tabelle** genauso liefern (Erfassung, Auswertung, Dashboard, Bemerkungen),
3. zusätzliche Auswertungen bieten, die für das eigentliche Ziel nützen: beim **Vermieter belegen**, dass bestimmte Plätze über längere Zeit leer stehen und weitervermietet werden könnten,
4. als **GitHub-Pages-Seite** laufen: sicher, Daten verschlüsselt, mit Icon auf dem Home-Bildschirm und **automatischen Updates**, wenn sich am Code etwas ändert.

### 1.1 Nicht-Ziele

- Keine Erfassung von Kennzeichen, Fotos von Fahrzeugen oder Personen (Datensparsamkeit, DSGVO).
- Keine rechtliche Bewertung von Mietverhältnissen. Die App dokumentiert nur, was beobachtet wurde (wie in der Excel-Anleitung, Hinweis-Zeile).
- Keine native App (kein App Store, kein Xcode).

---

## 2. Bestandsaufnahme der Excel-Datei

### 2.1 Blätter und Logik

| Blatt | Inhalt | Logik |
|---|---|---|
| Erfassung | 1 Zeile pro Rundgang, Spalten: Stichprobe, Datum, Uhrzeit, Wochentag, Zeitfenster, Beobachter, Wetter, Belegt gesamt, Frei gesamt, Unklar, Auslastung, P01…P78 | Wochentag = `TEXT(Datum;"TTTT")`; Zeitfenster aus Stunde: <6 Nacht, <12 Morgen, <18 Tag, <22 Abend, sonst Nacht; Auslastung = Belegt / (Belegt + Frei) |
| Auswertung | 1 Zeile pro Platz: Beobachtungen, Belegt, Frei, Gesperrt, Belegungsquote, Freiquote, Quote je Zeitfenster (Morgen/Tag/Abend/Nacht) | Quoten immer Belegt / (Belegt + Frei) |
| Dashboard | Anzahl Stichproben, letzte Stichprobe, mittlere Auslastung; je Platz Belegungsquote + Bewertung; Balkendiagramm „Belegungsquote nach Parkplatz“ | Bewertung: Beobachtungen < 10 → „Zu wenig Daten“; Quote < 20 % → „sehr selten belegt“; < 40 % → „selten belegt“; > 90 % → „nahezu dauerbelegt“; > 75 % → „häufig belegt“; sonst „unauffällig“ |
| Anleitung | 8 methodische Regeln + rechtlicher Hinweis | wird als Hilfe-Seite in die App übernommen |
| Listen | Belegtheit: Belegt, Frei, Gesperrt · Wetter: Trocken, Regen, Schnee, Sturm, Unbekannt, Nass · Beobachter: Jesse, Anna, Beide | werden zu Auswahllisten/Einstellungen |
| Bemerkungen | 1 Bemerkung je Platz (aktuell: P10 „Gehört Minal“, P18 „Gehört Gert“) | wird zur Platz-Notiz |

### 2.2 Gefundene Fehler in der Tabelle (werden in der App korrigiert)

1. **„Gesperrt“ wird nirgends gezählt.** Die Auswahlliste bietet „Belegt / Frei / Gesperrt“, aber Spalte J (Erfassung) und Spalte E „Gesperrt“ (Auswertung) zählen `"Unklar"`. Die Spalte „Gesperrt“ zeigt deshalb immer 0, obwohl in den Daten 30-mal „Gesperrt“ steht. Die Anleitung spricht dagegen von „Unklar“.
   → Die App kennt **vier Zustände**: Belegt, Frei, Gesperrt, Unklar. Gesperrt und Unklar gehen nicht in Quoten ein, werden aber getrennt gezählt.
2. **Wetterliste in Zeilen 205–501** verweist auf `Listen!B2:B6` und enthält „Nass“ nicht (in Zeilen 3–204 schon). In der App irrelevant, da Wetter automatisch kommt.
3. „Beobachtungen“ in der Auswertung zählt mit `COUNTA` auch gesperrte Rundgänge mit. Die Schwelle „< 10 → Zu wenig Daten“ bezieht sich in der App nur auf **auswertbare** Beobachtungen (Belegt + Frei).

### 2.3 Bisherige Daten (Testdaten für die Abnahme)

- 11 Rundgänge vom 16.07.2026 bis 27.07.2026.
- Summen über alle Zellen: Belegt 455, Frei 373, Gesperrt 30, Unklar 0.
- Mittlere Auslastung (Mittel der Zeilen-Auslastungen): 54,9 %.
- 0 von 11 belegt: P11, P12, P19, P26, P32, P36, P47, P55, P64, P73.

Diese Werte dienen als **Referenz für automatische Tests**: Nach dem Import muss die App exakt dasselbe liefern wie Excel (mit der Korrektur aus 2.2).

---

## 3. Nutzer und Nutzungssituation

- **Hauptnutzer:** Jesse, iPhone, draußen, eine Hand frei, ggf. nachts, Regen, Handschuhe, grelles Sonnenlicht.
- **Weitere Beobachterin:** Anna (Beobachter-Werte „Jesse“, „Anna“, „Beide“). Ob Anna ein eigenes Gerät nutzt, ist offen (siehe Abschnitt 14).
- **Typischer Ablauf:** App öffnen → „Rundgang starten“ → um den Parkplatz laufen und pro Platz einmal tippen → Rundgang ist automatisch abgeschlossen, wenn alle Plätze erfasst sind.
- **Zielzeit:** Die Bedienung darf den Rundgang nicht verlangsamen. Reine Tipp-Zeit für 78 Plätze: **unter 90 Sekunden**; App-Start bis erster Tipp: **unter 5 Sekunden** (inklusive Entsperren).

---

## 4. Funktionale Anforderungen

Priorität: **M** = Muss (Version 1), **S** = Soll (Version 1, wenn machbar), **K** = Kann (spätere Version).

### 4.1 Rundgang-Erfassung (Kern)

| ID | Prio | Anforderung |
|---|---|---|
| F-01 | M | Startbildschirm hat einen großen Knopf **„Rundgang starten“**. Beim Start werden automatisch gesetzt: Datum, Uhrzeit (Startzeit), Wochentag, Zeitfenster, Beobachter (zuletzt gewählter), Wetter (siehe 4.2), Feiertag/Ferien (siehe 4.3). |
| F-02 | M | **Karten-Modus (Standard):** Ein Platz füllt den Bildschirm. Oben groß die Platznummer (z. B. „P27“), darunter zwei große Flächen: links **Frei** (grün), rechts **Belegt** (rot), jede mindestens die halbe Bildschirmbreite und ca. 60 % der Höhe. **Ein Tipp** speichert den Zustand mit Zeitstempel und springt sofort zum nächsten Platz der Rundgang-Reihenfolge. |
| F-03 | M | Unter den großen Flächen kleinere Knöpfe: **Gesperrt**, **Unklar**, **Zurück** (↶ macht den letzten Tipp rückgängig und springt zurück). |
| F-04 | M | Fortschrittsanzeige („27 / 78“) und Mini-Leiste, in der jeder erfasste Platz farbig erscheint. Tipp auf die Leiste öffnet die Raster-Ansicht. |
| F-05 | M | **Raster-Ansicht:** alle 78 Plätze als Kacheln (in Rundgang-Reihenfolge oder als Lageplan, siehe F-40). Farbe = Zustand. Tipp auf eine Kachel öffnet eine Auswahl mit den vier Zuständen. Dient zum Korrigieren und für Plätze, die man außer der Reihe sieht. |
| F-06 | M | Rundgang-Reihenfolge ist in den Einstellungen festlegbar (Drag & Drop oder Nummernliste), damit sie dem tatsächlichen Laufweg entspricht. Plätze können übersprungen und später nachgetragen werden. |
| F-07 | M | Jeder Tipp wird **sofort lokal gespeichert** (kein Datenverlust, wenn die App geschlossen wird oder der Akku leer ist). Ein unterbrochener Rundgang wird beim nächsten Öffnen fortgesetzt oder verworfen (Nachfrage). |
| F-08 | M | Wenn alle Plätze erfasst sind: kurze Zusammenfassung (Belegt / Frei / Gesperrt / Unklar, Auslastung, Dauer), optional eine Notiz zum Rundgang (z. B. „Baustelle Einfahrt“), Knopf „Fertig“. |
| F-09 | M | Ein Rundgang mit fehlenden Plätzen kann als **unvollständig** gespeichert werden. Unvollständige Rundgänge zählen standardmäßig **nicht** in die Auswertung (Anleitung Regel 6), Schalter in den Einstellungen. |
| F-10 | M | Sicht- und Fühlbares Feedback pro Tipp: kurzes Aufleuchten in der Zustandsfarbe, Platznummer gleitet weiter. Doppeltipps innerhalb von 150 ms werden ignoriert. |
| F-11 | S | Wischgesten im Karten-Modus: nach links = Frei, nach rechts = Belegt (zusätzlich zum Tippen). |
| F-12 | S | Langes Drücken auf die Karte → Notiz zu genau dieser Beobachtung (z. B. „Wohnwagen“, „Laub“). |
| F-13 | S | Bildschirm bleibt während des Rundgangs an (Screen Wake Lock, falls iOS-Version es in Home-Bildschirm-Apps unterstützt). |
| F-14 | S | **Nachtmodus:** Ist es draußen dunkel (Sonnenuntergang/-aufgang aus Wetterdaten) oder im Zeitfenster „Nacht“, wird die Rundgang-Ansicht automatisch dunkel und gedimmt, damit sie nicht blendet. |
| F-15 | M | Der letzte Zustand eines Platzes wird während des Rundgangs **nicht** angezeigt, um Erwartungseffekte zu vermeiden (methodisch sauberer; gleicher Grund wie Anleitung Regel 6). |

### 4.2 Wetter (automatisch)

| ID | Prio | Anforderung |
|---|---|---|
| F-20 | M | Wetter kommt beim Rundgangstart von **Open-Meteo** (kostenlos, kein API-Schlüssel, kein Konto). Abgefragt wird für die **in den Einstellungen festgelegten Koordinaten des Parkplatzes** (kein GPS nötig, nichts über den Standort des Handys wird übertragen). |
| F-21 | M | Gespeichert werden die Rohwerte: Temperatur, Niederschlag aktuell, Niederschlag der letzten 3 Stunden, Schneefall, Wind, Böen, WMO-Wettercode, Tag/Nacht, Sonnenauf-/-untergang. |
| F-22 | M | Daraus wird die bisherige Wetterkategorie abgeleitet (Reihenfolge der Prüfung): **Sturm** (Böen ≥ 75 km/h oder Wind ≥ 62 km/h) → **Schnee** (Schneefall > 0 oder WMO 71–77, 85–86) → **Regen** (Niederschlag aktuell > 0,1 mm oder WMO 51–67, 80–82, 95–99) → **Nass** (kein Niederschlag jetzt, aber > 0,1 mm in den letzten 3 h) → **Trocken**. Schwellen sind in den Einstellungen änderbar. |
| F-23 | M | Die Kategorie wird im Rundgang oben klein angezeigt und lässt sich mit einem Tipp manuell überschreiben (gespeichert wird dann „manuell“ als Quelle). |
| F-24 | M | Kein Netz: Wetter = „Unbekannt“, Rundgang startet trotzdem ohne Verzögerung (Zeitlimit für die Abfrage 3 s). |
| F-25 | S | **Nachträgliches Wetter:** Rundgänge mit „Unbekannt“ werden beim nächsten Online-Start automatisch über die Open-Meteo-Historie für Zeitpunkt und Ort ergänzt (Quelle „nachgetragen“). |

### 4.3 Kalender-Merkmale (automatisch)

| ID | Prio | Anforderung |
|---|---|---|
| F-30 | M | Wochentag und Zeitfenster wie in Excel (Grenzen 6/12/18/22 Uhr, Zeitzone Europe/Berlin, Sommer-/Winterzeit korrekt). Maßgeblich ist die **Startzeit** des Rundgangs. |
| F-31 | M | Merkmal **Werktag / Wochenende**. |
| F-32 | S | Merkmal **Feiertag** (gesetzliche Feiertage, Bundesland einstellbar, Standard Mecklenburg-Vorpommern; Berechnung in der App inkl. Ostertermin, keine externe Abfrage). |
| F-33 | S | Merkmal **Schulferien** (Ferientermine als kleine Datei im Repo, je Schuljahr nachpflegbar; Anleitung Regel 5). |

### 4.4 Lageplan und Plätze

| ID | Prio | Anforderung |
|---|---|---|
| F-40 | S | **Lageplan-Editor:** Plätze lassen sich auf einer Fläche als Rechtecke anordnen (Reihen, Drehung 0°/90°), optional mit einem Foto/Skizze des Parkplatzes als Hintergrund. Der Plan wird in Raster-Ansicht und Auswertung genutzt. |
| F-41 | M | Plätze verwalten: Bezeichnung (Standard P01–P78), aktiv/inaktiv, feste **Platz-Notiz** (übernimmt das Blatt „Bemerkungen“, z. B. P10 „Gehört Minal“). Neue Plätze hinzufügen ist möglich; gelöschte Plätze bleiben in alten Rundgängen erhalten. |

### 4.5 Auswertungen – Übernahme aus Excel (alle Muss)

| ID | Ansicht | Inhalt |
|---|---|---|
| A-01 | Verlauf (≙ Blatt Erfassung) | Liste aller Rundgänge mit Nr., Datum, Uhrzeit, Wochentag, Zeitfenster, Beobachter, Wetter, Belegt, Frei, Gesperrt, Unklar, Auslastung. Tipp auf einen Rundgang zeigt die 78 Einzelwerte und erlaubt Bearbeiten/Löschen. |
| A-02 | Plätze (≙ Blatt Auswertung) | Tabelle je Platz: Beobachtungen, Belegt, Frei, Gesperrt, Unklar, Belegungsquote, Freiquote, Quote Morgen/Tag/Abend/Nacht. Sortierbar nach jeder Spalte. |
| A-03 | Übersicht (≙ Dashboard) | Kennzahlen: Anzahl Rundgänge, letzter Rundgang, mittlere Auslastung. Je Platz Belegungsquote + Bewertung mit **denselben Schwellen** wie Excel (siehe 2.1). Balkendiagramm „Belegungsquote nach Parkplatz“. |
| A-04 | Plätze | Platz-Notizen (≙ Blatt Bemerkungen) beim Platz sichtbar. |
| A-05 | Hilfe (≙ Blatt Anleitung) | Die 8 Regeln und der Hinweis als Hilfe-Seite. |

Rechenregeln: Quote = Belegt / (Belegt + Frei); Gesperrt und Unklar zählen nicht in Zähler oder Nenner; leere Menge → „–“ statt 0 %. Mittlere Auslastung = Mittelwert der Auslastungen der einzelnen Rundgänge (wie Excel `AVERAGE(K)`). Standardmäßig nur vollständige Rundgänge.

**Filter für alle Auswertungen (S):** Zeitraum, Zeitfenster, Werktag/Wochenende, Wetterkategorie, Beobachter, Feiertag/Ferien.

### 4.6 Zusätzliche Auswertungen für das Vermieter-Ziel

| ID | Prio | Anforderung |
|---|---|---|
| A-10 | M | **Unsicherheit anzeigen:** Zu jeder Belegungsquote das 95-%-Wilson-Intervall. Begründung: 0 von 11 belegt heißt nur, dass die wahre Quote mit 95 % Sicherheit unter ca. 26 % liegt; erst bei 0 von 30 liegt die Obergrenze bei ca. 11 %, bei 0 von 40 bei ca. 9 %. Das macht sichtbar, wann die Daten tragfähig sind. Formel: `(p + z²/2n ± z·√(p(1−p)/n + z²/4n²)) / (1 + z²/n)`, z = 1,96. |
| A-11 | M | **Freistrecke je Platz:** aktuelle und längste Folge aufeinanderfolgender (vollständiger) Rundgänge, in denen der Platz frei war. Angabe als Anzahl Rundgänge **und** Zeitspanne von der ersten bis zur letzten Frei-Beobachtung in Tagen. Gesperrt/Unklar unterbrechen die Folge nicht, zählen aber nicht mit. |
| A-12 | M | **Leerstand-Einstufung** je Platz (Schwellen einstellbar): **„Leerstand belegt“**, wenn die aktuelle Freistrecke ≥ 28 Tage **und** ≥ 15 Rundgänge umfasst **und** alle vier Zeitfenster je mindestens 2× **und** Werktag wie Wochenende vorkommen. **„Leerstand-Verdacht“**, wenn ≥ 10 auswertbare Beobachtungen und die Wilson-Obergrenze < 15 % liegt, die Bedingungen für „belegt“ aber noch nicht erfüllt sind. Sonst die Excel-Bewertung. |
| A-13 | M | **Abdeckungsmatrix** Wochentag × Zeitfenster: wie viele Rundgänge es je Feld gibt, Lücken farbig markiert. Daraus auf dem Startbildschirm ein Hinweis: „Am wenigsten abgedeckt: Sonntag Nacht (0 Rundgänge)“ (Anleitung Regeln 4, 5, 7). |
| A-14 | S | **Heatmap** Platz × Zeitfenster und Platz × Wochentag. |
| A-15 | S | **Lageplan eingefärbt** nach Belegungsquote bzw. Leerstand-Einstufung. |
| A-16 | S | **Zeitverlauf** der Auslastung (Linie über die Rundgänge) und Auslastung nach Wetterkategorie. |
| A-17 | S | **Platz-Detailseite:** alle Beobachtungen des Platzes als Zeitstrahl (Punkte in Zustandsfarbe), Quoten je Zeitfenster/Wochentag, Freistrecken, Notizen. |
| A-18 | M | **Bericht für den Vermieter:** druckbare Seite (über „Teilen → Drucken → als PDF sichern“ auf dem iPhone) mit Zeitraum, Anzahl und Verteilung der Rundgänge (Abdeckungsmatrix), Methode in Kurzform, Tabelle der Plätze mit Einstufung „Leerstand belegt“/„-Verdacht“ samt Quote, Intervall, Freistrecke, und dem Hinweis aus der Anleitung (dokumentiert Beobachtungen, keine rechtliche Bewertung). Platz-Notizen mit Personennamen sind im Bericht **standardmäßig ausgeblendet**. Auswahl, welche Plätze in den Bericht kommen. |
| A-19 | K | Vergleich zweier Zeiträume (z. B. Sommer vs. Winter). |

### 4.7 Import und Export

| ID | Prio | Anforderung |
|---|---|---|
| F-50 | M | **Import der bestehenden Excel-Datei** in der App (Datei-Auswahl auf dem iPhone): liest Blatt „Erfassung“ (Datum, Uhrzeit, Beobachter, Wetter, P01–P78) und „Bemerkungen“. Importierte Rundgänge werden als „importiert“ markiert (Wetter-Quelle „manuell“). Doppelte Rundgänge (gleiches Datum + Uhrzeit) werden erkannt. Danach Vergleich mit den Referenzwerten aus 2.3. |
| F-51 | M | **Export als Excel** im bisherigen Aufbau (Blätter Erfassung, Auswertung, Dashboard, Bemerkungen), damit die Studie auch außerhalb der App weiterverwendet werden kann. Zusätzlich CSV. |
| F-52 | M | **Verschlüsseltes Backup** als Datei (`.parkplatz`), über das Teilen-Menü z. B. in iCloud Drive ablegbar; Wiederherstellung per Datei + Passphrase. |
| F-53 | S | Erinnerung „Letztes Backup vor X Tagen“ auf dem Startbildschirm, wenn keine Synchronisation eingerichtet ist. |

### 4.8 Synchronisation (optional)

| ID | Prio | Anforderung |
|---|---|---|
| F-60 | S | Synchronisation über ein **separates privates GitHub-Repository** (z. B. `parkplatz-daten`), in dem nur **eine verschlüsselte Datei** liegt. Die App liest/schreibt sie über die GitHub-API mit einem **Fine-grained Personal Access Token**, das nur auf dieses eine Repo und nur „Contents: Read and write“ berechtigt ist. |
| F-61 | S | Zusammenführen ohne Konflikte: jeder Rundgang hat eine eindeutige ID und einen Änderungszeitpunkt; beim Sync werden beide Stände vereinigt, bei derselben ID gewinnt der neuere Stand. Gelöschte Rundgänge werden als „gelöscht“ markiert statt entfernt. |
| F-62 | S | Sync automatisch nach jedem abgeschlossenen Rundgang und beim Öffnen der App (wenn online), plus Knopf „Jetzt synchronisieren“. Offline wird gesammelt und später übertragen. |
| F-63 | K | Zweites Gerät (Anna) mit eigener Erfassung über dieselbe Sync-Datei. |

### 4.9 Einstellungen

Parkplatz-Name und Koordinaten · Bundesland · Plätze, Reihenfolge, Lageplan, Notizen · Beobachter-Liste (Jesse, Anna, Beide) · Schwellen für Bewertung, Leerstand und Wetter · Unvollständige Rundgänge einbeziehen ja/nein · Sperrzeit und Entsperren (siehe 6) · Sync · Import/Export/Backup · App-Version und „Nach Updates suchen“ · Alle Daten löschen (mit doppelter Bestätigung).

---

## 5. Datenmodell

Alle Zeiten als ISO-8601 mit Zeitzone; Schema-Version für Migrationen.

```jsonc
{
  "schemaVersion": 1,
  "settings": {
    "lot": { "name": "…", "lat": 0.0, "lon": 0.0, "bundesland": "MV" },
    "observers": ["Jesse", "Anna", "Beide"],
    "lastObserver": "Jesse",
    "thresholds": {
      "minObs": 10, "verySeldom": 0.2, "seldom": 0.4, "often": 0.75, "almostAlways": 0.9,
      "vacancyDays": 28, "vacancyRounds": 15, "vacancyPerWindow": 2, "suspectUpper": 0.15
    },
    "weather": { "stormGustKmh": 75, "stormWindKmh": 62, "wetHours": 3, "minPrecipMm": 0.1 },
    "includeIncomplete": false,
    "updatedAt": "…"
  },
  "places": [
    { "id": "P01", "label": "P01", "order": 1, "active": true, "note": "",
      "map": { "x": 0, "y": 0, "w": 1, "h": 2, "rot": 0 }, "updatedAt": "…" }
  ],
  "rounds": [
    {
      "id": "uuid",
      "startedAt": "2026-07-16T19:30:00+02:00",
      "endedAt": "2026-07-16T19:34:10+02:00",
      "observer": "Beide",
      "complete": true,
      "source": "app | import",
      "weather": { "category": "Nass", "source": "auto | manuell | nachgetragen",
                   "tempC": 0, "precipMm": 0, "precip3hMm": 0, "snowCm": 0,
                   "windKmh": 0, "gustKmh": 0, "wmo": 0, "isDay": true,
                   "sunrise": "…", "sunset": "…" },
      "calendar": { "weekday": "Donnerstag", "window": "Abend",
                    "weekend": false, "holiday": null, "schoolHoliday": false },
      "note": "",
      "obs": { "P01": { "s": "F", "t": "…", "note": "" } },   // s: B | F | G | U
      "updatedAt": "…", "deleted": false
    }
  ]
}
```

Abgeleitete Werte (Wochentag, Zeitfenster, Zählungen, Quoten) werden **immer aus den Rohdaten berechnet**, nicht doppelt gespeichert – ausgenommen `calendar`, das beim Start festgehalten wird, damit spätere Regeländerungen alte Rundgänge nicht unbemerkt verschieben (Neuberechnung per Knopf möglich).

Größe: 500 Rundgänge × 78 Plätze ≈ 2–3 MB JSON, also unkritisch.

---

## 6. Sicherheit und Datenschutz

### 6.1 Grundsatz

GitHub Pages veröffentlicht den Code (kostenlos nur aus einem öffentlichen Repository). Deshalb gilt: **Im Code-Repository liegen niemals Daten.** Alle Beobachtungen und Notizen existieren nur verschlüsselt – auf dem iPhone und optional im privaten Daten-Repository.

### 6.2 Verschlüsselung

| ID | Anforderung |
|---|---|
| S-01 | Alle Nutzdaten werden mit **AES-GCM 256 Bit** über die eingebaute Web Crypto API verschlüsselt, mit zufälligem 96-Bit-IV bei jedem Speichervorgang. |
| S-02 | Der Schlüssel wird aus einer **Passphrase** abgeleitet: PBKDF2-SHA-256, 600 000 Iterationen, 16 Byte zufälliges Salz. Die Passphrase wird nie gespeichert. Mindestlänge 12 Zeichen, Stärke-Anzeige bei der Einrichtung. |
| S-03 | Der abgeleitete Schlüssel liegt nur im Arbeitsspeicher als nicht-exportierbarer `CryptoKey`. Lokal gespeichert (IndexedDB) wird nur der verschlüsselte Datensatz plus Salz und Prüfwert. |
| S-04 | **Entsperren mit Face ID (S):** über eine Passkey-Anmeldung mit der WebAuthn-PRF-Erweiterung, aus der ein zweiter Schlüssel zum Entschlüsseln des Datenschlüssels abgeleitet wird. Funktioniert nur, wenn die iOS-Version das unterstützt; sonst Passphrase. Ziel: Entsperren in unter 2 Sekunden. |
| S-05 | Automatische Sperre nach einstellbarer Inaktivität (Standard 10 Minuten) und wenn iOS die App beendet. Ein laufender Rundgang wird vorher gespeichert. |
| S-06 | Das GitHub-Token (F-60) wird ebenfalls nur verschlüsselt im Datensatz gespeichert. Die Sync-Datei ist mit demselben Schlüssel verschlüsselt; Commit-Nachrichten enthalten keine Inhalte („sync“). |
| S-07 | Backup-Dateien (F-52) sind verschlüsselt und enthalten Salz und Formatversion. |
| S-08 | Passphrase vergessen = Daten verloren. Das wird bei der Einrichtung deutlich gesagt (Empfehlung: im Passwort-Manager speichern). |

### 6.3 Web-Sicherheit

| ID | Anforderung |
|---|---|
| S-10 | Keine Fremd-Skripte, keine CDNs, kein Tracking, keine Schriftarten von außen. Alle Bibliotheken liegen im Repo. |
| S-11 | Content-Security-Policy als `<meta>`-Tag (GitHub Pages erlaubt keine eigenen Header): `default-src 'self'; connect-src 'self' https://api.open-meteo.com https://archive-api.open-meteo.com https://api.github.com; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. |
| S-12 | Ausgaben werden nie als HTML eingesetzt (`textContent` statt `innerHTML`), damit Notizen oder importierte Excel-Inhalte keinen Code einschleusen können. |
| S-13 | HTTPS wird von GitHub Pages erzwungen. |
| S-14 | Bei `navigator.storage.persist()` wird dauerhafter Speicher angefordert, damit iOS die Daten nicht wegräumt. Trotzdem bleibt Backup oder Sync die eigentliche Absicherung. |

### 6.4 Datenschutz

Es werden keine Kennzeichen, keine Fotos von Fahrzeugen und kein Standort des Handys erfasst. Platz-Notizen können Namen enthalten (z. B. „Gehört Minal“); sie bleiben verschlüsselt und erscheinen im Bericht nur, wenn ausdrücklich eingeschaltet. An Open-Meteo werden nur die Parkplatz-Koordinaten und Zeitpunkte gesendet.

---

## 7. Installation, Icon und Updates

| ID | Prio | Anforderung |
|---|---|---|
| P-01 | M | Progressive Web App mit `manifest.webmanifest` (Name „Parkplatzstudie“, Kurzname „Parkplatz“, `display: standalone`, Hoch-Format, Theme-Farbe) und `apple-touch-icon` (180 × 180) sowie Icons 192/512 px. Eigenes Icon (stilisiertes „P“ mit Belegt/Frei-Kacheln). |
| P-02 | M | „Zum Home-Bildschirm“: Beim ersten Öffnen in Safari zeigt die App eine kurze Anleitung (Teilen-Symbol → „Zum Home-Bildschirm“). |
| P-03 | M | **Offline-fähig:** Ein Service Worker hält alle App-Dateien vor; die App startet und erfasst ohne Netz. |
| P-04 | M | **Automatische Updates:** Jede Veröffentlichung hat eine Versionsnummer (`version.json`, Cache-Name enthält die Version). Beim Öffnen und alle 30 Minuten prüft die App, ob eine neue Version vorliegt; wenn ja, Hinweis „Update verfügbar – Jetzt neu laden“. **Während eines laufenden Rundgangs wird nie neu geladen.** |
| P-05 | M | Updates ändern niemals die gespeicherten Daten. Ändert sich das Datenmodell, migriert die neue Version die Daten schrittweise (`schemaVersion`), vorher wird automatisch ein lokales Sicherungsabbild angelegt. |
| P-06 | M | Veröffentlichung über **GitHub Actions**: bei jedem Push auf `main` → Tests laufen → nur bei Erfolg wird auf GitHub Pages veröffentlicht und die Versionsnummer gesetzt. |
| P-07 | S | Änderungsprotokoll in der App („Was ist neu?“ nach einem Update). |

Vorgeschlagene Adresse: `https://chessjoke27.github.io/parkplatzstudie/` (Repository `parkplatzstudie`, öffentlich, nur Code).

---

## 8. Oberfläche

### 8.1 Bildschirme

1. **Sperrbildschirm** – Face ID oder Passphrase.
2. **Start** – großer Knopf „Rundgang starten“, darunter: Wetter jetzt, letzter Rundgang (vor X Stunden), Hinweis auf größte Abdeckungslücke, ggf. „Unterbrochenen Rundgang fortsetzen“. Untere Leiste: Start · Auswertung · Verlauf · Einstellungen.
3. **Rundgang** – Karten-Modus (F-02) mit Umschalter zur Raster-Ansicht (F-05); Kopfzeile: Uhrzeit, Zeitfenster, Wetter (antippbar), Beobachter (antippbar), Fortschritt.
4. **Abschluss** – Zusammenfassung, Notiz, Fertig.
5. **Auswertung** – Reiter: Übersicht · Plätze · Leerstand · Abdeckung · Zeit & Wetter · Bericht.
6. **Platz-Detail** (A-17).
7. **Verlauf** – Liste der Rundgänge, Bearbeiten.
8. **Einstellungen** (4.9), **Hilfe** (A-05).

### 8.2 Gestaltung

- Ruhige, klare Oberfläche, nichts Verspieltes; jede Ansicht soll auch mit wenigen Daten vollständig aussehen (leere Zustände mit Erklärung statt leerer Flächen).
- Hohe Kontraste für Sonnenlicht; Farben nicht nur über Rot/Grün unterscheidbar (zusätzlich Symbole/Text: ✓ Frei, ● Belegt, ⨯ Gesperrt, ? Unklar).
- Bedienelemente im Rundgang mindestens 64 pt hoch, im Daumenbereich der unteren Bildschirmhälfte.
- Hell- und Dunkelmodus nach iOS-Einstellung, im Rundgang zusätzlich Nachtmodus (F-14).
- Safe-Area (Notch, Home-Indicator) beachten; kein versehentliches Zurückwischen oder Zoomen während des Rundgangs.
- Schrift: Systemschrift (SF Pro), damit nichts nachgeladen werden muss.

---

## 9. Nicht-funktionale Anforderungen

| ID | Anforderung |
|---|---|
| N-01 | Reaktion auf einen Tipp im Rundgang < 100 ms; Speichern läuft im Hintergrund. |
| N-02 | Kaltstart der installierten App bis bedienbar < 2 s (ohne Entsperren). |
| N-03 | Auswertungen für 500 Rundgänge in < 300 ms. |
| N-04 | Läuft auf iPhone mit iOS 17 oder neuer als Home-Bildschirm-App; Face-ID-Entsperren nur, wo verfügbar. Zusätzlich im Desktop-Browser nutzbar (für Auswertungen am PC). |
| N-05 | Vollständig auf Deutsch; Datum/Zahlen im deutschen Format. |
| N-06 | Barrierearm: VoiceOver-Beschriftungen, dynamische Schriftgröße in Auswertungen. |

---

## 10. Technische Umsetzung

### 10.1 Stack

- **Reines HTML, CSS und JavaScript (ES-Module), ohne Framework und ohne Build-Schritt.** Dadurch bleibt der Code klein, schnell und leicht selbst zu ändern; GitHub Pages liefert die Dateien direkt aus.
- Diagramme als selbst erzeugtes SVG (keine Diagramm-Bibliothek).
- Excel-Import/-Export: **SheetJS** (Community-Ausgabe), als Datei im Repo, wird nur beim Import/Export geladen.
- Verschlüsselung: Web Crypto API (eingebaut).
- Speicher: IndexedDB.
- Tests: Node.js-Testläufer (`node --test`) für alle Rechenmodule (Auswertung, Wetter-Zuordnung, Kalender, Wilson, Freistrecken, Zusammenführen, Ver-/Entschlüsselung).

### 10.2 Repository-Aufbau

```
parkplatzstudie/
├─ index.html
├─ manifest.webmanifest
├─ sw.js                       Service Worker (Cache, Updates)
├─ version.json
├─ icons/                      apple-touch-icon, 192, 512, maskable
├─ css/app.css
├─ js/
│  ├─ main.js                  Start, Navigation
│  ├─ store.js                 IndexedDB, Speichern, Migrationen
│  ├─ crypto.js                Schlüsselableitung, AES-GCM, Face ID (PRF)
│  ├─ round.js                 Rundgang-Logik
│  ├─ weather.js               Open-Meteo, Kategorie-Zuordnung
│  ├─ calendar.js              Zeitfenster, Feiertage, Ferien
│  ├─ analysis.js              alle Auswertungen (rein rechnend, testbar)
│  ├─ charts.js                SVG-Diagramme
│  ├─ report.js                Bericht
│  ├─ io.js                    Excel/CSV-Import/-Export, Backup
│  ├─ sync.js                  GitHub-Sync
│  └─ views/                   einzelne Bildschirme
├─ data/ferien-mv.json         Schulferien (öffentliche Termine, keine Studiendaten)
├─ vendor/xlsx.mjs             SheetJS
├─ tests/                      inkl. Referenzfall aus Abschnitt 2.3 (anonymisierte Testdaten)
└─ .github/workflows/deploy.yml
```

Hinweis zu Testdaten: Die echten Beobachtungen kommen **nicht** ins öffentliche Repo. Für den Referenztest wird ein Datensatz verwendet, der dieselben Kennzahlen ergibt, aber keine Notizen enthält; alternativ läuft der Referenzvergleich nur lokal in der App nach dem Import (F-50).

### 10.3 Ablauf Speichern

Tipp → Zustand im Arbeitsspeicher ändern → Oberfläche sofort aktualisieren → nach 300 ms ohne weiteren Tipp (spätestens nach 2 s) gesamten Datensatz verschlüsseln und in IndexedDB schreiben. Beim Wechsel in den Hintergrund (`visibilitychange`) wird sofort gespeichert.

---

## 11. Phasen

| Phase | Umfang |
|---|---|
| 1 – Kern | F-01…F-10, F-15, F-20…F-24, F-30, F-31, F-41, A-01…A-05, A-10…A-13, A-18, F-50…F-52, S-01…S-03, S-05, S-07, S-08, S-10…S-14, P-01…P-06 |
| 2 – Komfort | F-11…F-14, F-25, F-32, F-33, F-40, A-14…A-17, F-53, S-04 (Face ID), F-60…F-62, P-07 |
| 3 – Später | A-19, F-63 |

Bei Bedarf kann Phase 2 direkt mitgebaut werden; die Trennung dient vor allem dazu, dass die Erfassung schnell einsatzbereit ist.

---

## 12. Abnahmekriterien

1. Nach Import von `Parkplatzstudie_2.xlsx`: 11 Rundgänge; Summen Belegt 455, Frei 373, Gesperrt 30, Unklar 0; mittlere Auslastung 54,9 %; Belegungsquoten je Platz identisch mit Excel-Blatt „Auswertung“ Spalte F; Bewertungen identisch mit Dashboard Spalte F, **außer** bei P21, P40, P41 und P50: Dort sind wegen „Gesperrt“ weniger als 10 Beobachtungen auswertbar (3, 0, 2, 9), die App zeigt also korrekt „Zu wenig Daten“ (Korrektur 2.2 Punkt 3); die 10 Plätze aus 2.3 mit 0 % und Wilson-Obergrenze ≈ 26 %.
2. Ein kompletter Rundgang mit 78 Plätzen ist mit genau 78 Tipps erfassbar; Datum, Uhrzeit, Wochentag, Zeitfenster, Wetter sind ohne Eingabe gesetzt.
3. Flugmodus: Rundgang starten, erfassen, abschließen funktioniert; Wetter = „Unbekannt“.
4. App während des Rundgangs schließen und neu öffnen → Rundgang wird mit allen bisherigen Tipps fortgesetzt.
5. In IndexedDB, Backup-Datei und Sync-Datei ist kein Klartext (Platznummern, Notizen, Daten) zu finden.
6. Neue Version pushen → installierte App zeigt innerhalb von 30 Minuten (oder beim nächsten Öffnen) „Update verfügbar“; nach dem Neuladen sind alle Daten unverändert vorhanden.
7. Export als Excel lässt sich in Excel öffnen und enthält dieselben Werte wie die App.
8. Alle automatischen Tests laufen in GitHub Actions grün; bei rotem Test wird nicht veröffentlicht.

---

## 13. Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| iOS löscht Website-Daten (Speicherbereinigung) | Home-Bildschirm-App + `storage.persist()`; Backup-Erinnerung bzw. Sync |
| Passphrase vergessen | Deutlicher Hinweis, Passwort-Manager, Face-ID-Entsperren als bequemer Alltagsweg |
| Face ID (PRF) auf dem Gerät nicht verfügbar | Passphrase bleibt immer möglich |
| Open-Meteo nicht erreichbar oder ändert die Schnittstelle | Zeitlimit, „Unbekannt“, Nachtragen (F-25), manuelle Auswahl |
| Methodische Verzerrung (immer gleiche Uhrzeit) | Abdeckungsmatrix und Hinweis auf Lücken (A-13) |
| GitHub-Token auf dem Handy | Token nur für das eine Daten-Repo, nur Contents-Rechte, mit Ablaufdatum; verschlüsselt gespeichert |

---

## 14. Offene Fragen

1. **Anna:** Erfasst Anna auch mit einem eigenen Handy (dann Sync F-60/F-63 in Phase 1), oder nur gemeinsam auf Jesses iPhone?
2. **Sync:** Reicht ein verschlüsseltes Backup per Datei (iCloud Drive), oder soll die Synchronisation über ein privates GitHub-Daten-Repository eingerichtet werden?
3. **Lageplan:** Gibt es eine Skizze oder ein Foto des Parkplatzes mit der Lage von P01–P78? Daraus würde der Lageplan erstellt; sonst Raster in Nummernfolge.
4. **Laufweg:** In welcher Reihenfolge werden die Plätze beim Rundgang abgelaufen (falls nicht P01 → P78)?
5. **Leerstand-Schwellen:** Passen 28 Tage / 15 Rundgänge als Standard für „Leerstand belegt“, oder hat der Vermieter eine eigene Frist genannt?
6. **Koordinaten** des Parkplatzes für das Wetter (eine Adresse genügt).
7. **Face ID:** Welche iOS-Version läuft auf dem iPhone?
