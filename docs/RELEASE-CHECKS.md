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

## Nachprüfung Personenaktionen · 20.12.2026

Die Tabellenzeilen für Mitglieder, Gäste und Mitgliederkonten werden anhand der Personen-ID wiederverwendet. Zuvor konnten neu berechnete Zeilen beim `pointerdown` den gedrückten Button vor dem `click` ersetzen. Die Regressionstests verwenden deshalb 120 ms zwischen Drücken und Loslassen und prüfen für Mitglieder und Gäste die Kontoaufstellung, vorausgefüllte Bearbeitungsfelder sowie eine gespeicherte Namensänderung nach erneutem Laden.

Lokale Prüfung mit ausschließlich synthetischen Daten: Produktionsbuild erstellt; `npm test` mit Git Bash erfolgreich (111 Tests), vollständiger Playwright-Lauf erfolgreich (12 Tests einschließlich Offline-Prüfungen). Konto- und Bearbeitungsdialoge bei 1280×800 und 800×1280 geprüft und Screenshots visuell kontrolliert. Kein Produktivdeployment durchgeführt.

## Deployment und Neustart · 20.12.2026, 09:43 CET

Produktiv- und Testdienst wurden auf dem Raspberry Pi neu gestartet und laufen beide aus `/opt/svog-gastro/releases/4a5989bdc59fc29fe631068f8a8216b64042d346`. Der Quell-Snapshot hat SHA256 `4a5989bdc59fc29fe631068f8a8216b64042d346e15274ab5987e3aca1bedd21` und basiert auf Git-Commit `e30dd655e402d7306ff5e697368943a73444860d`; es wurde kein Commit oder Push erzeugt. Das vorherige Release bleibt erhalten.

- Produktion: Port 8080, `testEnvironment:false`; Test: Port 8081, `testEnvironment:true`. Beide Healthchecks bestätigen Datenbank und Uhr, beide Prozesse verwenden nachweislich das neue Release als Arbeitsverzeichnis. Ausgeliefertes HTML und Release-Datei haben dieselbe SHA256 `5cd5b3dec0ae9a4e9c0b56045228d3e3939aeb9faebb34fa565070173b53408b`.
- Lokaler Produktionsbuild sowie 113 Projekttests und 12 Browsertests erfolgreich. Nativer ARM64-Build und 88 Anwendungstests erfolgreich; alle 25 Betriebstests bestanden nach Ausführung mit den zum Lesen der geschützten Speicherkonfiguration erforderlichen Rechten. Zuvor scheiterte der SMART-Test als unprivilegierter Benutzer an EACCES; der abschließende privilegierte Lauf behebt diese Prüfblockade.
- Produktions- und Testbestand vor dem Umschalten gesichert. Drei bereits archivierte Test-PDFs wurden anschließend unter gestopptem Testdienst aus den unveränderten Snapshots erneuert; Originalsicherung unter `/var/backups/svog-gastro/test-invoice-pdfs-RkkcG5`. Aggregierte Nachprüfung: drei Testrechnungen, kein PDF mit TEST-Wasserzeichen, drei Audit-Ereignisse. Nummern und Finanzdaten wurden nicht verändert.
- Beide tatsächlichen URLs im Browser rein lesend geprüft: erwarteter HTML-Prüfwert, korrekte Instanzkennung, bedienbereite Personenauswahl, keine JavaScript-Fehler und keine externen Ressourcenabrufe. Die Aktivierungsvorprüfung berücksichtigt den automatisch gesetzten Cookie-Präfix; der PDF-Wartungshelfer wird über den aufgelösten Releasepfad aufgerufen.

## Lokale Erweiterung des Monatsbelegs · 20.12.2026

Barzahlungen, Bankeingänge und deren Gesamteinnahmen erscheinen jetzt gemeinsam in der Monatsansicht und auf der ersten PDF-Seite. Die bisherigen getrennten Detailtabellen und das Buchungsstempelfeld bleiben erhalten. Rechnungsbezogene Überweisungen werden genau einmal erfasst; reine Rechnungsstellung und unbezahlter Verzehr zählen nicht als Zahlungseingang.

Produktionsbuild erfolgreich; alle 117 Projekttests und alle 12 Browsertests bestanden. Neue Prüfungen decken gemischte Zahlungen, Monate ausschließlich mit Bankeingängen, Monate ohne Zahlungen, Summenüberlauf sowie die exportierten PDF-Summen ab. Die echte API und Monatsansicht bestätigen im Browser 200 Cent bar + 100 Cent Bank = 300 Cent Gesamteingang. Tabletansichten 1280×800 und 800×1280 sowie exportierte PDF-Seiten visuell kontrolliert. Diese Erweiterung wurde noch nicht auf den Raspberry Pi deployt. Die Löschbedingung für Personen und die zusätzliche Rechnungsübersicht warten auf fachliche Klärung.

## Lokale Abnahme: logische Personenlöschung · 20.12.2026

Mitglieder und Gäste können bei exakt ausgeglichenem Konto und ohne offene Rechnungsforderung logisch gelöscht werden. Migration `0004_person_soft_delete.sql` erhält alle bestehenden Personen und ergänzt `deleted=0`; die Löschaktion setzt ausschließlich `deleted=1`. Neue fachliche Vorgänge und persönliche Sitzungen werden gesperrt, während historische Namen, Buchungen, Zahlungen, Rechnungen und Monatsbelege erhalten bleiben. Die Löschprüfung läuft atomar mit Kennzeichnung, Audit und Sitzungswiderruf.

Vollständiger Produktionsbuild erfolgreich. Alle 122 Projekttests und alle 14 Browsertests bestanden, einschließlich Mitglieder-/Gästelöschung, offener Forderungen, Teilzahlungen, Guthabensperre, CSRF, Idempotenz, Audit-Rollback, historischer PDFs, Monatsbelege und Offline-Abläufe. Der Upgrade-Test bestätigt das aktive Standardflag vorhandener Personen; Backup-/Restore-Tests bestätigen den Erhalt bereits gelöschter Stammsätze. Die fest freigegebene Backup-Schemaversion wurde auf `0004_person_soft_delete.sql` aktualisiert.

Tablet-Browserprüfung und visuelle Screenshotkontrolle bei 1280×800 (Mitglied) und 800×1280 (Gast): Löschdialog erreichbar, aktive Liste nach Reload bereinigt, Name und Verzehr in der Buchungshistorie weiterhin sichtbar. Der Verwaltungsbutton besitzt nun auch im Hochformat eine zugängliche Beschriftung. Die Änderungen an Löschung und Monatsgesamteinnahmen wurden noch nicht auf den Raspberry Pi deployt; für ein späteres Deployment sind konsistente Sicherungen beider getrennten Datenbanken vor der Migration erforderlich.
