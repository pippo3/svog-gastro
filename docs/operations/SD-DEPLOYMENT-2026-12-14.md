# SD-Deployment vom 14.12.2026

Die native Anwendung wurde auf einem frischen Raspberry Pi OS (Debian 13.8,
ARM64) eingerichtet. Das produktive Release ist
`ef22ca6808c540757ab5f8d5c4f7eb977038a256`. Spätere Änderungen dieses Arbeitsschritts
betreffen die Isolation einer Testumgebung und diese Betriebsdokumentation.
Der Arbeitsbranch bleibt `production/raspberry-release`.

## Installation und Betrieb

- Node 24.24.0, npm 11.21.3, Git, SQLite-CLI, Python und native Buildwerkzeuge installiert.
- Die Quellen wurden als Git-Bundle mit festem Commit übertragen; `npm ci` und
  Production Build liefen nativ auf ARM64 unter dem Benutzer `svog`.
- Anwendung und Releases liegen unter `/opt/svog-gastro`, Konfiguration unter
  `/etc/svog-gastro`, persistente Daten unter `/var/lib/svog-gastro` und lokale
  Sicherungen unter `/var/backups/svog-gastro`.
- `svog-gastro.service` läuft als `svog`; Release und Programmdateien sind root-eigen.
  Der lokale Backup-Timer und der Speicherwatchdog sind aktiviert und gestartet.
- Die Rootpartition ist per geschützter UUID-Konfiguration gebunden. Schreibschutz,
  `emergency_ro`, falsche Datenträger und zu wenig freier Speicher sperren den Betrieb.
- Synchronisation bleibt deaktiviert. journald ist auf 64 MiB beziehungsweise sieben
  Tage begrenzt. SSH, Firewall und Netzwerkkonfiguration wurden nicht geändert.

Mitglieder und Produkte wurden aus den lokal geprüften Excelquellen minimiert und
transaktional importiert. Die Wiederholung legte keine weiteren Datensätze an.
Preise entsprechen exakt den in ganze Cent umgerechneten Quellen; fehlende
Portionsgrößen bleiben leer. Persönliche Verwaltungskonten sind eingerichtet.
Es wurden keine produktiven Buchungen oder Zahlungen zu Testzwecken angelegt.
Quellen, Bestandsdetails und Zugangsdaten bleiben außerhalb von Git.

Individuelle zufällige Startpasswörter liegen ausschließlich auf dem Pi unter
`/etc/svog-gastro/initial-admin-credentials.json`, root:root **0600**. Nach der
Übergabe über das persönliche Konto ein eigenes Passwort setzen.

## Messungen und Prüfungen

| Prüfung | Lokaler Entwicklungsrechner | Raspberry Pi ARM64 |
| --- | --- | --- |
| Angular Production Build | erfolgreich, 18,262 s | erfolgreich, 14,852 s |
| Initiales JavaScript und CSS | 636,70 kB | 636,70 kB |
| Geschätzte initiale Transfergröße laut Angular CLI | 138,35 kB | 138,35 kB |
| Fach-, API-, Web-, Sync- und Betriebssuite | 85 bestanden | 85 bestanden |
| Synthetische HTTP-Browsertests | 9 bestanden | Zielbetrieb ergänzend live geprüft |
| Dokumentationsprüfung | 544 Funktionen, 34 Dateien, 0 Fehler | gleiche versionierte Quellen |
| Lokale Sicherung | bestehende Integrationsfälle erfolgreich | vollständiges Bündel geprüft |
| Isolierter Restore | bestehende Integrationsfälle erfolgreich | Integrität, Fremdschlüssel und logischer Datenbankhash identisch |

Die Buildzeiten stammen von unterschiedlichen Rechnern. Die bereits dokumentierten
CommonJS-Warnungen der bedarfsgeladenen PDF-Bibliothek bleiben bestehen.
Frontend, Corporate Design und Angular Application Builder wurden bei dieser
Servereinrichtung nicht verändert. Die ursprüngliche Vorher-/Nachher-Buildmessung
steht im [Performancebericht](../performance/angular-2026-12-14.md).

Die Liveabnahme erfolgte vom Entwicklungsrechner mit Edge gegen den Pi über das
lokale Netz. Beide persönlichen Konten wurden über die Oberfläche an- und abgemeldet.
Artikel und Centpreise wurden mit der privaten Importdatei abgeglichen; Diagramme
und Verwaltung waren bei blockierten externen Ressourcen verfügbar. Es gab keine
externen Ressourcenanforderungen, Browserkonsolenfehler oder unbehandelten
JavaScript-Fehler. Hochformat 768 × 1024 und Querformat 1280 × 800 hatten keinen
horizontalen Seitenüberlauf. Die öffentliche Auswahl war beim zweiten kalten
Browserlauf nach 592 ms sichtbar. Dieser Einzelwert beschreibt die Browseremulation
über LAN; eine Messung am tatsächlichen Vereinstablet steht noch aus.

Die Liveauslieferung bestätigt HTML-Revalidierung, unveränderlich gecachte Dateien
mit Inhaltshash, Brotli und `no-store` für API-Antworten. Nach allen Prüfungen waren
Healthcheck, Datenbank- und Uhrprüfung erfolgreich und keine systemd-Dienste fehlgeschlagen.

## Entscheidungen und Grenzen

- Der ausdrücklich akzeptierte Einzelkartenbetrieb verwendet stündliche lokale
  Sicherungen mit 48 Stunden Aufbewahrung. Ein unabhängiger Ausfallschutz fehlt;
  der Timer für ein zweites Medium bleibt deaktiviert. Ein Kartenausfall kann
  Anwendung und lokale Sicherungen gemeinsam betreffen.
- Die aktuellen Produktionspfade aus AGENTS.md ersetzen die früheren NVMe-Pfade.
  Die alte hostgebundene SMART-Ausnahme wird für den SD-Betrieb nicht benötigt.
- Die bestehenden lokalen Änderungen an AGENTS.md und die vorhandene BUILD.md
  wurden weder überschrieben noch in diese Commits aufgenommen. Der vorhandene
  Arbeitsbranch und Pull Request werden weiterverwendet.
- Eine unabhängige Quellcodereview fand keine blockierenden Fehler. Die dort noch
  offenen Remoteprüfungen wurden anschließend durch die Liveabnahme erledigt.

Beim ersten Setup erzeugte die restriktive root-Umask nicht öffentlich lesbare
npm-Programmdateien. Der Bootstrap verwendet für diese Installation nun Umask 022
und stellt Lesbarkeit/Ausführbarkeit der öffentlichen npm-Dateien sicher; der
Dienstbenutzer bestätigt npm 11.21.3. Konfiguration und Geheimnisse bleiben geschützt.
Ein nativer Test übernahm außerdem die Wartungsvariable `SVOG_SERVICE_STOPPED` aus
dem Installationsprozess. Der Testbestand setzt diesen Wert jetzt explizit auf 0;
die Gegenprobe unter geerbtem Wert 1 besteht. Die gesamte native Suite lief in
isolierter Umgebung erfolgreich, bevor Stammdaten und Konten eingerichtet wurden.

Für spätere Updates und Restore gelten die Abläufe der
[Betriebsanleitung](README.md). Die erfolgreiche lokale Restoreprobe ersetzt kein
unabhängiges Sicherungsmedium und keinen Neuaufbau auf einer zweiten Hardware.
