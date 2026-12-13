# SVOG Gastro

Digitale Getränke- und Speisenverwaltung für den SV OG Kaufungen 1951 e.V.

**Arbeitsstand:** Umstellung auf die produktive Raspberry-Pi-Anwendung. Dieser Branch ist noch nicht produktiv freigegeben. Die abschließende Browserintegration, Gesamtprüfung und Online-Synchronisationsanbindung sind in Arbeit.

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
```

Für einen lokalen Testserver nach dem Build:

```sh
npm start
```

Der Server startet lokal auf Port 8080. Die Produktionskonfiguration liegt später außerhalb des Repositories unter `/etc/svog/`. Es gibt keine voreingestellten Benutzer oder Passwörter; ein erstes Vorstandskonto wird mit der Verwaltungs-CLI angelegt, siehe Betriebsanleitung.

## Raspberry Pi

Repository: https://github.com/pippo3/svog-gastro.git

Die Installation folgt [ARCHITECTURE.md](ARCHITECTURE.md) und der [Betriebsanleitung](docs/operations/README.md). Der lokale Zugriff erfolgt entsprechend der Betreiberentscheidung per HTTP. Vereinsdaten werden zentral auf dem Pi gespeichert; ein Internetzugang ist für den lokalen Betrieb nicht erforderlich.

Die aktuell geprüfte NVMe-Systemplatte meldet eine kritische SMART-Warnung. Vor einer produktiven Inbetriebnahme ist ein zuverlässiger Systemdatenträger erforderlich. Dieser Code wird in diesem Arbeitsschritt nicht auf dem Pi ausgerollt.

## Daten und Geheimnisse

Keine echten Vereinsdaten, SQLite-Dateien, PIN-Prüfwerte, Sitzungsschlüssel, Fotos oder Sicherungen einchecken. Beispieldaten liegen nur in Tests. Externe Berichtsübertragung ist ohne ausdrücklich konfigurierte Gegenstelle deaktiviert.
