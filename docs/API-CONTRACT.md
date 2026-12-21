# API-Vertrag Version 1

Alle Routen liegen unter `/api/v1`, außer `/health`. Geldbeträge sind ganze Eurocent, Zeiten UTC, Berichtstage Europe/Berlin. `State` und die Rechenregeln aus `@svog/shared` entsprechen dem bisherigen Domain-Modell, aber ohne PIN-Prüfwerte. `Person.hasPin?:boolean` ist nur eine Zugangsstatusanzeige. Keine produktiven Beispieldaten.

Antwortfehler: `{error:{code:string,message:string,retryAfter?:number}}` mit passendem HTTP-Status. Mutationen benötigen `Content-Type: application/json`, `X-SVOG-Request: 1`, gleiche Origin und für angemeldete Aktionen `X-CSRF-Token`. Buchungen, Gäste, Zahlungen und Korrekturen benötigen `Idempotency-Key` (16–128 Zeichen). Gleicher Schlüssel/gleicher Inhalt liefert das ursprüngliche Ergebnis; abweichender Inhalt ergibt 409.

## Öffentliche Erfassung und Sitzungen

- `GET /bootstrap` → `{state:State,admin:AdminUser|null,csrfToken?:string,mode:'local'|'reports',serverTime:string,snapshotAt?:string}`. Ohne Adminsitzung ausschließlich Namen/Typ/hasPin und aktive Artikel, keine Mitgliedsnummern/Kontodaten. Mit gültiger Adminsitzung Verwaltungsdaten. `AdminUser={id,username,displayName,role:'cashier'|'board'|'viewer'}`.
- `POST /guests` `{first,last,memberNumber?,pin?}` → `{result:Person,state:State}` (öffentliche Auswahl). Bei Mitgliedsnummer PIN aus letzten vier Ziffern, sonst eigener vierstelliger PIN. `kind` ist immer guest.
- `POST /bookings` `{personId,items:[{articleId,quantity}],expectedPrices?:Record<string,number>}` → `{result:Booking,state:State}`. Preise ausschließlich serverseitig; Preisabweichung zu expectedPrices ist 409. Keine Erfolgsmeldung vor Commit.
- `POST /auth/login` `{username,password}` → `{user:AdminUser,csrfToken:string,state:State}` mit HttpOnly-Sitzungscookie.
- `POST /auth/logout` → `{ok:true}`; Sitzung wirklich invalidieren.
- `POST /auth/password` `{oldPassword,newPassword}` → `{ok:true}`; mindestens zwölf Zeichen, andere Sitzungen invalidieren.
- `POST /account/login` `{personId,pin}` → `{personId,state:State,expiresAt:string,csrfToken:string}` mit separatem HttpOnly-Cookie. State enthält nur Kontodaten dieser Person und sonst öffentliche Auswahl. 5 Fehlversuche sperren mindestens 30 Sekunden, serverseitig persistent; zusätzliche IP-Limits.
- `GET /account/state` → `{personId,state:State,expiresAt:string,csrfToken:string}` für aktuelle persönliche Sitzung.
- `POST /account/logout` → `{ok:true}`; Sitzung invalidieren.
- `POST /account/pin` `{oldPin,newPin}` → `{ok:true}`; aktuellen PIN erneut prüfen, alle persönlichen Sitzungen invalidieren.

## Verwaltung (cashier/board, viewer ausschließlich Lesen der Onlineberichte)

- `GET /admin/state` → `{state:State}`.
- `POST /people`, `PATCH /people/:id` `{first,last,kind,memberNumber?,pin?,resetPin?}` → `{result:Person,state:State}`. Neue Mitglieder brauchen eine eindeutige Mitgliedsnummer. Nummernänderung erhält bestehenden PIN, sofern resetPin nicht ausdrücklich true ist.
- `POST /articles`, `PATCH /articles/:id` `{name,size,category,price,active?,art?}` → `{result:Article,state:State}`. Historische Positionen bleiben unverändert.
- `POST /payments` `{personId,amount,method:'cash'|'bank',receivedOn:'YYYY-MM-DD'}` → `{result:Payment,state:State}`. Actor aus Sitzung. Keine Überzahlung/Vorauszahlung/Zukunftsdaten.
- `POST /payments/:id/reversal` `{note}` → `{state:State}`; Original und Reversal bleiben in Datenbank/Audit, State enthält nur wirksame Zahlungen.
- `POST /bookings/:id/correction` `{quantities:number[]|null,note}` → `{result:Booking|null,state:State}`; Original erhalten, Korrekturpreise unverändert, Guthaben verhindern.
- `GET /reports/monthly?month=YYYY-MM` → `MonthlyReceipt` aus shared, mit serverseitigem createdBy. Bargeldhauptsumme und separate Überweisungsanlage. PDF wird lokal mit diesen Daten erzeugt.
- `GET /admin/audit?limit=100` → `{events:[{id,at,actor,action,entityId,reason?}]}`; keine PINs/Passwörter/Vollinhalte.
- `GET /admin/users` → `{users:AdminUser[]}`; board.
- `POST /admin/users` `{username,displayName,password,role:'cashier'|'board'}` → `{user:AdminUser}`; board.

## Betrieb

`createApplication(config)` liefert `{app,database,close}` für Integrationstests. Konfiguration: `SVOG_DATABASE`, `SVOG_HOST` (Entwicklung localhost), `SVOG_PORT` (8080), `SVOG_WEB_ROOT`, `SVOG_MODE` (local/reports), `SVOG_BACKUP_DIR`, optionale HTTPS-`SVOG_SYNC_URL` und `SVOG_SYNC_TOKEN`. Produktive API startet ohne Demoadmin oder automatische Beispieldaten.

CLI: `node apps/api/dist/cli.js migrate`; `create-admin --username NAME --display-name NAME --role board --password-stdin`; `backup --target DIRECTORY`; `restore --backup DIRECTORY`. Backup und Restore benötigen einen gestoppten Anwendungsdienst und `SVOG_SERVICE_STOPPED=1`. `/health` kontrolliert DB und plausible Uhrzeit ohne Secrets/Personendaten.

Sicherungsformat 2 enthält `database/svog.db`, `uploads/`, `reports/`, `config/svog.env`, `config/idempotency.key`, `metadata.json` und `SHA256SUMS`. Das vollständige Berichtsverzeichnis aus `SVOG_SYNC_DIRECTORY` (Standard `/var/lib/svog-gastro/exports/reports`) wird zusammen mit der Datenbank gesichert, einschließlich Ausgangssnapshot, Zustellbestätigung und gegebenenfalls Empfängerstand. `metadata.json` kennzeichnet diesen zusammengehörigen Stand mit `format:2` und `reportsIncluded:true`; auch ein noch leeres Berichtsverzeichnis ist ausdrücklich enthalten. Restore prüft alle Dateien und stellt Datenbank, Uploads und Berichte gemeinsam mit Rücknahme bei einem Austauschfehler wieder her. Konfiguration und Schlüssel stellt anschließend das Betriebswerkzeug mit den vorgesehenen Rechten wieder her. Alte Sicherungen ohne Berichtsstand werden kontrolliert abgewiesen.

Hat ein Onlineempfänger bereits eine höhere Sequenz als die wiederhergestellte Sicherung, bleibt die Übertragung mit HTTP 409 gesperrt. Weder Sender noch Restore erhöhen die Sequenz automatisch oder setzen den Empfänger zurück. Der Betreiber muss den lokalen Datenbestand und die zuletzt bestätigte Veröffentlichung abgleichen und möglichst eine neuere zusammengehörige Sicherung wiederherstellen. Eine neue Synchronisationsquelle oder ein Zurücksetzen des Empfängers ist ein gesonderter, dokumentierter Eingriff nach diesem Abgleich; bis dahin bleibt der letzte gültige Onlinebericht erhalten.

Nach bestätigtem Abgleich kann der Betreiber bei **beiden gestoppten Diensten** `resync --receiver-snapshot DATEI --receiver-stopped --confirm-authoritative-state` ausführen; zusätzlich ist `SVOG_SERVICE_STOPPED=1` erforderlich. Die Datei muss der unveränderte aktuelle Empfängersnapshot sein. Der Befehl prüft dessen Schema und bestehende Quelle, liest die führende lokale Datenbank und erzeugt mit dem unveränderten `SVOG_SYNC_SOURCE_ID` und `SVOG_SYNC_SECRET` einen neuen minimierten Ausgangssnapshot. Seine Sequenz ist `max(lokaler Ausgangsstand, beobachteter Empfängerstand, bisherige lokale Bestätigung)+1`. Als Zustellbestätigung bleibt ausschließlich die tatsächlich beobachtete Empfängersequenz gespeichert; der neue Snapshot bleibt dadurch ausstehend. Die vorherigen Berichtsdateien bleiben in einem Verzeichnis `.before-resync-ZEITSTEMPEL-UUID` erhalten. Der Befehl überträgt nichts, setzt keinen Empfänger zurück und startet keinen Dienst. Für die spätere Wiederaufnahme zuerst den unveränderten Empfänger starten, danach den lokalen Dienst; das Betriebswerkzeug dokumentiert und sichert diesen manuellen Eingriff.

## Pers�nliche Rechnungen

Alle folgenden Routen sind ausschlie�lich im lokalen Modus f�r `cashier` und `board` verf�gbar, einschlie�lich Lesen und PDF-Download. Antworten sind `Cache-Control: no-store`. Schreibzugriffe erfordern die oben genannten Origin-, Request- und CSRF-Pr�fungen.

- `GET /admin/invoices?personId=...` ? `{invoices:InvoiceSummary[]}`; Filter optional.
- `GET /admin/invoices/preview?personId=...&month=YYYY-MM` ? `InvoicePreview` unmittelbar (kein Wrapper). Enth�lt `previewToken`, Anschrift oder `null`, Positionen, `originalGross`, `paidBeforeIssue`, `total` und `previousInvoices`. Die Vorschau reserviert keine Nummer.
- `POST /admin/invoices` `{personId,month,previewToken}` ? `{invoice:InvoiceDetail}`. `previewToken` ist erforderlich, ebenso `Idempotency-Key` mit 16�128 sichtbaren ASCII-Zeichen. Veraltete Vorschau ergibt `409 PREVIEW_CHANGED`. Gleicher Schl�ssel und gleiche Person/Monat liefern dieselbe Rechnung; abweichende Wiederverwendung ergibt 409.
- `GET /admin/invoices/:id` ? `InvoiceDetail` unmittelbar; `GET /admin/invoices/:id/pdf` ? urspr�ngliche archivierte `application/pdf`-Bytes als Download.
- `POST /admin/invoices/:id/cancel` `{reason}` ? `{invoice:InvoiceDetail}`; Grund mit 1�1000 Zeichen und `Idempotency-Key` erforderlich. Original und Nummer bleiben erhalten.
- `GET /admin/people/:id/billing` ? `{profile:BillingProfile|null}`; `PATCH` derselben Route erh�lt direkt `{street,postalCode,city,country?,email?}` und liefert `{profile}`. Pflichtanschrift vor Ausstellung; keine Aufnahme in �ffentliche Bootstrap-Daten.

Typen werden aus `@svog/shared` exportiert. `InvoiceSummary` enth�lt `id,number,personId,month,issuedAt,dueOn,total,open,status` und optional `cancelReason`; Status ist `issued`, `paid` oder `cancelled`. Teilzahlung ist an `0 < open < total` erkennbar. `InvoiceDetail.snapshot` bewahrt den Ausstellungsstand; Betrag und urspr�ngliches PDF �ndern sich bei Zahlung oder Adress�nderung nicht. Positionsfelder `quantity,unitPrice,originalGross,paidBeforeIssue,amount` zeigen historische Bruttoposition und Abzug getrennt.

Leistungsmonat darf nicht zuk�nftig sein. Ber�cksichtigt werden offene, noch nicht berechnete Positionen bis zum Berliner Monatsende einschlie�lich �lterer Monate, abz�glich s�mtlicher wirksamer Zahlungen bis zur Ausstellung. Sp�tere Leistungsmonate bleiben ausgeschlossen. Offene fr�here Rechnungen stehen mit ihrem aktuellen Restbetrag nur informativ in `previousInvoices` und erh�hen `total` nicht. Nummernformat `GYYYYMM0001` bezieht sich auf den Ausstellungsmonat; F�lligkeit standardm��ig 14 Tage sp�ter.

`POST /payments` akzeptiert zus�tzlich `invoiceId?:string`. Referenz muss zu Person, offener Rechnung und Betrag passen; Teilzahlungen sind zul�ssig. Zugeordnete Zahlungen bedienen zuerst die Rechnungspositionen. Historische Bankzahlungen ohne Referenz und Barzahlungen bleiben wirksam und bedienen �lteste Schulden. Berichte z�hlen ausschlie�lich tats�chliche Zahlungseing�nge am Eingangsdatum. Ausstellung ist keine Zahlung. Schutzfehler `INVOICE_REQUIRES_CANCELLATION` verlangen vor Buchungskorrektur bzw. Aufhebung einer bereits bei Ausstellung ber�cksichtigten Zahlung das Storno der betroffenen Rechnung.

`createApplication` unterst�tzt `invoicing?:InvoiceIssuer`, `testEnvironment?:boolean` und `cookiePrefix?:string`. Cookie-Pr�fix muss `^[a-z][a-z0-9_]{0,30}$` entsprechen; daraus entstehen getrennte `<prefix>_admin`- und `<prefix>_account`-Cookies. Bootstrap enth�lt `testEnvironment:boolean`. Eine Testinstanz ben�tigt au�erdem getrennte Datenbank und Schl�ssel. Fehlende Ausstellerkonfiguration l�sst �brige Funktionen verf�gbar; Ausstellung meldet `ISSUER_REQUIRED`.

## Ergänzung Monatsgesamteinnahmen · 20.12.2026

`GET /reports/monthly?month=YYYY-MM` liefert zusätzlich `totalReceived` als sichere Ganzzahl in Eurocent. Es ist die Summe aus `totalCash` und `totalBank`, jeweils nach tatsächlichem Eingangsdatum im ausgewählten Berliner Kalendermonat. Eine Zahlung mit Rechnungsreferenz wird genau einmal gezählt. Rechnungsstellung und unbezahlter Verzehr erhöhen diese Summe nicht. Vorschau und PDF verwenden dieselbe Fachberechnung; die erste PDF-Seite zeigt alle drei Summen, die Detailtabellen bleiben nach Zahlungsart getrennt.

## Logische Personenlöschung · 20.12.2026

`Person.deleted?:boolean` kennzeichnet archivierte Personen im autorisierten Verwaltungszustand. `DELETE /people/:id` benötigt eine Kassierer-/Vorstandsitzung, die bestehenden Origin-/Request-/CSRF-Prüfungen und einen `Idempotency-Key`. Der Body ist `{}` oder leer. Erfolgsantwort: `{result:Person,state:State}` mit `result.deleted:true`. Saldo ungleich null (einschließlich Guthaben) ergibt `409 ACCOUNT_NOT_SETTLED`; offene wirksame Rechnungen ergeben `409 INVOICES_NOT_SETTLED`. Prüfungen, Löschflag, Sitzungswiderruf und `person.deleted`-Audit sind atomar; Wiederholungen erzeugen keine weitere Löschung.

Es werden keine Personen- oder Finanzzeilen physisch gelöscht. Gelöschte Personen fehlen in der öffentlichen Auswahl, bleiben jedoch in `/admin/state` zur Auflösung historischer Buchungen erhalten. PIN-Anmeldungen gegen gelöschte Personen werden abgewiesen. Neue fachliche Vorgänge gegen gelöschte Konten ergeben `409 PERSON_DELETED`; Rechnungslisten, Rechnungsdetails und archivierte PDFs bleiben abrufbar.
