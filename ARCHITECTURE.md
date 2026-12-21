# SV OG Kaufungen · Getränke und Speisen

**Zielarchitektur für die Umsetzung** · Stand 12.12.2026

Diese Datei beschreibt die technischen Entscheidungen für die Vereinsanwendung. Sie dokumentiert den angestrebten Zustand. Der vorhandene Klickdummy dient als Referenz für Bedienung und Abläufe. Der tatsächliche Implementierungsstand ist im jeweiligen Release zu prüfen.

## 1. Betriebsmodell

Der Raspberry Pi im Vereinsheim ist das führende System für Buchungen, Zahlungen und Stammdaten. Er bedient Tablet und Verwaltungsgeräte über das lokale Netz. Ein Ausfall des Internets darf weder den Start noch die Erfassung, Abrechnung oder lokalen Exporte blockieren. Ohne Verbindung zum Pi darf das Tablet keine Buchung als erfolgreich anzeigen.

| Bereich | Entscheidung und Begründung |
| --- | --- |
| Laufzeit | Native Installation auf Raspberry Pi OS 64 Bit. Ein systemd-Dienst unter dem unprivilegierten Benutzer `svog` startet Node.js LTS. Docker entfällt. |
| Webanwendung | Express liefert den Angular-Build und die REST-API unter `/api/v1` über denselben Ursprung aus. PrimeNG, Schriften, Icons und Bilder liegen lokal. |
| Backend | TypeScript und Express als modularer Monolith. Ein Prozess genügt für die erwartete Last. |
| Persistenz | SQLite auf lokalem Datenträger mit better-sqlite3 und Drizzle ORM. Versionierte SQL-Migrationen liegen im Repository. |
| Betrieb | journald für Logs, systemd-Timer für Sicherungen. Ein lokaler Healthcheck prüft Anwendungsstatus und Datenbankzugriff ohne Internet. |

## 2. Modulgrenzen

Controller validieren Anfragen und prüfen Zugriffsrechte. Fachservices kontrollieren Buchungsregeln und Transaktionen. Repositories kapseln SQL und Drizzle. Das Frontend greift ausschließlich über die API auf Daten zu.

- **Personen und Artikel** verwalten Mitglieder, Gäste, Artikel, Preisverläufe und optionale lokale Profilbilder.
- **Verzehr und Zahlungen** erfassen Positionen, nachträgliche Barzahlungen, Teilzahlungen und Korrekturen.
- **Konten und Berichte** berechnen Salden, Verbrauch, Umsatz und Zahlungseingänge aus denselben Buchungen.
- **Zugriff und Protokollierung** verwalten Sitzungen, Berechtigungen und nachvollziehbare Änderungen.
- **Synchronisation** veröffentlicht bei verfügbarer Verbindung einen freigegebenen Berichtsstand. Fehler bleiben vom lokalen Buchungsvorgang getrennt.

## 3. Bedienung und Zugriffsgrenzen

Die Selbstbedienung ermöglicht ohne persönliches Login die Namenswahl, Gastanlage mit Vor- und Nachnamen und Verzehrbuchung. Preise ermittelt der Server. Personenwahl ist kein Identitätsnachweis. Das damit verbundene Risiko einer Buchung auf fremden Namen bleibt eine bewusste fachliche Einschränkung.

Die öffentliche Geräteansicht erhält nur die zur Auswahl erforderlichen Angaben. Kontostände, Historie, Verwaltungsdaten und Exporte bleiben geschützt. Nach Abschluss oder Abbruch alle personenbezogenen Sitzungsdaten und den Warenkorb vom Bildschirm entfernen. Bei unklarem Buchungsstatus vor einer Wiederholung den bestehenden Vorgang abgleichen.

Kassierer und Vorstand melden sich persönlich an. Berechtigungen pro API-Aktion serverseitig durchsetzen. Auf gemeinsam genutzten Geräten Verwaltungssitzungen bei Inaktivität sperren. Der lokale Zugriff im vertrauenswürdigen Vereinsnetz erfolgt nach ausdrücklicher Betreiberentscheidung per HTTP. PIN-Prüfung, Sitzungen und Berechtigungen müssen serverseitig umgesetzt werden; der aktuelle Dummy verwendet dafür noch Browserfunktionen, die einen sicheren Kontext benötigen und für HTTP angepasst werden müssen. Anmeldedaten und Kontoinhalte sind bei HTTP innerhalb des Netzes unverschlüsselt; diese Einschränkung wird bewusst akzeptiert. Die ausgehende Online-Synchronisation verwendet weiterhin HTTPS. Keine Passwörter, Sitzungsdaten oder vollständigen personenbezogenen Buchungsinhalte protokollieren.

## 4. Buchungsregeln

1. Geldbeträge als ganzzahlige Eurocent speichern. Jede Position enthält Menge und tatsächlich gebuchten Einzelpreis. Spätere Änderungen wirken nur auf neue Buchungen.
2. Buchungskopf, Positionen und Änderungsnachweis gemeinsam in einer Transaktion speichern. Erst nach Commit Erfolg melden. Jede Anfrage erhält eine eindeutige Vorgangs-ID. Bei Wiederholung mit gleicher ID und gleichem Inhalt das ursprüngliche Ergebnis liefern. Abweichenden Inhalt ablehnen.
3. Barzahlungen separat erfassen. Offener Saldo ergibt sich aus Verzehr einschließlich vorzeichenrichtiger Korrekturen abzüglich wirksamer Zahlungen. Monatswechsel setzen Salden nicht zurück. Umsatz und Zahlungseingang getrennt ausweisen.
4. Fehler über referenzierte Gegenbuchungen mit Grund, Zeitpunkt und verantwortlichem Verwaltungskonto korrigieren. Historische Datensätze erhalten. Verwendete Stammdaten deaktivieren.
5. Zeitstempel in UTC speichern. Monats- und Tagesgrenzen in Europe/Berlin berechnen. Beim Offline-Start die Uhrzeit prüfen und bei unplausibler Systemzeit vor Buchungen warnen.

**Abnahmebeispiel** · Im Januar zwei Getränke zu je 150 Cent buchen. Im Februar steigt der Preis auf 180 Cent. Nach 200 Cent Teilzahlung im Februar bleiben 100 Cent offen. Der Januarumsatz bleibt 300 Cent. Eine Wiederholung derselben Zahlungsanfrage verändert den Saldo nicht.

## 5. SQLite

Beim Initialisieren WAL aktivieren und den zurückgegebenen Modus prüfen. Für jede Verbindung Fremdschlüssel, Synchronisierung und Wartezeit setzen.

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = FULL;
PRAGMA busy_timeout = 5000;
```

Schreibtransaktionen kurz halten. Keine Netzwerkzugriffe innerhalb einer Transaktion. Bei Datenbanksperren kontrollierte Fehlermeldungen ausgeben. Berichte und Exporte dürfen die Buchungsoberfläche nicht längere Zeit blockieren. Keine SQLite-Datei über SMB oder NFS gemeinsam öffnen.

PostgreSQL neu bewerten, wenn mehrere Server gleichzeitig schreiben müssen oder Messungen anhaltende Schreibkonflikte zeigen. Ein Wechsel erfordert eigene Migrationen und Tests.

## 6. Online-Auswertungen

Vorschlag für die erste Ausbaustufe ist ein versionierter, minimierter Berichtsexport vom Pi über eine authentifizierte HTTPS-Verbindung. Übertragung per Hotspot ist optional. Nur vollständig übertragene und geprüfte Stände veröffentlichen. Bei Abbruch den letzten gültigen Stand anzeigen und später erneut versuchen. Übertragungs-ID und Datenstand machen Wiederholungen nachvollziehbar.

Der geschützte Onlinebereich bietet ausschließlich Ansicht und Download. Keine Rückübertragung von Änderungen, keine Profilbilder und kein direkter Zugriff auf die lokale Datenbank. Den letzten erfolgreichen Datenstand anzeigen. Personenbezug und Berechtigungen je Bericht vor der Freigabe festlegen.

## 7. Deployment und Wiederherstellung

Aktueller Betreiberentscheid vom 14.12.2026: frisches System ausschließlich auf
microSD, ohne NVMe und vorläufig ohne unabhängiges Sicherungsziel. Dieses Risiko
ist ausdrücklich akzeptiert. Root-UUID, ext4, SD-Modus, Schreibbarkeit einschließlich
`emergency_ro` und mindestens 512 MiB freier Platz werden vor Dienststart geprüft;
der Speicherwatchdog stoppt den Dienst bei einem Fehler. Die Bindung liegt root-eigen
mit Modus 0600 unter `/etc/svog-gastro/storage.json`. Lokale stündliche Sicherungen
bleiben aktiviert; der Timer für ein zusätzliches Medium bleibt deaktiviert.
Details und Installationsparameter: [Betriebsanleitung](docs/operations/README.md).


| Pfad auf dem Pi | Inhalt |
| --- | --- |
| `/opt/svog-gastro/app/` | Ausgeliefertes Release |
| `/opt/svog-gastro/scripts/` | Installations-, Update- und Restore-Skripte |
| `/etc/svog-gastro/` | Geschützte Konfiguration und Zugangsdaten |
| `/var/lib/svog-gastro/database/svog.db` | Lokale Datenbank |
| `/var/lib/svog-gastro/uploads/` | Profil- und Artikelbilder |
| `/var/lib/svog-gastro/exports/` | Temporäre Auswertungen |
| `/var/backups/svog-gastro/` | Lokale Zwischenstände |
| `/mnt/svog-backup/` | Freigegebene, als ext4 formatierte SD-Karte für zusätzliche lokale Sicherungen; per UUID eingebunden |

GitHub versioniert Code, Lockfiles, Migrationen, Tests und Betriebsdateien. Repository-URL und Einrichtung gehören ins README. Die lokale Remote-Konfiguration bestimmt das Push-Ziel. Keine echten Vereinsdaten, SQLite-Dateien inklusive WAL und SHM, Fotos, Backups oder Secrets einchecken.

- **Installation** · Ein versioniertes Release aus GitHub oder einem vorbereiteten Offline-Paket einspielen. Node-Version und Abhängigkeiten festlegen. Native Module für Linux ARM64 und die passende Node-Version bereitstellen. Auf einem zweiten Pi ohne Internet testen.
- **Update** · Vorher konsistente Sicherung erstellen. Schreibzugriffe pausieren, Migrationen ausführen, Dienst starten und Healthcheck prüfen. Bei inkompatiblem Schema vorherigen Datenstand und passendes Release gemeinsam wiederherstellen, bevor neue Buchungen zugelassen werden.
- **Backup** · SQLite-Backup-API oder `.backup` verwenden. Datenbank, zugehörige Uploads, Konfiguration und Release-Version als zusammengehörigen Stand sichern. Sicherung mit `PRAGMA integrity_check` und `PRAGMA foreign_key_check` prüfen. Das Mount und die erwartete UUID des Sicherungsdatenträgers vor dem Kopieren verifizieren; bei fehlender SD-Karte keine Sicherungen in das leere Mount-Verzeichnis auf der NVMe schreiben. Die Systemkarte wird niemals als unabhängiges Sicherungsmedium verwendet oder durch die Betriebsskripte formatiert. Fehler sichtbar melden.
- **Vorgeschlagener Rhythmus** · Stündlich auf dem Systemdatenträger für 48 Stunden; bei zusätzlich eingerichtetem, unabhängigem Medium täglich für 30 Tage, zusätzlich vor Updates. Eine weitere Sicherung außerhalb des Raspberry Pi bleibt separat vorzusehen. Bei ausgeschaltetem Pi fällige Sicherungen beim Start nachholen. Vor dem Abschalten nach einem Vereinstag eine externe Sicherung anstoßen. Externe Kopien verschlüsseln und Schlüssel getrennt verwahren.
- **Restore** · Auf einem frischen Pi das passende Release installieren, Dienst stoppen, Daten und Rechte wiederherstellen, Integrität und Kontensummen prüfen. Danach Dienst starten und Anmeldung, Buchung und Bericht mit Testdaten prüfen. Wiederherstellung regelmäßig proben.

## 8. Freigabe und Änderungen

Vor dem ersten produktiven Einsatz einen zuverlässigen Datenträger ohne kritische SMART-Warnung verwenden. Offline-Kaltstart, Neustart nach unterbrochener Buchung, Doppeltippen, Teilzahlung über Monatsgrenze, unberechtigten API-Zugriff, abgebrochene Synchronisation und Wiederherstellung vom externen Medium testen.

Ändert sich eine Architekturentscheidung, die betroffenen Abschnitte im selben Änderungssatz aktualisieren und die fachlichen oder betrieblichen Gründe nennen.

## Pers�nliche Rechnungen (Stand 19.12.2026)

Rechnungen werden ausschlie�lich lokal durch Kassierer oder Vorstand erstellt und abgerufen. `apps/api/src/invoices.ts` kapselt Vorschau, Nummernkreis, Archiv und Storno; der Server rendert PDFs offline. Migration `0003_member_invoices.sql` erg�nzt getrennte Rechnungsanschriften, Rechnungen, Positionsanspr�che, Zahlungsreferenzen und monatliche Z�hler. �ffentliche Auswahl, pers�nliches Konto und Onlineberichte erhalten keine Rechnungsanschriften oder archivierten Dokumente.

Der gew�hlte Leistungsmonat begrenzt den Verzehr bis zum Berliner Monatsende einschlie�lich fr�herer Monate. Alle wirksamen Zahlungen bis zur Ausstellung mindern die Forderung, auch Eing�nge nach diesem Leistungsmonat. Bereits berechnete Positionen werden nicht erneut beansprucht; �ltere offene Rechnungen erscheinen nur informativ. Historische Mengen und Preise bleiben sichtbar, mit urspr�nglichem Bruttobetrag und bereits verrechneten Zahlungen als getrennten Angaben. Ausstellung erzeugt weder Umsatz noch Zahlungseingang.

Eine Vorschau erh�lt einen `previewToken`, aber keine endg�ltige Rechnungsnummer. Vor endg�ltiger Speicherung werden Vorschau, Kontostand und Nummernkreis erneut gepr�ft. Die Nummer `G` + Ausstellungsjahr/-monat + vierstelliger Monatsz�hler wird gemeinsam mit Positionsanspr�chen, unver�nderlichem JSON-Snapshot, urspr�nglichen PDF-Bytes als SQLite-BLOB und Audit in einer unmittelbaren Transaktion gespeichert. Snapshot und PDF enthalten die damalige Anschrift, Ausstellerkonfiguration und Testkennzeichnung. Downloads liefern die archivierten Bytes. Zahlungssaldo und Status werden getrennt berechnet; Storno bewahrt Original und Nummer samt Grund.

Teilzahlungen mit Rechnungsreferenz bedienen zuerst deren Positionen; Barzahlungen und historische Zahlungen ohne Referenz bedienen die �ltesten Schulden. Die pers�nliche Monats�bersicht verwendet dieselben Zuordnungen. Korrekturen beanspruchter Buchungen sowie Aufhebungen bereits bei Ausstellung ber�cksichtigter Zahlungen erfordern zuerst das Storno der betroffenen Rechnung. Sp�tere Zahlungseing�nge k�nnen regul�r aufgehoben werden.

Ausstellerdaten liegen optional au�erhalb des Repositorys in `/etc/svog-gastro/invoicing.json`; fehlende Konfiguration verhindert nur die Ausstellung. Konfigurierte Ausstellerdateien werden zusammen mit Datenbank, PDF-Archiv und Konfiguration gesichert und beim administrativen Restore an den festen Pfad zur�ckgespielt. Testbetrieb verwendet eine eigene Datenbank, Schl�ssel und Cookie-Pr�fixe; `bootstrap.testEnvironment` und die PDF-Testkennzeichnung machen ihn sichtbar.

Rechnungs-PDFs integrieren einen offline erzeugten EPC-QR-Code über apps/api/src/epc-qr.ts und qrcode. Zahlungsdaten kommen ausschließlich aus dem unveränderlichen Rechnungssnapshot; der Code enthält den ursprünglichen Rechnungsbetrag und die Rechnungsnummer. Ungeeignete Daten ergeben eine manuelle Zahlungsanweisung. QR-Erzeugung löst weder Überweisung noch Zahlungseingang aus.

## Rechnungswasserzeichen und bestehende Test-PDFs · 20.12.2026

Auf ausdrücklichen Betreiberwunsch werden Rechnungs-PDFs auch im Testsystem ohne TEST-Wasserzeichen erzeugt. Die getrennte Datenbank, Schlüssel und Cookie-Präfixe sowie `bootstrap.testEnvironment` bleiben erhalten. Produktionsrechnungen bleiben unveränderliche Originale. Für bereits erzeugte Testrechnungen ist einmalig eine reine Layoutkorrektur erlaubt: `refresh-test-invoices` rendert aus dem unveränderten archivierten Snapshot neu, sichert vorher die ursprüngliche SQLite-Datenbank und protokolliert jedes ersetzte PDF. Rechnungsnummer, Snapshot, Forderungen und Zahlungen ändern sich dabei nicht.

## Logische Löschung von Mitgliedern und Gästen · 20.12.2026

Migration `0004_person_soft_delete.sql` ergänzt `people.deleted` als verpflichtendes 0/1-Flag mit Standardwert 0. Vorhandene Personen bleiben aktiv; Stammdaten und sämtliche Fremdschlüssel werden erhalten. Ein Mitglied oder Gast darf ausschließlich durch Kassierer oder Vorstand und nur in einer unmittelbaren Transaktion gelöscht werden, wenn der Kontosaldo exakt null ist und keine wirksame Rechnungsforderung mehr offensteht. Kennzeichnung, Widerruf persönlicher Sitzungen, Audit-Ereignis und Idempotenznachweis werden gemeinsam gespeichert.

Die öffentliche Personenauswahl und die aktiven Verwaltungslisten enthalten keine gelöschten Personen. Der geschützte Verwaltungszustand enthält sie weiterhin für historische Namen und Zuordnungen. Neue Buchungen, Zahlungen, Rechnungen, Stammdatenänderungen und nachträgliche finanzielle Änderungen gegen gelöschte Konten sind gesperrt. Rechnungsarchiv, Buchungen, Zahlungen und Monatsbelege bleiben lesbar und rechnerisch erhalten. Eine Wiederherstellung gelöschter Personen ist nicht Bestandteil dieser Erweiterung.
