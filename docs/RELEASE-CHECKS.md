# Lokales Prüfprotokoll des Release-Kandidaten

Stand: 13.12.2026. Node 24.24.0, npm 11.21.3, Windows x64; Browser Microsoft Edge/Chromium. Ausschließlich synthetische Testdaten, kein Raspberry-Deployment.

| Prüfung | Ergebnis |
| --- | --- |
| Produktionsbuild aller vier Workspaces | Erfolgreich; erwartete CommonJS-Hinweise für den dynamisch geladenen PDF-Generator |
| Gemeinsame Fachregeln | 28 Tests: Centbeträge, FIFO, historische Preise, Gegenbuchungen, Berlin-Zeitzone, Zeiträume und Monatsbelege |
| API, CLI und Sync-Integration | 23 Tests: Zugriffsgrenzen, PIN-Sperren, Sitzungen, CSRF, Wiederholungen nach Neustart, Transaktionen, Zeitwache, Backup/Restore und kontrollierter Resync |
| Frontend-Zustand | 2 Tests: verspätete Mutations-/PIN-Antworten stellen keine verworfenen Kontodaten wieder her |
| Berichtsprojektion/-transport | 5 Tests: Datenminimierung, strikte Validierung, Sequenzen, Quellbindung und HTTPS |
| Betriebsskripte | 15 Tests mit Git Bash: UUID-Mountprüfung, SMART-Sperre, Konfiguration, Schlüssel, Update-Rückabwicklung und Wartungsbestätigungen |
| Browser über gewöhnliches HTTP | 6 Tests: Buchung, geschütztes Konto, Bar-/Bankzahlung, PDF, verlorene Bestätigung, beide PIN-Abbruchwege, Logout einschließlich Reload, Gastanlage und PIN-Änderung |
| Responsive Belegansicht | Kein horizontaler Seitenüberlauf bei 1280×800, 1024×768, 800×1280 und 390×844 |
| Tatsächlicher PDF-Download | 3 Seiten, jeweils 210×297 mm; Stempelrechteck 62,5×20 mm auf Seite 1; Bargeld und Bankbeträge getrennt; erste Seite visuell kontrolliert |
| Produktions-Audit | Keine bekannten Schwachstellen laut `npm audit --omit=dev` |
| Vollständiger Audit | Ein hoher tar-Befund im Build-Werkzeugbaum; Einordnung in [SECURITY.md](SECURITY.md) |
| Unabhängige Nachprüfung | Konkrete Befunde zu PIN-Abbruch, verspäteten Antworten, Logout-Reload und Restore-Sequenzen behoben und erneut geprüft |

Reproduzierbare Befehle: `npm ci`, `npm run build`, `npm test`, `npm run test:e2e`. Unter Windows für die Betriebsskripttests `BASH_BINARY` auf Git Bash setzen. Linux verwendet `/usr/bin/bash`.

GitHub Actions prüft denselben Stand zusätzlich auf Linux x64 und ARM64. Der tatsächliche Status ist unter [Actions](https://github.com/pippo3/svog-gastro/actions) einzusehen; dieses lokale Protokoll behauptet keinen noch ausstehenden CI-Erfolg.

Vor Betrieb verbleiben: gesundes Systemlaufwerk statt der NVMe mit SMART FAILED, ARM64-/Hardwareabnahme, Offline-Kaltstart und Wiederherstellungsprobe am Zielgerät, erstes persönliches Vorstandskonto und bei Bedarf eine separate HTTPS-Berichtsgegenstelle. HTTP im Vereinsnetz ist die ausdrücklich gewählte Betriebsform. Das Internet ist für lokale Buchungen nicht erforderlich.
