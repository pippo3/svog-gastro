# SD-Neuinstallation SVOG Gastro

## Auftrag und Entscheidungen

Christian hat die native Neuinstallation auf dem frisch installierten Raspberry Pi OS
64 Bit mit ausschließlich einer microSD freigegeben. Ein unabhängiges Sicherungsziel
ist derzeit nicht verfügbar; dieses Risiko hat er ausdrücklich akzeptiert. Stündliche
lokale Sicherungen auf derselben Karte bleiben für logische Wiederherstellungen erhalten.
Es werden keine alten Produktionsdatenbanken wiederhergestellt.

Verbindlich sind die aktuellen Pfade aus AGENTS.md: `/opt/svog-gastro`,
`/etc/svog-gastro`, `/var/lib/svog-gastro`, `/var/backups/svog-gastro`;
der Hauptdienst heißt `svog-gastro.service` und läuft als unprivilegierter Benutzer `svog`.
Die ungesicherten Änderungen an AGENTS.md und die vorhandene BUILD.md bleiben unangetastet.

## Ansatz

Die bestehenden Release-, Update-, SQLite-Sicherungs- und Restorewerkzeuge werden
angepasst. Ein festes Release wird auf dem Pi unter Node 24.24.0 und npm 11.21.3
gebaut; Windows-Abhängigkeiten werden nicht übertragen. Angular-Builder und Fachlogik
bleiben erhalten. Die fehlenden Dateien REQUIREMENTS.md und DEPLOYMENT.md werden
nicht als zusätzliche Freigabevoraussetzung behandelt; Architektur und Betriebsanleitung
werden mit dem implementierten SD-Modell aktualisiert.

Eine root-geschützte Speicher-Konfiguration bindet den Betrieb an UUID, ext4 und
SD-/NVMe-Betriebsart der Rootpartition. Schreibschutz und `emergency_ro` sperren
Installation und Dienststart; der Watchdog stoppt dann die Anwendung. Bei NVMe bleibt
die bisherige SMART-/Ausnahmenprüfung zusätzlich erhalten. Ein externer Backup-Timer
wird im bewusst bestätigten Betrieb ohne zweites Medium nicht aktiviert.

Alternative wäre eine Neuimplementierung des Deployments; sie würde die vorhandenen
Rollback- und Restoreprüfungen verlieren. Ein erneuter NVMe-Betrieb widerspricht der
ausdrücklichen Hardwareentscheidung. Daher wird der vorhandene native Ablauf erweitert.

## Einrichtung und Daten

Installiert werden Git, SQLite-CLI, Download-/Archivwerkzeuge, Python und C++-Buildmittel
sowie die festgeschriebenen Node-/npm-Versionen. Journald erhält begrenzte Aufbewahrung.
SSH-Konfiguration, Firewall und Netzwerk werden nicht verändert; es werden keine
pauschalen sudo-Berechtigungen eingerichtet.

Persönliche Verwaltungskonten werden aus privaten Initialisierungsdaten erstellt.
Zufällige individuelle Startpasswörter bleiben außerhalb des Repositorys in einer
root-geschützten Datei. Mitglieder und Produkte werden aus geprüften Quelldaten
transaktional und ohne Buchungen oder Zahlungen importiert. Preise sind ganze Cent.
Reale Quelldaten, Datenbanken, Sicherungen und Geheimnisse gelangen nicht in Git.

## Abnahme

Tests prüfen Root-UUID, Datenträgermodus, `ro`/`emergency_ro`, unveränderte NVMe-Sperren,
Backup-/Restoreverhalten, Pfade, Rechte und Dienste. Danach folgen Build und native
Tests auf dem Pi, Gesundheitsprüfung, lokale Sicherung samt Restoreprobe in einem
isolierten Ziel sowie Browserprüfungen von Anmeldung, Produktbestand und Offline-
Ressourcen. Schreibproben erfolgen ausschließlich mit synthetischen Testdaten.
