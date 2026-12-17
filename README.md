# Parkplatzstudie

iPhone-Web-App zur schnellen Erfassung der Parkplatzbelegung (ein Tipp pro Platz) mit allen Auswertungen der bisherigen Excel-Tabelle und zusätzlichen Leerstand-Auswertungen. Details: [SPEC.md](SPEC.md).

**App öffnen:** https://chessjoke27.github.io/parkplatzstudie/ → in Safari Teilen → „Zum Home-Bildschirm“.

## Sicherheit

- Dieses Repository enthält nur Code, **keine Daten**.
- Alle Beobachtungen liegen auf dem Gerät verschlüsselt (AES-256-GCM, Schlüssel per PBKDF2-SHA-256 mit 600 000 Runden aus der Passphrase, optional Face ID über WebAuthn-PRF).
- Keine Fremd-Skripte, strenge Content-Security-Policy, kein Tracking.

## Updates

Jeder Push auf `main` startet `.github/workflows/deploy.yml`: Tests laufen, danach wird die Seite mit neuer Versionsnummer veröffentlicht. Die installierte App erkennt die neue Version und bietet „Aktualisieren“ an – nie während eines Rundgangs. Gespeicherte Daten bleiben unverändert.

## Entwicklung

```bash
python3 -m http.server 8765          # http://localhost:8765
node --test tests/*.test.mjs         # Tests
PARKPLATZ_XLSX=/pfad/Parkplatzstudie_2.xlsx node --test tests/*.test.mjs   # inkl. Abgleich mit der Excel-Datei
```

Neue Dateien in `js/`, `css/`, `icons/` oder `data/` müssen in `sw.js` (ASSETS) eingetragen werden; ein Test prüft das.
Schulferien stehen in `data/ferien.json`.
