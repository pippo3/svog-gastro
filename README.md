# SVOG Gastro

Digitale Getränke- und Speisenverwaltung für den SV OG Kaufungen 1951 e.V.

**Version 1.1.0** · [Änderungen und Prüfumfang](docs/RELEASE-1.1.0.md) · [UI/UX-Audit](docs/UI-UX-AUDIT-2026-12-30.md)

**Release-Kandidat:** Anwendung mit serverseitiger Datenhaltung, geschützten Konten und Betriebswerkzeugen umgesetzt. Lokale Abnahme: [Prüfprotokoll](docs/RELEASE-CHECKS.md). Die Hardwareabnahme und Einrichtung am Raspberry stehen noch aus; die vorhandene kritische SMART-Warnung wird nur aufgrund der ausdrücklichen, laufwerksgebundenen Betreiberfreigabe vom 13.12.2026 zugelassen.

## Struktur

- `apps/web`: Angular-Oberfläche mit PrimeNG Community und lokal eingebundenen Schriften/Bildern.
- `apps/api`: Express-API, SQLite-Datenhaltung, Sitzungen, Berechtigungen und Verwaltungs-CLI.
- `packages/shared`: gemeinsame Abrechnungs-, Monatsbeleg- und Datumsregeln.
- `packages/sync`: optionale, pseudonymisierte HTTPS-Berichtsübertragung.
- `deploy`: native Raspberry-Installation, systemd, Update, Sicherung und Wiederherstellung.
- `docs/operations`: Betriebsanleitung.

## Entwicklung

Node.js 24.24.0 und npm 11 verwenden. Vom Repository-Hauptverzeichnis aus:

```sh
npm ci
npm run build
npm test
npm run test:e2e
```

Für einen lokalen Testserver nach dem Build:

```sh
npm start
```

Der Server startet lokal unter http://127.0.0.1:8080 und legt eine leere Entwicklungsdatenbank unter `data/` an. Ein lokales Vorstandskonto wird mit `npm run admin:create -- --username vorstand --display-name Vorstand --role board --password-stdin` und Passwort über Standardeingabe angelegt. Die Produktionskonfiguration liegt später außerhalb des Repositories unter `/etc/svog-gastro/`. Es gibt keine voreingestellten Benutzer oder Passwörter; ein erstes Vorstandskonto wird mit der Verwaltungs-CLI angelegt, siehe Betriebsanleitung.

## Raspberry Pi

Repository: https://github.com/pippo3/svog-gastro.git

Die Installation folgt [ARCHITECTURE.md](ARCHITECTURE.md) und der [Betriebsanleitung](docs/operations/README.md). Der lokale Zugriff erfolgt entsprechend der Betreiberentscheidung per HTTP. Vereinsdaten werden zentral auf dem Pi gespeichert; ein Internetzugang ist für den lokalen Betrieb nicht erforderlich.

Die aktuell geprüfte NVMe-Systemplatte meldet eine kritische SMART-Warnung. Christian hat den Betrieb auf genau diesem Laufwerk am 13.12.2026 ausdrücklich freigegeben. Eine root-geschützte Ausnahme bindet diese Freigabe an Host, Seriennummer und SMART-Baseline; der Watchdog stoppt die Anwendung bei einer Verschlechterung.

## Daten und Geheimnisse

Keine echten Vereinsdaten, SQLite-Dateien, PIN-Prüfwerte, Sitzungsschlüssel, Fotos oder Sicherungen einchecken. Beispieldaten liegen nur in Tests. Externe Berichtsübertragung ist ohne ausdrücklich konfigurierte Gegenstelle deaktiviert.

## Funktionsumfang und Grenzen

Selbstbedienung und Gastanlage, Artikel- und Mitgliederverwaltung, persönliche PIN-Konten, Teilzahlungen bar oder per Überweisung, nachvollziehbare Gegenbuchungen, Zeitraumvergleiche und CSV-Auswertungen sind enthalten. Monatsbelege trennen Bargeld und Überweisung; der PDF-Export nutzt DIN A4 und einen Stempelplatz von 62,5 × 20 mm auf Seite 1.

Die optionale HTTPS-Synchronisation überträgt ausschließlich einen minimierten, pseudonymisierten Berichtsstand an eine getrennte, geschützte Instanz. Ohne Gegenstelle und Schlüssel bleibt sie deaktiviert. Installation, Aktualisierung, SD-Sicherung, Restore und kontrollierter Wiederabgleich sind in der Betriebsanleitung beschrieben. Es sind keine produktiven Standardzugänge oder Beispieldaten enthalten.

Bekannte Befunde im Build-Werkzeugbaum und die CI-Freigabegrenzen stehen in [SECURITY.md](docs/SECURITY.md).
