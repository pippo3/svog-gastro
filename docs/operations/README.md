# Betrieb auf dem Raspberry Pi

Diese Anleitung führt keine Arbeiten auf dem Pi aus. Vor einem produktiven Start muss die vorhandene NVMe ersetzt werden: gemeldet wurden **SMART FAILED**, verfügbare Reserve **5 %** bei Schwelle **10 %** und **2 Medienfehler**. Installation, Update und jeder Dienststart prüfen SMART und verweigern den Betrieb bei kritischem Befund. Es gibt keinen produktiven Umgehungsschalter. Daten vor dem Austausch extern sichern; das neue Laufwerk und die Wiederherstellung auf einem Ersatzgerät prüfen.

## Voraussetzungen und erste Installation

Raspberry Pi OS 64 Bit, Linux ARM64, Node **24.24.0** unter `/usr/local/bin/node`, npm **11.21.3**, Git 2.47.3, sqlite3, curl, util-linux (`flock`, `findmnt`, `runuser`), coreutils, tar, `smartmontools`; für externe Sicherung restic 0.18. Die bereits vorbereiteten Benutzer und Verzeichnisse werden weiterverwendet. `svog` braucht ein beschreibbares Home für den npm-Cache. Der Benutzer darf weder sudo noch Schreibrechte an `/opt/svog/app`, Releases, Skripten oder Konfiguration erhalten.

1. Neues gesundes NVMe-Laufwerk einbauen und Boot/Root-Dateisystem prüfen. `sudo smartctl -a /dev/nvme0` muss ohne kritische Warnungen ausfallen. Kein Skript formatiert oder partitioniert Datenträger.
2. Repository in ein separates Arbeitsverzeichnis klonen und den freigegebenen vollständigen Commit oder Tag ausdrücklich auswählen. Auf dem Zielsystem bauen; Windows-`node_modules` oder Windows-Builds nicht übernehmen. `install.sh` nutzt `git archive` des gewählten Commits und `npm ci` mit Lockfile, sodass lokale uncommittete Dateien ausgeschlossen bleiben.
3. `/opt/svog/app` ist nach Installation ein Symlink auf `/opt/svog/releases/<40-stelliger-Commit>`. Ein vorhandenes echtes Verzeichnis wird nicht überschrieben; Inhalt zuerst prüfen und außerhalb des Installationspfades sichern. Quellcheckout und `/opt/svog/releases` sind getrennt.

```bash
sudo bash deploy/scripts/install.sh /pfad/zum/checkout FULL_COMMIT_SHA
# alternativ: refs/tags/v1.0.0 statt FULL_COMMIT_SHA
```

Der Installer erstellt `/etc/svog/svog.env` aus `deploy/config.example.env`, falls noch keine Konfiguration existiert. Berechtigungen: root:svog 0640; ausschließlich wörtliche, unquotierte `KEY=value` ohne Leerzeichen. Keine Shell-Auswertung. `SVOG_IDEMPOTENCY_KEY_FILE=/etc/svog/idempotency.key` verweist auf den verpflichtenden HMAC-Schlüssel. Der Installer erzeugt ihn nur, wenn er fehlt: 32 kryptographisch zufällige Bytes als 64 kleine Hexzeichen mit abschließendem Zeilenumbruch, root:svog 0640. Vorhandene gültige Schlüssel werden erhalten; ungültige Dateien oder Symlinks werden abgewiesen. Schlüssel niemals manuell schwächen, ausgeben, einchecken oder bei Updates rotieren.

Daten liegen unter `/var/lib/svog/{database,uploads,exports}`, lokale Sicherungen unter `/var/backups/svog`. Skripte und Units werden als root installiert. Der Build läuft als `svog`, die fertigen Releases gehören root:svog. Der Installer migriert die leere Datenbank und aktiviert Dienste für folgende Starts, startet sie aber noch nicht. Es gibt keine Beispieldaten oder Standardzugänge.

Erstes Vorstandskonto mit einem eigenen Passwort (mindestens zwölf Zeichen) anlegen; das Passwort erscheint weder in Prozessargumenten noch im Shell-Verlauf:

```bash
sudo -v
read -r -s -p 'Neues Vorstandspasswort: ' SVOG_NEW_PASSWORD; printf '\n'
printf '%s' "$SVOG_NEW_PASSWORD" | sudo -u svog env \
  SVOG_DATABASE=/var/lib/svog/database/svog.db \
  /usr/local/bin/node /opt/svog/app/apps/api/dist/cli.js create-admin \
  --username vorstand --display-name Vorstand --role board --password-stdin
unset SVOG_NEW_PASSWORD
sudo systemctl start svog.service svog-backup-local.timer svog-backup-sd.timer
sudo /opt/svog/scripts/healthcheck.sh
```

Die lokale Website ist unter `http://PI-ADRESSE:8080` erreichbar. Der Betreiber hat HTTP im vertrauenswürdigen Vereinsnetz ausdrücklich gewählt. Netz nicht ins Internet weiterleiten; ausgehende Berichtsübertragung ist ausschließlich über HTTPS vorgesehen. Der Server lauscht auf `0.0.0.0:8080`; Internet ist für Start und lokale Buchung nicht erforderlich. Alle Schriftdateien und UI-Ressourcen liefert der lokale Build.

## SD-Medium und Sicherungsrhythmus

Die bereits eingerichtete SD ist ext4 und hat UUID `8f671b75-fe88-46a8-94dc-9fe751a9ef45`, Mountpunkt `/mnt/svog-backup`, root:svog 0750. Unterverzeichnisse `database`, `uploads`, `exports` gehören svog:svog 0750. Ein vorhandener fstab-Eintrag kann beispielsweise so aussehen:

```text
UUID=8f671b75-fe88-46a8-94dc-9fe751a9ef45 /mnt/svog-backup ext4 defaults,nofail,nodev,nosuid,noexec 0 2
```

Vor Änderungen bestehende Einträge prüfen; nichts doppelt eintragen. Das Skript kontrolliert den tatsächlichen Mountpunkt mit `mountpoint` und `findmnt -M`, UUID und Dateisystem. Bei fehlender/falscher SD endet die Sicherung mit Fehler, bevor Daten unter dem Mountpunkt geschrieben werden. Ein leeres Verzeichnis auf der NVMe wird nie als Ersatzmedium verwendet. Nicht manuell formatieren.

`svog-backup-local.timer` sichert stündlich mit 48 Stunden Aufbewahrung; `svog-backup-sd.timer` täglich mit 30 Tagen Aufbewahrung. Beide Timer verwenden `Persistent=true`, um nach dem Einschalten einen verpassten Termin nachzuholen. Gleichzeitige Wartung wird durch `flock` abgewiesen und im Journal sichtbar. Eine abgewiesene SD-Sicherung am selben Zeitpunkt manuell wiederholen. Aufbewahrung wird nur nach erfolgreicher Sicherung bereinigt, nicht beim Start eines fehlgeschlagenen Laufs.

```bash
sudo /opt/svog/scripts/backup.sh local
sudo /opt/svog/scripts/backup.sh sd
systemctl list-timers 'svog-*'
journalctl -u svog-backup-sd.service --since today
```

Jede Sicherung stoppt den Dienst kurz und prüft das erfolgreiche Stoppen. Dadurch gehören Datenbank, Uploads und Konfiguration zum selben Stand; Benutzer sehen währenddessen einen Verbindungsfehler und müssen ihre unveränderte Anfrage wiederholen. Die CLI erstellt die SQLite-Sicherung über die Backup-API. Das Skript prüft SHA256, `PRAGMA integrity_check` und `foreign_key_check`, startet den zuvor aktiven Dienst wieder und kopiert erst den fertigen Stand auf SD. SD-Transfers verwenden ein `.partial-*`-Verzeichnis und eine abschließende Umbenennung. Unterbrochene `.partial-*`-Verzeichnisse prüfen und bei Bedarf gezielt entfernen. Komplettbündel liegen auf SD unter `database/backups/backup-*`; Uploads, `config/svog.env` und **`config/idempotency.key`** müssen mit ihren Prüfsummen enthalten sein. Fehlender oder veränderter Schlüssel macht das Bündel ungültig. Update behält den Schlüssel, Restore stellt den zum Datenstand gehörenden Schlüssel als root:svog 0640 wieder her.

Der geheime HMAC-Schlüssel verhindert, dass aus einer allein kopierten Datenbank die nur vierstelligen PINs über Idempotenz-Prüfwerte billig ausprobiert werden können. Ein vollständiges Sicherungsbündel enthält absichtlich auch diesen Schlüssel und muss entsprechend geschützt werden. Lokale NVMe-/SD-Kopien sind nicht verschlüsselt: Zugriff auf Gerät und Medien beschränken. Externe Bündel ausschließlich verschlüsselt mit restic übertragen und aufbewahren. Für Restore Datenbank und Schlüssel zusammen aufbewahren; ein neuer zufälliger Schlüssel ist kein Ersatz für den zum Backup gehörenden Schlüssel.

## Verschlüsselte externe Kopie

Die SD schützt nicht vor Verlust des ganzen Pi. Für ein unabhängiges Ziel restic konfigurieren; keine Zugangsdaten einchecken. Restic verschlüsselt Repository-Inhalte. Beispiel `/etc/svog/restic.env`, root:root **0600**, ohne Shell-Quoting:

```text
RESTIC_REPOSITORY=sftp:backuphost:/backups/svog
RESTIC_PASSWORD_FILE=/etc/svog/restic-password
```

Passwortdatei ebenfalls root:root 0600; Schlüssel getrennt vom Pi verwahren. Für SFTP einen eingeschränkten separaten Backup-Schlüssel und geprüften Host-Key verwenden. Alternativ ein authentifiziertes HTTPS-Rest-Repository konfigurieren. Das Repository einmal mit `sudo restic -r ZIEL --password-file /etc/svog/restic-password init` initialisieren. Vor dem Abschalten nach einem Vereinstag:

```bash
sudo /opt/svog/scripts/backup.sh external
```

Der Lauf erstellt ein neues lokales Bündel, überträgt es verschlüsselt und führt `restic check` aus. Externe Aufbewahrung (`restic forget --keep-daily 30 --keep-monthly 12 --prune`) ist eine bewusste separate Betreiberaktion. Zugangsdaten für diese Kommandos explizit übergeben; die Beispieldatei ist kein Shellskript. Fehler sind im Exitcode sichtbar. Ein Hotspot-Ausfall beeinflusst die lokale Erfassung nicht. Wiederherstellung vom externen Repository regelmäßig auf einem Ersatzgerät proben.

## Update und Wiederherstellung

```bash
sudo /opt/svog/scripts/update.sh /pfad/zum/checkout FULL_COMMIT_SHA
sudo /opt/svog/scripts/restore.sh /pfad/zum/backup-buendel
```

Updates bauen einen neuen, bislang nicht installierten Commit separat auf dem Pi. Vor Änderung von Code oder Schema wird der Dienst gestoppt und ein geprüftes vollständiges Bündel erzeugt. Nach Migration startet die neue Version zunächst ausschließlich auf Loopback für den Healthcheck. Bei Fehler wird vor Freigabe für LAN-Zugriffe die alte Version mitsamt alter Datenbank wiederhergestellt. Erst danach wird die neue Version im LAN gestartet. Ein Fehler nach diesem Zeitpunkt löst keinen automatischen Datenrollback aus, weil bereits neue Buchungen vorliegen könnten. Dienst stoppen, Journal prüfen und eine bewusste Wiederherstellungsentscheidung treffen. Skripte und Units werden bei Updates nicht ungeprüft überschrieben; Änderungen dieser Betriebsdateien aus dem neuen Release separat prüfen und als root installieren, anschließend `systemctl daemon-reload` ausführen.

Restore kopiert den gewählten Stand zunächst in ein root-eigenes `.restore-*`-Arbeitsverzeichnis, prüft alle Prüfsummen, verbietet Symlinks und Pfadtraversal im Manifest, prüft SQLite inklusive Fremdschlüssel **vor dem Stoppen** und verlangt das exakte Release aus `metadata.json` unter `/opt/svog/releases`. Fehlendes Release vorher bauen/bereitstellen; niemals mit einer beliebigen neueren Version mischen. Die Konfiguration wird auf feste Produktionspfade geprüft. Nach dem Stoppen wird der aktuelle Datenstand als `*-prerestore-*` behalten. Die CLI ersetzt DB und Uploads, das Root-Skript die Konfiguration. Bei Restore-Fehler bleibt der Dienst gestoppt; Arbeitsverzeichnis und Probe-Konfiguration unter `/run/systemd/system/svog.service.d/probe.conf` zunächst zur Diagnose behalten. Nach einer bewussten manuellen Wiederherstellung gegebenenfalls Probe-Datei und `/run/svog-probe.env` entfernen, dann `systemctl daemon-reload` und neu starten. Erfolgreicher Restore entfernt sein Arbeitsverzeichnis. Automatische Aufbewahrung bereinigt lokale Altstände nach 48 Stunden; vor längerer Untersuchung das Vorher-Bündel unabhängig kopieren.

Nach Restore Kontensummen/Berichte vergleichen, Anmeldung, eine Testbuchung auf einem Testsystem, Gegenbuchung und Beleg prüfen. Die Originaldaten nicht für eine Schreibprobe verwenden. Bei SMART-Fehler bleibt ein Dienststart auch nach Restore blockiert: auf einem gesunden Ersatzlaufwerk wiederherstellen.

## Nachweise und Freigabe

Entwicklung: `npm ci`, `npm run build`, `npm test`; Browserprüfung siehe Haupt-README. Betriebsskripte: `node --test deploy/tests/operations.test.mjs` (Bash erforderlich); optional `shellcheck deploy/scripts/*.sh`. Die Tests prüfen Bash-Syntax, fehlende/falsche SD-Mounts, exakte UUID/ext4, Konfigurationspfade, wörtliche Werte, SMART-Sperren und fehlgeschlagenen Dienststopp ohne echte Datenträger oder systemd zu verändern. CI unter Linux ersetzt keinen Raspberry-Test.

Vor Produktivfreigabe auf gesundem Linux ARM64: Offline-Kaltstart, Neustart nach unterbrochener Anfrage, wiederholte Buchung mit gleicher Vorgangs-ID, Monatswechsel/Teilzahlung, unberechtigte Zugriffe, entfernte SD, fehlgeschlagene Migration, Restore eines verschlüsselten externen Backups und Vergleich der Kontensummen prüfen. Backup/Restore-CLI nutzt native SQLite-Bindings; Windows-Erfolg beweist deren Linux-ARM64-Kompatibilität nicht. `systemctl status svog`, `journalctl -u svog.service`, freier Speicher und tägliche Backup-Ergebnisse gehören zur laufenden Kontrolle. Keine Passwörter oder vollständigen Vereinsdatensätze in Diagnoseausgaben veröffentlichen.

Online-Berichtsreceiver und HTTPS-Publisher sind in dieser Auslieferung deaktiviert und noch nicht als externer Dienst eingerichtet. Keine Synchronisation im produktiven Einsatz vortäuschen; ein späterer Dienst braucht ein eigenständiges, minimiertes Snapshot-Format, geschützte Nur-Lese-Ansicht und atomare Veröffentlichung mit sichtbarem Datenstand.
