# Betrieb auf dem Raspberry Pi

Aktueller Betrieb seit 14.12.2026: frisches Raspberry Pi OS auf einer einzelnen microSD,
kein NVMe-Laufwerk. Christian hat den vorläufigen Verzicht auf ein unabhängiges
Sicherungsmedium ausdrücklich akzeptiert. Stündliche Sicherungen auf derselben Karte
helfen bei logischen Fehlern, schützen aber nicht vor einem Kartenausfall.

Die Rootpartition ist über eine root-eigene Datei `/etc/svog-gastro/storage.json`
mit Modus **0600** an UUID, ext4 und den SD-/NVMe-Modus gebunden. Dienststart und
Speicherwatchdog verlangen einen `rw`-Mount ohne `ro` oder `emergency_ro` sowie
mindestens 512 MiB freien Speicher. Bei einem tatsächlich verwendeten NVMe-Laufwerk
bleibt zusätzlich die SMART-Prüfung mit der konkreten host- und seriennummergebundenen
Ausnahme erhalten. Die frühere SSD-Ausnahme ist keine Freigabe für eine andere Karte.

## Voraussetzungen und erste Installation

Raspberry Pi OS 64 Bit, Linux ARM64, Node **24.24.0** unter `/usr/local/bin/node`, npm **11.21.3**, Git 2.47.3, sqlite3, curl, util-linux (`flock`, `findmnt`, `runuser`), coreutils, tar; bei NVMe zusätzlich `smartmontools`; für native Module bei fehlendem Prebuild außerdem Python 3, make und g++ (`build-essential`); für externe Sicherung restic 0.18. Für ein frisches System installiert `bootstrap-host.sh` die erforderlichen Pakete,
prüft das offizielle ARM64-Node-Archiv gegen dessen SHA256-Manifest, pinnt npm,
legt den Benutzer `svog` an und begrenzt das persistente Journal auf 64 MiB/7 Tage.
Root-UUID zuvor mit `findmnt -rn -M / -o UUID` rein lesend ermitteln.

```bash
sudo bash deploy/scripts/bootstrap-host.sh ERWARTETE_ROOT_UUID
```

`svog` besitzt keine sudo-Rechte; fertige Releases und Konfiguration bleiben root-eigen.
Kein Skript formatiert oder partitioniert Datenträger.

1. Rootquelle, UUID, Dateisystem und Mountoptionen prüfen. Keine alte UUID übernehmen.
2. Repository in ein separates Arbeitsverzeichnis klonen und den freigegebenen vollständigen Commit oder Tag ausdrücklich auswählen. Auf dem Zielsystem bauen; Windows-`node_modules` oder Windows-Builds nicht übernehmen. `install.sh` nutzt `git archive` des gewählten Commits und `npm ci` mit Lockfile, sodass lokale uncommittete Dateien ausgeschlossen bleiben.
3. `/opt/svog-gastro/app` ist nach Installation ein Symlink auf `/opt/svog-gastro/releases/<40-stelliger-Commit>`. Ein vorhandenes echtes Verzeichnis wird nicht überschrieben; Inhalt zuerst prüfen und außerhalb des Installationspfades sichern. Quellcheckout und `/opt/svog-gastro/releases` sind getrennt.

```bash
sudo bash deploy/scripts/install.sh /pfad/zum/checkout FULL_COMMIT_SHA ERWARTETE_ROOT_UUID --local-only-backup-accepted
# alternativ: refs/tags/v1.0.0 statt FULL_COMMIT_SHA
```

Der Installer erstellt `/etc/svog-gastro/svog.env` aus `deploy/config.example.env`, falls noch keine Konfiguration existiert. Berechtigungen: root:svog 0640; ausschließlich wörtliche, unquotierte `KEY=value` ohne Leerzeichen. Keine Shell-Auswertung. `SVOG_IDEMPOTENCY_KEY_FILE=/etc/svog-gastro/idempotency.key` verweist auf den verpflichtenden HMAC-Schlüssel. Der Installer erzeugt ihn nur, wenn er fehlt: 32 kryptographisch zufällige Bytes als 64 kleine Hexzeichen mit abschließendem Zeilenumbruch, root:svog 0640. Vorhandene gültige Schlüssel werden erhalten; ungültige Dateien oder Symlinks werden abgewiesen. Schlüssel niemals manuell schwächen, ausgeben, einchecken oder bei Updates rotieren.

Daten liegen unter `/var/lib/svog-gastro/{database,uploads,exports}`, lokale Sicherungen unter `/var/backups/svog-gastro`. Skripte und Units werden als root installiert. Der Build läuft als `svog`, die fertigen Releases gehören root:svog. Der Installer migriert die leere Datenbank und aktiviert Dienste für folgende Starts, startet sie aber noch nicht. Es gibt keine Beispieldaten oder Standardzugänge.

Erstes Vorstandskonto mit einem eigenen Passwort (mindestens zwölf Zeichen) anlegen; das Passwort erscheint weder in Prozessargumenten noch im Shell-Verlauf:

```bash
sudo -v
read -r -s -p 'Neues Vorstandspasswort: ' SVOG_NEW_PASSWORD; printf '\n'
printf '%s' "$SVOG_NEW_PASSWORD" | sudo -u svog env \
  SVOG_DATABASE=/var/lib/svog-gastro/database/svog.db \
  /usr/local/bin/node /opt/svog-gastro/app/apps/api/dist/cli.js create-admin \
  --username vorstand --display-name Vorstand --role board --password-stdin
unset SVOG_NEW_PASSWORD
sudo systemctl start svog-gastro.service svog-gastro-backup-local.timer svog-gastro-storage-monitor.timer
sudo /opt/svog-gastro/scripts/healthcheck.sh
```

Die lokale Website ist unter `http://PI-ADRESSE:8080` erreichbar. Der Betreiber hat HTTP im vertrauenswürdigen Vereinsnetz ausdrücklich gewählt. Netz nicht ins Internet weiterleiten; ausgehende Berichtsübertragung ist ausschließlich über HTTPS vorgesehen. Der Server lauscht auf `0.0.0.0:8080`; Internet ist für Start und lokale Buchung nicht erforderlich. Alle Schriftdateien und UI-Ressourcen liefert der lokale Build.

## Sicherungsrhythmus und optionales unabhängiges Medium

Im aktuellen Einzelkartenbetrieb bleibt der zusätzliche SD-Timer deaktiviert und `SVOG_BACKUP_MODE=local-only`. Die Systemkarte darf nicht als unabhängiges Ziel eingetragen werden. Die folgende frühere NVMe-Konfiguration gilt ausschließlich für ein tatsächlich zusätzliches, geprüftes Medium; dessen Identität muss vor einer Aktivierung in der versionierten Konfiguration angepasst werden. Das historische Ziel war ext4 mit UUID `8f671b75-fe88-46a8-94dc-9fe751a9ef45`, Mountpunkt `/mnt/svog-backup`, root:svog 0750. Unterverzeichnisse `database`, `uploads`, `exports` gehören svog:svog 0750. Ein vorhandener fstab-Eintrag kann beispielsweise so aussehen:

```text
UUID=8f671b75-fe88-46a8-94dc-9fe751a9ef45 /mnt/svog-backup ext4 defaults,nofail,nodev,nosuid,noexec 0 2
```

Vor Änderungen bestehende Einträge prüfen; nichts doppelt eintragen. Das Skript kontrolliert den tatsächlichen Mountpunkt mit `mountpoint` und `findmnt -M`, UUID und Dateisystem. Bei fehlender/falscher SD endet die Sicherung mit Fehler, bevor Daten unter dem Mountpunkt geschrieben werden. Ein leeres Verzeichnis auf der NVMe wird nie als Ersatzmedium verwendet. Nicht manuell formatieren.

`svog-gastro-backup-local.timer` sichert stündlich mit 48 Stunden Aufbewahrung. Nur bei separat eingerichtetem Medium und `SVOG_BACKUP_MODE=separate-sd` wird `svog-gastro-backup-sd.timer` zusätzlich täglich mit 30 Tagen Aufbewahrung aktiviert. Beide Timer verwenden `Persistent=true`, um nach dem Einschalten einen verpassten Termin nachzuholen. Gleichzeitige Wartung wird durch `flock` abgewiesen und im Journal sichtbar. Eine abgewiesene SD-Sicherung am selben Zeitpunkt manuell wiederholen. Aufbewahrung wird nur nach erfolgreicher Sicherung bereinigt, nicht beim Start eines fehlgeschlagenen Laufs.

```bash
sudo /opt/svog-gastro/scripts/backup.sh local
sudo /opt/svog-gastro/scripts/backup.sh sd # nur bei eingerichtetem unabhängigen Medium
systemctl list-timers 'svog-*'
journalctl -u svog-gastro-backup-sd.service --since today
```

Jede Sicherung stoppt den Dienst kurz und prüft das erfolgreiche Stoppen. Dadurch gehören Datenbank, Uploads und Konfiguration zum selben Stand; Benutzer sehen währenddessen einen Verbindungsfehler und müssen ihre unveränderte Anfrage wiederholen. Die CLI erstellt die SQLite-Sicherung über die Backup-API. Das Skript prüft SHA256, `PRAGMA integrity_check` und `foreign_key_check`, startet den zuvor aktiven Dienst wieder und kopiert erst den fertigen Stand auf SD. SD-Transfers verwenden ein `.partial-*`-Verzeichnis und eine abschließende Umbenennung. Unterbrochene `.partial-*`-Verzeichnisse prüfen und bei Bedarf gezielt entfernen. Komplettbündel liegen auf SD unter `database/backups/backup-*`; Uploads, `config/svog.env` und **`config/idempotency.key`** müssen mit ihren Prüfsummen enthalten sein. Fehlender oder veränderter Schlüssel macht das Bündel ungültig. Update behält den Schlüssel, Restore stellt den zum Datenstand gehörenden Schlüssel als root:svog 0640 wieder her.

Der geheime HMAC-Schlüssel verhindert, dass aus einer allein kopierten Datenbank die nur vierstelligen PINs über Idempotenz-Prüfwerte billig ausprobiert werden können. Ein vollständiges Sicherungsbündel enthält absichtlich auch diesen Schlüssel und muss entsprechend geschützt werden. Lokale NVMe-/SD-Kopien sind nicht verschlüsselt: Zugriff auf Gerät und Medien beschränken. Externe Bündel ausschließlich verschlüsselt mit restic übertragen und aufbewahren. Für Restore Datenbank und Schlüssel zusammen aufbewahren; ein neuer zufälliger Schlüssel ist kein Ersatz für den zum Backup gehörenden Schlüssel.

## Verschlüsselte externe Kopie

Sicherungen auf der Systemkarte schützen nicht vor deren Ausfall; auch eine zweite Karte im Pi schützt nicht vor Verlust des ganzen Geräts. Für ein unabhängiges Ziel restic konfigurieren; keine Zugangsdaten einchecken. Restic verschlüsselt Repository-Inhalte. Beispiel `/etc/svog-gastro/restic.env`, root:root **0600**, ohne Shell-Quoting:

```text
RESTIC_REPOSITORY=sftp:backuphost:/backups/svog
RESTIC_PASSWORD_FILE=/etc/svog-gastro/restic-password
```

Passwortdatei ebenfalls root:root 0600; Schlüssel getrennt vom Pi verwahren. Für SFTP einen eingeschränkten separaten Backup-Schlüssel und geprüften Host-Key verwenden. Alternativ ein authentifiziertes HTTPS-Rest-Repository konfigurieren. Das Repository einmal mit `sudo restic -r ZIEL --password-file /etc/svog-gastro/restic-password init` initialisieren. Vor dem Abschalten nach einem Vereinstag:

```bash
sudo /opt/svog-gastro/scripts/backup.sh external
```

Der Lauf erstellt ein neues lokales Bündel, überträgt es verschlüsselt und führt `restic check` aus. Externe Aufbewahrung (`restic forget --keep-daily 30 --keep-monthly 12 --prune`) ist eine bewusste separate Betreiberaktion. Zugangsdaten für diese Kommandos explizit übergeben; die Beispieldatei ist kein Shellskript. Fehler sind im Exitcode sichtbar. Ein Hotspot-Ausfall beeinflusst die lokale Erfassung nicht. Wiederherstellung vom externen Repository regelmäßig auf einem Ersatzgerät proben.

## Update und Wiederherstellung

```bash
sudo /opt/svog-gastro/scripts/update.sh /pfad/zum/checkout FULL_COMMIT_SHA
sudo /opt/svog-gastro/scripts/restore.sh /pfad/zum/backup-buendel
```

Updates bauen einen neuen, bislang nicht installierten Commit separat auf dem Pi. Vor Änderung von Code oder Schema wird der Dienst gestoppt und ein geprüftes vollständiges Bündel erzeugt. Nach Migration startet die neue Version zunächst ausschließlich auf Loopback für den Healthcheck. Bei Fehler wird vor Freigabe für LAN-Zugriffe die alte Version mitsamt alter Datenbank wiederhergestellt. Erst danach wird die neue Version im LAN gestartet. Ein Fehler nach diesem Zeitpunkt löst keinen automatischen Datenrollback aus, weil bereits neue Buchungen vorliegen könnten. Dienst stoppen, Journal prüfen und eine bewusste Wiederherstellungsentscheidung treffen. Skripte und Units werden bei Updates nicht ungeprüft überschrieben; Änderungen dieser Betriebsdateien aus dem neuen Release separat prüfen und als root installieren, anschließend `systemctl daemon-reload` ausführen.

Restore kopiert den gewählten Stand zunächst in ein root-eigenes `.restore-*`-Arbeitsverzeichnis, prüft alle Prüfsummen, verbietet Symlinks und Pfadtraversal im Manifest, prüft SQLite inklusive Fremdschlüssel **vor dem Stoppen** und verlangt das exakte Release aus `metadata.json` unter `/opt/svog-gastro/releases`. Fehlendes Release vorher bauen/bereitstellen; niemals mit einer beliebigen neueren Version mischen. Die Konfiguration wird auf feste Produktionspfade geprüft. Nach dem Stoppen wird der aktuelle Datenstand als `*-prerestore-*` behalten. Die CLI ersetzt DB und Uploads, das Root-Skript die Konfiguration. Bei Restore-Fehler bleibt der Dienst gestoppt; Arbeitsverzeichnis und Probe-Konfiguration unter `/run/systemd/system/svog-gastro.service.d/probe.conf` zunächst zur Diagnose behalten. Nach einer bewussten manuellen Wiederherstellung gegebenenfalls Probe-Datei und `/run/svog-probe.env` entfernen, dann `systemctl daemon-reload` und neu starten. Erfolgreicher Restore entfernt sein Arbeitsverzeichnis. Automatische Aufbewahrung bereinigt lokale Altstände nach 48 Stunden; vor längerer Untersuchung das Vorher-Bündel unabhängig kopieren.

Nach Restore Kontensummen/Berichte vergleichen, Anmeldung, eine Testbuchung auf einem Testsystem, Gegenbuchung und Beleg prüfen. Die Originaldaten nicht für eine Schreibprobe verwenden. Bei SMART-Fehler bleibt ein Dienststart auch nach Restore blockiert: auf einem gesunden Ersatzlaufwerk wiederherstellen.

## Nachweise und Freigabe

Entwicklung: `npm ci`, `npm run build`, `npm test`; Browserprüfung siehe Haupt-README. Betriebsskripte: `node --test deploy/tests/operations.test.mjs` (Bash erforderlich); optional `shellcheck deploy/scripts/*.sh`. Die Tests prüfen Bash-Syntax, fehlende/falsche SD-Mounts, exakte UUID/ext4, Konfigurationspfade, wörtliche Werte, SMART-Sperren und fehlgeschlagenen Dienststopp ohne echte Datenträger oder systemd zu verändern. CI unter Linux ersetzt keinen Raspberry-Test.

Vor Produktivfreigabe auf gesundem Linux ARM64: Offline-Kaltstart, Neustart nach unterbrochener Anfrage, wiederholte Buchung mit gleicher Vorgangs-ID, Monatswechsel/Teilzahlung, unberechtigte Zugriffe, entfernte SD, fehlgeschlagene Migration, Restore eines verschlüsselten externen Backups und Vergleich der Kontensummen prüfen. Backup/Restore-CLI nutzt native SQLite-Bindings; Windows-Erfolg beweist deren Linux-ARM64-Kompatibilität nicht. `systemctl status svog`, `journalctl -u svog-gastro.service`, freier Speicher und tägliche Backup-Ergebnisse gehören zur laufenden Kontrolle. Keine Passwörter oder vollständigen Vereinsdatensätze in Diagnoseausgaben veröffentlichen.

## Optionale Onlineberichte

Die Software enthält einen HTTPS-Publisher und einen getrennten Berichtsreceiver. Ohne vollständige Konfiguration bleibt der Publisher deaktiviert; ein externer Dienst wird durch die Pi-Installation weder eingerichtet noch veröffentlicht. Lokaler HTTP-Betrieb und lokale Buchungen funktionieren weiterhin ohne Internet.

Auf dem Pi stehen Snapshots und Zustellbestätigung unter **`/var/lib/svog-gastro/exports/reports`**, svog:svog 0750. `SVOG_SYNC_DIRECTORY` ist in Beispielkonfiguration und systemd auf diesen Pfad gesetzt; im unveränderlichen Release-Verzeichnis werden keine Berichte geschrieben. Zur Freischaltung in `/etc/svog-gastro/svog.env` alle vier Werte gemeinsam setzen:

```text
SVOG_SYNC_URL=https://berichte.example.org/api/v1/sync/ingest
SVOG_SYNC_TOKEN=<eigenstaendiger-zufaelliger-Token-mindestens-32-Zeichen>
SVOG_SYNC_SOURCE_ID=svog-kaufungen
SVOG_SYNC_SECRET=<eigener-zufaelliger-Pseudonymisierungsschluessel-mindestens-32-Zeichen>
```

Platzhalter durch eigenständige kryptographisch zufällige Werte ersetzen und die Datei root:svog 0640 schützen. Token, Pseudonymisierungsschlüssel und Idempotenzschlüssel nicht wiederverwenden. Der Parser akzeptiert ausschließlich HTTPS ohne URL-Zugangsdaten oder Fragment; Quellkennungen bestehen aus 1–64 Buchstaben, Ziffern, `_` oder `-`. Unvollständige Einstellungen, kurze Secrets und andere Snapshotpfade werden abgewiesen. Zur Deaktivierung alle vier Freischaltungswerte entfernen und den Dienst neu starten; das feste Verzeichnis darf konfiguriert bleiben. Bestehende Snapshotdateien bewusst aufbewahren. Der Publisher versucht bei aktivierter Konfiguration alle fünf Minuten erneut zu übertragen. Fehler erhalten den letzten gültigen Stand und werden vom lokalen Buchungsvorgang getrennt behandelt.

Die Übertragung enthält pseudonymisierte Personenkennungen und Bezeichnungen wie „Person 001“, Artikel, Buchungen und Zahlungen für Berichte. Namen, Mitgliedsnummern, PINs, Profilbilder, Verwaltungsakteure und Freitextnotizen werden nicht übertragen. Zeitpunkte und Beträge bleiben enthalten; Pseudonymisierung macht den Bericht nicht zu anonymen Daten. Token schützt die Annahme der Snapshots; der Pseudonymisierungsschlüssel bleibt ausschließlich auf dem Pi und in dessen geschützten Sicherungen.

### Getrennte Online-Instanz

Die Online-Instanz verwendet denselben geprüften Build, aber einen eigenen Prozess, Dienstbenutzer, eine eigene Authentifizierungsdatenbank und eigene Konfiguration. **Keine produktive Vereinsdatenbank oder Uploads auf den Online-Server kopieren.** Die native Pi-Installation und ihre SMART-/Backupskripte sind keine Installationsanleitung für diesen Server. Für dessen Betreiber gelten mindestens diese Einstellungen (Beispielpfade an dessen getrennte Verzeichnisstruktur anpassen):

```text
NODE_ENV=production
SVOG_MODE=reports
SVOG_HOST=127.0.0.1
SVOG_PORT=8081
SVOG_SECURE_COOKIES=1
SVOG_TRUST_PROXY=loopback
SVOG_DATABASE=/var/lib/svog-gastro-reports/database/auth.db
SVOG_WEB_ROOT=/srv/svog-reports/app/apps/web/dist/verein/browser
SVOG_IDEMPOTENCY_KEY_FILE=/etc/svog-gastro-reports/idempotency.key
SVOG_SYNC_DIRECTORY=/var/lib/svog-gastro-reports/snapshots
SVOG_SYNC_SOURCE_ID=svog-kaufungen
SVOG_SYNC_TOKEN=<derselbe-Uebertragungstoken-wie-auf-dem-Pi>
```

Die Online-Konfiguration gehört in eine **separate** geschützte EnvironmentFile und wird nicht vom auf `local` begrenzten Pi-Parser gelesen. `SVOG_SYNC_URL` und `SVOG_SYNC_SECRET` werden auf dem Receiver nicht benötigt. Eigenen zufälligen Idempotenzschlüssel mit 64 kleinen Hexzeichen und abschließendem Zeilenumbruch verwenden; nur dessen Dienstbenutzer erhält Leserechte. Snapshotverzeichnis ausschließlich diesem Prozess schreibbar bereitstellen. Keine mehrere schreibende Instanzen auf demselben Snapshotverzeichnis starten.

Ein Reverseproxy auf **demselben Server** nimmt öffentliches HTTPS mit gültigem Zertifikat an und leitet ausschließlich intern an `127.0.0.1:8081` weiter. Er setzt `X-Forwarded-Proto: https`, erhält den ursprünglichen Host und überschreibt vertrauenswürdig die Forwarded-Header. Der Node-Port wird nicht öffentlich geöffnet. Die Anwendung vertraut nur Loopback als Proxy und erzwingt im produktiven `reports`-Modus Secure-Cookies sowie diese Proxy-Konfiguration. Der Pi braucht weiterhin keinen lokalen TLS-Proxy.

Berichtsbenutzer individuell über die CLI mit `create-admin --role viewer --password-stdin` und eigenem Passwort anlegen; dabei `SVOG_DATABASE` und `SVOG_IDEMPOTENCY_KEY_FILE` ausdrücklich auf die getrennten Online-Pfade setzen und die CLI als dessen Dienstbenutzer ausführen. Anmeldung und Cookies werden über HTTPS geprüft. Es gibt keine Standardzugänge. Der Onlinebereich zeigt ausschließlich den freigegebenen Berichtsstand nach Anmeldung; Buchungen, Zahlungen und Stammdatenänderungen bleiben gesperrt. Die technische Annahmeroute `/api/v1/sync/ingest` erfordert den Bearer-Token und die festgelegte Quelle, nicht das Benutzerpasswort. Vor Freischaltung HTTPS, falschen Token, falsche Quelle, nicht angemeldeten Zugriff, verbotene Schreibaktionen und den sichtbaren Datenstand prüfen.

### Sicherung und Wiederanlauf der Synchronisation

`reports-outbox.json` und `reports-delivery.json` gehören zum lokalen Datenstand; die API-CLI nimmt das vollständige Snapshotverzeichnis als `reports/` mit Prüfsummen und `reportsIncluded: true` in das Sicherungsbündel auf. Der Dienst muss vor dieser kohärenten Sicherung gestoppt sein. Restore ersetzt Berichtsstand, Datenbank und Uploads gemeinsam. Alte Bündel ohne diesen Nachweis werden abgewiesen. Auf dem Online-Server den zuletzt angenommenen Snapshot und dessen Quellkonfiguration unabhängig verschlüsselt sichern.

Ein auf einen älteren Zeitpunkt zurückgesetzter Pi kann eine Sequenz anbieten, die der Receiver bereits kennt. Bei abweichendem Inhalt weist dieser sie mit 409 zurück und behält seinen letzten gültigen Stand. **Sequenznummern nicht automatisch überspringen, alte Outbox nicht automatisch quittieren, Empfängerstand nicht löschen und Quellkennung oder Pseudonymisierungsschlüssel nicht rotieren.** Ein Restore ist keine automatische Freigabe zur Überschreibung neuerer Onlineberichte.

Eine bewusste Wiederveröffentlichung nach diesem Konflikt erfordert folgende Wartungsarbeit durch den Betreiber:

1. Publisher auf dem Pi **und** separaten Receiver-Dienst stoppen und den erfolgreichen Stopp prüfen. Pi-Datenbank, Konfiguration/Secrets, `reports-outbox.json`, `reports-delivery.json` sowie `reports-current.json` des Empfängers mit Berechtigungen unabhängig sichern. Auf beiden Systemen bleiben Originalstände erhalten.
2. Fachlich ausdrücklich bestätigen, dass der wiederhergestellte Pi-Datenstand maßgeblich sein soll; Kontensummen und relevante Berichte vorher mit den Sicherungen vergleichen. Dies kann einen neueren Onlinebericht durch einen fachlich älteren Datenbestand ersetzen und muss dokumentiert werden.
3. Die Empfängerdatei `reports-current.json` über einen authentifizierten Administrationsweg direkt vom gestoppten Receiver übernehmen, etwa über SSH/SFTP mit geprüftem Host-Key. Datei offline mit `parseReportSnapshot` prüfen, dieselbe bestehende `sourceId` verlangen und die letzte angenommene Sequenz **N** daraus lesen. N muss eine positive sichere Ganzzahl kleiner als `Number.MAX_SAFE_INTEGER` sein. Einen vom Browser geratenen Wert oder die alte lokale Quittung nicht als Empfängernachweis verwenden.
4. Aus der geprüften **wiederhergestellten Datenbank**, nicht aus der alten Outbox, den aktuellen `State` laden. Die neue Sequenz **M** ist `max(N, lokaleOutboxSequenz, lokaleQuittungsSequenz) + 1`; alle verwendeten Sequenzen müssen sichere Ganzzahlen sein, und M darf nicht überlaufen. Mit `createReportSnapshot(state, {sourceId: bestehendeSourceId, sequence: M, secret: bestehendesSecret})` einen neuen vollständigen Snapshot erzeugen. Das vorhandene Secret aus der geschützten Konfiguration lesen; weder ausgeben noch im Befehl als Literal übergeben. Neue Outbox zunächst separat speichern, prüfen und atomar einsetzen. Die alte Outbox im Wartungsbackup behalten.
5. Die lokale `reports-delivery.json` atomar auf `{ "sequence": N, "lastSuccess": null }` setzen. Das hält ausschließlich die offline bestätigte Empfängersequenz fest; weder M noch etwaige Zwischenwerte werden dadurch als zugestellt behandelt. Beide Dateien nur dem lokalen Dienstbenutzer zugänglich machen. Der Receiver behält seine vorhandene `reports-current.json` unverändert bei N.
6. Receiver zuerst starten und prüfen, dann Pi-Publisher starten und die neue Veröffentlichung kontrolliert auslösen. Erst die bestätigte Annahme von M darf die normale Zustellquittung vorziehen. Sichtbaren Datenstand und Berichts-/Kontensummen erneut vergleichen und danach die Onlineansicht freigeben. Bei erneutem 409 beide Dienste stoppen und den Konflikt untersuchen; keine weitere Zahl ausprobieren.

Diese seltene Reparatur ist kein automatisch ausgeführter Teil des Restore. Nach den ausdrücklichen Prüfungen in Schritten 1–3 führt der kontrollierte Pi-Helfer die lokale Vorbereitung aus:

```bash
sudo /opt/svog-gastro/scripts/resync-reports.sh /geschuetzter/pfad/reports-current.json \
  --receiver-stopped --confirm-authoritative-state
```

Die beiden Flags bestätigen eine tatsächliche Betreiberentscheidung; der Helfer kann den separaten Receiver nicht selbst prüfen oder stoppen. Er sperrt parallele Wartung, stoppt und prüft den Pi-Dienst, sichert den kompletten lokalen Stand und ruft `resync --receiver-snapshot DATEI --receiver-stopped --confirm-authoritative-state` der CLI auf. Quelle und Secret gelangen nur über die geschützte Umgebung zum Prozess. Die CLI erzeugt den Snapshot aus der Datenbank, hält die Empfängerquittung bei N, ersetzt das Berichtsverzeichnis gemeinsam und erhält den vorigen Stand unter `reports.before-resync-*`. Sie sendet nichts ins Netz. Der Helfer lässt den Pi anschließend absichtlich **gestoppt**, damit Schritt 6 kontrolliert durchgeführt werden kann. Bei Fehler bleibt er ebenfalls gestoppt; Diagnose und zusätzliche Sicherungen zuerst prüfen. Bei einem bestehenden Pi die neuen geprüften Betriebsdateien vor Nutzung dieses Helfers als root installieren; ein App-Update überschreibt Skripte und Units nicht automatisch.

## Monatsabschluss und Belegkorrekturen

Nur tatsächlich erhaltene Zahlungen erfassen und das richtige Zahlungsdatum sowie bar/Überweisung wählen. Der Monatsbeleg zeigt Barzahlungen und tatsächlich eingegangene Banküberweisungen nach ihrem Zahlungsmonat getrennt, einschließlich Ausgleich alter Forderungen. Die Gesamteinnahmen ergeben sich aus Bar- und Bankeingängen; Überweisungen erhöhen die Bargeldsumme nicht. Eine ausgestellte Rechnung allein wird nicht als Zahlungseingang gezählt. Ansicht und erste PDF-Seite zeigen alle drei Summen.

Den endgültigen PDF-Beleg zur Buchung außerhalb der Anwendung archivieren und mit dem Buchungsstempel versehen. Der Export ist eine Berechnung aus dem aktuellen Datenstand, kein unveränderliches Belegarchiv. Spätere Korrekturen können einen erneut erzeugten Beleg verändern; Originalbeleg aufbewahren und die Korrektur nachvollziehbar zuordnen.

Eine Zahlungsstornierung korrigiert eine falsch erfasste Zahlung und verlangt einen Grund; sie bildet keine tatsächliche Bargeldrückzahlung ab. Verzehrkorrekturen bleiben als referenzierte Gegenbuchung im Korrekturmonat sichtbar und ändern den ursprünglichen Umsatzmonat nicht.

## Ausdrücklich genehmigte SSD-Ausnahme

Nur nach ausdrücklicher Betreiberfreigabe darf root die Datei `/etc/svog-gastro/storage-approval.json` als reguläre Datei mit Modus 0600 anlegen. Sie enthält `version:1`, `authorized:true`, `approvedBy`, `approvedOn` (YYYY-MM-DD), `hostname`, `device` (`/dev/nvme0`), `serialNumber`, `modelNumber`, `criticalWarning:1`, `minimumAvailableSpare`, `availableSpareThreshold` und `maximumMediaErrors`. Die echte Seriennummer und die Freigabedatei bleiben außerhalb von Git. Ein globaler Abschaltschalter existiert nicht.

Die Freigabe lässt ausschließlich die bekannte Low-Spare-Warnung und deren dokumentierte Baseline zu. Ein anderer Host, ein anderes Laufwerk, sinkende Reserve, neue Warnbits, steigende Medienfehler oder Fehler beim SMART-Auslesen blockieren den Start weiterhin. Der Dienst protokolliert die aktive Ausnahme ausdrücklich. Der root-eigene Watchdog `svog-gastro-storage-monitor.timer` prüft alle fünf Minuten und stoppt die Anwendung bei fehlgeschlagener Prüfung; ein automatischer Wiederanlauf nach einem solchen Stopp erfolgt nicht.

Auf dem ausdrücklich freigegebenen Gerät wird die SD-Sicherung zusätzlich stündlich, um Minute 10, ausgeführt. Die lokale Sicherung bleibt stündlich. Das gerätespezifische Timer-Drop-in liegt unter `/etc/systemd/system/svog-gastro-backup-sd.timer.d/`; die reguläre SD-Standardkonfiguration anderer Geräte bleibt täglich. Beim Laufwerkstausch Freigabe entfernen und die regulären SMART-Prüfungen bestehen lassen.

## Initialer Stammdatenimport

Die private JSON-Datei enthält ausschließlich `members` (`first`, `last`, `memberNumber`)
und `articles` (`name`, `size`, `category`, `price`, `art`). `price` ist eine ganze Zahl
in Eurocent. Nicht vorhandene Portionsgrößen bleiben leer; es werden keine Mengen,
Buchungen oder Zahlungen aus einer Formularvorlage importiert. Die fachlichen
Anzeigenamen und Preise werden aus der geprüften Excelquelle übernommen.

Bei gestopptem Dienst zuerst ein konsistentes Sicherungsbündel erstellen, dann über
`app_cli import-initial --input /geschützter/pfad/initial-data.json` importieren
(`common.sh` als root laden, `load_config`, `pause_service`). Die Datei muss für
`svog` lesbar sein und außerhalb von Git liegen. Identische Wiederholungen ändern
nichts; widersprüchliche Daten brechen die ganze Transaktion ab. Bestehende PINs,
Preise und historische Buchungen werden nicht verändert. Initiale Mitglieds-PINs
entsprechen den letzten vier Ziffern der Mitgliedsnummer gemäß bestehender Fachregel.
Nach Prüfung die private Übertragungsdatei entfernen und Dienste wieder starten.

Persönliche Startpasswörter werden zufällig pro Konto erzeugt und ausschließlich
in einer root-geschützten Datei außerhalb des Repositorys übergeben. Weder Passwörter
noch produktive Stammdaten gehören in Betriebsprotokolle oder öffentliche Commits.

### Rechnungs-PDFs im getrennten Testsystem (20.12.2026)

Rechnungen werden auf Betreiberwunsch ohne Wasserzeichen gedruckt. Bestehende Testrechnungen können bei gestopptem Testdienst einmalig aus ihren archivierten Snapshots neu gerendert werden:

```bash
node "$(readlink -f /opt/svog-gastro/app)/apps/api/dist/refresh-test-invoices.js" \
  --test --database /var/lib/svog-gastro-test/database/svog.db \
  --backup-directory /var/backups/svog-gastro
```

Den tatsächlichen Testdatenbankpfad aus `/etc/svog-gastro/test.env` verwenden. Das Backupverzeichnis muss bereits existieren und geschützt sein. Der Helfer akzeptiert nur einen bestehenden Datenbankpfad innerhalb `svog-gastro-test` und ausschließlich Snapshots mit `testEnvironment:true`. Er sichert und prüft die ursprüngliche Datenbank, ersetzt die PDFs gemeinsam in einer Transaktion und ergänzt Audit-Ereignisse. Nummern, Snapshots, Rechnungsansprüche und Zahlungen bleiben erhalten. Produktionsrechnungen werden nicht verändert. Diese bewusste Testkorrektur ist kein normaler Bestandteil späterer Rechnungsdownloads.

Ein Deployment nicht committeter Änderungen verwendet ein separat gebautes Quellarchiv. Dessen SHA256 sowie der zugrunde liegende Git-Commit werden im Release dokumentiert; es wird kein Git-Commit oder Push ausgelöst. Beide vorhandenen Dienste verwenden denselben geprüften Releasepfad und ihre bisherigen getrennten Konfigurationsdateien (Produktion 8080, Test 8081). Vor dem Umschalten werden beide Dienste gestoppt und beide Datenbestände gesichert. Das vorherige Release bleibt als Rückfallmöglichkeit erhalten. Eine Rücknahme nach erneuter Freigabe für Buchungen darf die zwischenzeitlichen Finanzdaten nicht überschreiben.

### Mitglieder und Gäste logisch löschen

Die Löschaktion steht in den Mitglieder- und Gästelisten zur Verfügung. Nur bei exakt ausgeglichenem Konto ist sie bedienbar; der Server prüft unmittelbar vor dem Speichern zusätzlich alle Rechnungsforderungen. Erst alle Verzehrforderungen und tatsächlichen Zahlungen vollständig verbuchen. Historische Buchungen, Zahlungen und Rechnungen bleiben erhalten, die Person verschwindet aus der aktiven Auswahl. Bereits angemeldete persönliche Kontositzungen werden beendet. Die Mitgliedsnummer bleibt für die historische Person reserviert.

Vor Deployment der Migration `0004_person_soft_delete.sql` konsistente Sicherungen der getrennten Produktiv- und Testdatenbanken erstellen. Beide Dienste vor Migration und Releasewechsel stoppen; alte Datenstände nicht mit neuem Code vermischen. Die Migration ergänzt lediglich die Löschkennzeichnung mit Standardwert 0; sie löscht keine Datensätze. Bei einer erforderlichen Schema-Rücknahme gehören vorheriger Code und gesicherter Datenstand zusammen. Nach neuer LAN-Freigabe keine automatische Wiederherstellung älterer Finanzdaten durchführen.
