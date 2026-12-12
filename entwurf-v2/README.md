# SV OG Kaufungen – Getränke & Speisen, Entwurf 2

Separater, interaktiver High-Fidelity-Entwurf nach `../DESIGN.md`. Der erste Click-Dummy (`../index.html`) bleibt unverändert erhalten.

## Starten

Node.js und npm werden für Entwicklung und Build benötigt. Im Verzeichnis `C:\git\verein\entwurf-v2`:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run preview
```

Anschließend http://127.0.0.1:4200 öffnen. Für die Entwicklung: `npm.cmd start`.

Die fertig gebaute Anwendung liegt unter `dist/verein/browser`. Sie enthält sämtliche Bilder, Schriftarten und Bibliotheken und braucht zur Laufzeit kein Internet. Ein lokaler HTTP-Server wird benötigt; die HTML-Datei nicht per Doppelklick als `file://` öffnen. Der beigefügte Vorschau-Server bindet ausschließlich an den eigenen Rechner. Für einen späteren Tablet-Test im lokalen Netzwerk muss ein geeigneter lokaler Host verwendet werden; dies ist noch keine Raspberry-Pi-Installation.

## Demo-Anmeldung

- Benutzername: **kasse**, Passwort: **verein1951**
- Alternativ Benutzername: **vorstand**, dasselbe Passwort

Die Anmeldung ist eine sichtbare Simulation im Browser, keine Sicherheitsgrenze. Beide Demo-Rollen dürfen die Verwaltung bedienen. Nach zehn Minuten ohne Eingabe wird abgemeldet.

### Persönliche Konto-PINs

„Mein Verzehr & Konto“ und „Mein Konto“ in der Artikelauswahl verlangen nach der Namensauswahl einen vierstelligen PIN. Neue Mitglieder erhalten zunächst die letzten vier Ziffern ihrer SV-Mitgliedsnummer; führende Nullen bleiben erhalten. Gäste können optional eine vorhandene SV-Mitgliedsnummer angeben und erhalten denselben Start-PIN. Ohne Mitgliedsnummer legen Gäste einen eigenen vierstelligen PIN mit Wiederholung fest.

Im eigenen geöffneten Konto lässt sich der PIN unter „PIN ändern“ mit bisherigem PIN und bestätigtem neuen PIN ändern. In der Verwaltung werden SV-Mitgliedsnummern bei Mitgliedern verpflichtend erfasst. Eine Änderung der Mitgliedsnummer setzt einen bereits gewählten PIN nicht automatisch zurück. Kassierer/Vorstand können ihn ausdrücklich auf die letzten vier Ziffern zurücksetzen; für Gäste ist alternativ ein neuer PIN eingebbar. Die Übernahme eines Gastes als Mitglied öffnet deshalb das Personenformular zur Ergänzung der Mitgliedsnummer und erhält einen bereits vorhandenen Gast-PIN.

Fiktive Demo-Beispiele nach einem frischen Start beziehungsweise Demo-Reset:

| Person | Demo-SV-Mitgliedsnummer | Start-PIN |
|---|---|---|
| Thomas Weber | 41001000 | 1000 |
| Sabine Fischer | 41001001 | 1001 |
| Lena Bergmann, Gast | keine | 6001 |

Die Start-PINs gelten nur, solange sie nicht geändert oder zurückgesetzt wurden. Bestehende Demo-Personen werden unter Erhalt ihrer Buchungen und Zahlungen ergänzt. Konten ohne bekannten PIN und ohne hinterlegte Mitgliedsnummer bleiben gesperrt, bis die Verwaltung den Zugang eingerichtet hat. Es gibt keinen pauschalen PIN für solche Alt-Konten.

PINs werden als gesalzene PBKDF2-SHA-256-Prüfwerte gespeichert; Klartext-PINs werden nicht persistiert. Fünf falsche Eingaben führen im Demo-Ablauf zu einer 30-sekündigen Pause. Freischaltungen bleiben ausschließlich im Arbeitsspeicher, sind an Person und PIN-Prüfwert gebunden und werden beim Verlassen der Kontoansicht verworfen. Die bestehende Inaktivitätswarnung schließt auch eine geöffnete Kontoansicht.

**Grenze des Click-Dummys:** Die PIN-Abfrage demonstriert die Benutzerführung, ist keine produktive Zugriffskontrolle. Die vollständigen fiktiven Verzehrdaten liegen weiterhin im Browser und wären mit Entwicklerwerkzeugen zugänglich. Für echte personenbezogene Daten muss der Raspberry Pi den PIN prüfen und ausschließlich die jeweils autorisierten Kontodaten ausliefern. Die hier verwendete Web-Crypto-Funktion benötigt `localhost` oder HTTPS; ein späterer Tablet-Test über eine normale unverschlüsselte LAN-Adresse ist damit noch nicht vorgesehen.

## Technologien und bewusste Versionsentscheidung

- Angular 21.2.27, Standalone Components und TypeScript 5.9.3
- Angular CLI/Build 21.2.33, CDK 21.2.14
- PrimeNG **21.1.10 Community**, PrimeUIX Themes **2.0.3**
- PrimeIcons 7, Chart.js 4.6.3
- pdfmake 0.3.16 für den PDF-Export mit lokal eingebetteten Roboto-Schriften
- Lokal gebündelte Inter Variable und Bricolage Grotesque
- CSS Custom Properties, Grid und Flexbox

PrimeNG 22 wurde geprüft. Diese neuere Hauptversion verlangt einen Lizenzschlüssel. Für den unabhängig ausführbaren Entwurf wird deshalb die stabile, MIT-lizenzierte Community-Linie 21 mit kompatiblem Angular verwendet. Die Original-Lizenzdatei wurde geprüft. Ein Wechsel zu 22 ist eine spätere bewusste Lizenzentscheidung; es werden keine Lizenzhinweise unterdrückt. Herstellerinformation: https://primeui.dev/licenses/community (Abschnitt Open Source Projects). Exakte Paketstände sind in `package-lock.json` festgehalten. Ein Backend und eine Datenbank sind ausdrücklich nicht enthalten.

## Projektstruktur

- `src/app/kiosk.ts` und `.html`: Personenauswahl, Gastanlage, Artikel und Mengen, Buchung, Erfolg und Inaktivität
- `src/app/public-account.ts` und `.html`: persönliche Kontoübersicht für Mitglieder und Gäste, PIN-Änderung, Monatsaufteilung und filterbarer Verlauf
- `src/app/pin.ts` und `account-access.service.ts`: PIN-Regeln, gehashte Prüfwerte, Demo-Zugangsfreigabe, Altbestands-Ergänzung und Fehlversuchspause
- `src/app/admin.ts` und `.html`: Verwaltung, Konten, Zahlungen, Berichtigungen, Auswertungen und Demo-Einstellungen
- `src/app/domain.ts`: Typen, konsistente Beispieldaten, Berechnungen und Buchungsregeln
- `src/app/mock.service.ts`: lokaler Mock-Service mit Browser-Speicherung und Rücksetzen
- `src/app/date-range.ts`: inklusive Datumsgrenzen, Quartals-/Jahresvorgaben, Vergleichszeiträume und Diagrammabschnitte
- `src/app/monthly-receipt.ts`, `monthly-receipt.component.ts` und `.html`: Monatsbeleg nach tatsächlichem Zahlungsdatum, Vorschau und Monatsauswahl
- `src/app/receipt-pdf.ts`: lokaler PDF-Export mit eingebetteten Schriftarten, Original-Logo, wiederholten Tabellenköpfen und Seitenzahlen
- `src/app/ui.ts`: gemeinsame Icons und deterministische Produktillustrationen
- `src/theme.ts`: eigenes PrimeNG-Preset auf Basis Aura
- `src/styles.css`: zentrale Design Tokens, Komponentenstile und responsive Layouts
- `public/assets/vereinslogo.png`: unveränderte Originaldatei aus dem Vereinsbestand
- `tests/domain.test.ts`: unabhängige Rechen- und Buchungsprüfungen

## Design Tokens

Alle Oberflächenfarben sind in `src/styles.css` zentral definiert. Das Theme übernimmt die Vereinsfarben für PrimeNG.

| Token | Wert |
|---|---|
| `--color-primary` | `#1A3560` |
| `--color-primary-dark` | `#0B1A33` |
| `--color-accent` | `#CDBD9C` |
| `--color-accent-dark` | `#76643F` |
| `--color-background` | `#F6F2EA` |
| `--color-surface` | `#FFFFFF` |
| `--color-text` | `#0D1A2E` |
| `--color-text-secondary` | `#48526A` |

Ergänzt um semantische Erfolgs-, Warn-, Fehler- und Informationsfarben und Farben für lokale SVG-Produktillustrationen. Ecken 12/16 Pixel; grundlegendes Abstandsraster 8 Pixel; Interaktionsdauer 180 ms mit Unterstützung für reduzierte Animationen. Selbstbedienungs-Touchziele mindestens 56 × 56 Pixel, primäre Aktionen mindestens 64 Pixel hoch.

## Interaktive Funktionen

- Alphabetische Personenwahl, Suche und Filter für Mitglieder/Gäste, keine Kontostände auf den Start-Namenskacheln
- Persönliche, rein lesende Kontoansicht mit PIN-Abfrage für Mitglieder und Gäste: auf der Startseite „Mein Verzehr & Konto“ wählen, den eigenen Namen auswählen und den PIN eingeben. Alternativ aus der Artikelauswahl über „Mein Konto“ aufrufen. Vor erfolgreicher PIN-Prüfung werden keine Kontodetails gerendert.
- Kontogesamtstand mit Verzehr, erhaltenen Barzahlungen, offenem Betrag und Rest aus Vormonaten; monatliche Aufteilung sowie filterbarer Verlauf mit Einzelpositionen, Zahlungsdaten und Korrekturen. „Davon bezahlt“ pro Monat bezeichnet die Verrechnung auf die ältesten Forderungen, nicht den tatsächlichen Zahlungseingangsmonat.
- Die persönliche Ansicht bietet keine Zahlungs- oder Buchungskorrekturaktionen, aber eine eigene PIN-Änderung. Nach Inaktivität erfolgt eine Rückfrage und die Rückkehr zur Personenauswahl. Eine noch ungebuchte Artikelauswahl bleibt beim Wechsel zu „Mein Konto“ und zurück erhalten; jeder erneute Kontoaufruf fragt den PIN ab.
- Spontane Gastanlage mit Pflichtfeldern und Dublettenhinweis
- Artikelkacheln mit lokal gerenderten Illustrationen und Plus/Minus, Mengenanzeige und Auswahlübersicht
- Hochformat: fixierter Buchungsabschluss und aufklappbare Auswahl
- Einmalige Buchung, persönliche Bestätigung und automatische Rückkehr nach fünf Sekunden
- Nach 90 Sekunden Inaktivität in einer offenen Auswahl: Rückfrage, danach 20 Sekunden bis zum Verwerfen
- Verwaltungsdashboard mit vier Diagrammen und konsistenten Kennzahlen
- Mitglieder und Gäste anlegen/bearbeiten, Gäste zum Mitglied übernehmen
- Artikel anlegen, bearbeiten, aktivieren/deaktivieren; neue Preise ändern historische Einzelpreise nicht
- Durchsuchbare/sortierbare Konten, monatliche Restbeträge nach Verrechnung auf älteste Forderungen
- Bar- und Teilzahlungen, Validierung gegen Vorauszahlung; Zahlungsdatum und Demo-Verantwortlicher
- Korrekturen und Stornos mit Begründung; Originalbuchung bleibt nachvollziehbar erhalten
- Freie Von-/Bis-Daten mit Kalendereingabe in Dashboard, Auswertungen, Buchungen und Barzahlungen. Schnellauswahl für aktuellen Monat, Vormonat, aktuelles Quartal, aktuelles Jahr und Vorjahr. Freie Eingaben werden mit „Übernehmen“ angewendet; ungültige Daten verändern die angewendete Auswahl nicht.
- Optionaler Vergleich mit dem Vorjahreszeitraum, dem direkt vorhergehenden gleich langen Zeitraum oder frei eingegebenen Vergleichsdaten. Kennzahlen und Artikelmengen/-umsätze werden nebeneinander mit absoluten und prozentualen Abweichungen für die Kennzahlen gezeigt. Fehlende Verzehrdaten werden ausdrücklich benannt; eine prozentuale Veränderung ohne Basis wird nicht erfunden.
- Die Diagramme beziehen sich auf die angewendete Auswahl. Kurze Zeiträume werden nach Tagen, längere nach Monaten beziehungsweise Jahresabschnitten dargestellt. Datumsgrenzen sind einschließlich des gewählten Endtags und beziehen sich auf die lokale Kalenderzeit des Browsers. Der Gesamtbetrag offener Mitgliedskonten bleibt ausdrücklich über alle Monate bestehen.
- Kategorienfilter und CSV-Downloads inklusive Kontoaufstellung. Die gefilterten Exporte nennen ihren Zeitraum; Artikel-Exporte enthalten bei aktiviertem Vergleich auch die Vergleichsdaten und Werte.
- Simulierter Online-Lesemodus mit Dashboard und Auswertungen
- Verwaltungsbereich „Monatsbeleg“: Auswahl eines Kalendermonats, Summe tatsächlicher Barzahlungseingänge und Liste ausschließlich der in diesem Monat zahlenden Mitglieder/Gäste. Je Person werden Verzehr des ausgewählten Monats, erhaltener Betrag und Anzahl der Zahlungen gezeigt. Ein separater Verlauf enthält die einzelnen Zahlungseingänge.
- Direkter PDF-Download des monatlichen Einnahmenbelegs. Die PDF-Bibliothek pdfmake 0.3.16 und ihre Roboto-Schriften sind lokal gebündelt und werden erst bei Bedarf geladen. Der Download benötigt keine externe Verbindung und funktioniert auch für Monate ohne Zahlungseingänge.
- Lokaler Browser-Speicher über Neuladen hinweg; Rücksetzen unter Einstellungen

## Beispieldaten und Grenzen

### Monatsbeleg für die Buchhaltung

Unter **Verwaltung → Monatsbeleg** den Berichtsmonat auswählen und **PDF herunterladen** anklicken. Maßgeblich ist ausschließlich das Datum des tatsächlich erfassten Zahlungseingangs in der Zeitzone Europe/Berlin, vom ersten bis zum letzten Kalendertag einschließlich. Der Monat ist unabhängig vom allgemeinen Dashboard-Zeitraumfilter auswählbar.

Die Einnahmensumme ist die Summe der erfassten Barzahlungen dieses Monats. Teilzahlungen und mehrere Zahlungen derselben Person werden addiert. Auch Zahlungen auf Verzehr aus Vormonaten zählen dazu. Personen ohne Zahlung im ausgewählten Monat erscheinen nicht in der Zahlendenliste. Gäste werden gleich behandelt. Wer zwar bezahlt hat, aber in diesem Monat keinen Verzehr hatte, erscheint mit 0,00 Euro Monatsverzehr und seinem tatsächlich gezahlten Betrag.

Der Verzehr im Monat wird in einer eigenen Spalte ausgewiesen; dieser Wert ist nicht automatisch der bezahlte Betrag. Zusätzlich enthält der Beleg den gesamten gebuchten Monatsverzehr aller Personen als ausdrücklich getrennte Zusatzinformation, entsprechend der Dashboard-Auswertung ohne Kategorienfilter. Stornierte Verzehrbuchungen werden nicht als gültiger Verzehr gezählt. Die Monatsvorschau zeigt ergänzend auch die Verteilung nach Kategorien.

Das PDF enthält Vereinslogo, Berichtsmonat, Zahlungszeitraum, Monatsreferenz `GASTRO-JJJJ-MM`, Erstellzeitpunkt und erstellende Demo-Rolle, Einnahmensumme, Zahlendenliste und eine Anlage mit Datum, Person, Betrag, Zahlungsreferenz und erfassender Rolle für jeden einzelnen Geldeingang. Tabellenköpfe werden bei Seitenwechseln wiederholt. Mitgliedsnummern und PIN-Prüfwerte werden nicht übernommen.

Ein Export ist ein Schnappschuss des aktuellen Demo-Datenstands. Die Monatsreferenz bezeichnet den Zeitraum, nicht einen unveränderlich archivierten Beleg. Eine steuerliche Aufteilung, Kontierung, Belegsperre oder direkte Übertragung in eine Buchhaltungssoftware ist noch nicht implementiert. Die PDFs sind wegen der fiktiven Daten ausdrücklich als DEMO gekennzeichnet. Bei einer fehlerhaften oder nicht zuordenbaren Zahlung wird die Erstellung mit einer Fehlermeldung unterbunden.

pdfmake verwendet ein CommonJS-Browserbundle. Die entsprechenden Angular-Optimierungshinweise sind bekannt; PDF-Erzeugung und Schriftdateien liegen in separaten, erst beim Export geladenen Chunks.

### Allgemeine Demo-Grenzen

25 fiktive Mitglieder, 6 Gäste, 17 Artikel und sechs Monate Verzehr, Zahlungen und eine historische Korrektur. Alle Summen basieren auf derselben Buchungshistorie, Geldbeträge auf ganzzahligen Cent-Werten. Ein neues Demo-Dataset orientiert sich am Datum des Browsers. Wird es länger aufbewahrt, bleiben seine ursprünglichen Zeiträume bestehen; bei Bedarf zurücksetzen.

Es gibt keine Vorauszahlungen. Eine Korrektur, die wegen bereits erhaltener Zahlung ein Guthaben erzeugen würde, wird mit Erklärung abgelehnt; ein späterer Erstattungsprozess ist noch nicht spezifiziert. CSV ist ein verständlicher Export, keine abgestimmte Schnittstelle zu einem Buchhaltungsprogramm. Eigene Produktbilder und eine vollständige Lagerverwaltung sind nicht enthalten.

Speicherung findet nur im Browser (`localStorage`, Schlüssel `svog-design-v2-demo-1`) statt. Keine echten personenbezogenen Daten eingeben. Keine produktive Zugriffskontrolle, keine echte Geldtransaktion, keine API, kein Cloud-Hosting, keine Sicherungen oder Synchronisation. Löschen der Browserdaten entfernt die Demo-Änderungen. Im Online-Lesemodus werden dieselben lokalen Daten als Vorschau angezeigt, kein echter übertragener Datenstand.

## Prüfung

```powershell
npm.cmd run test:domain
npm.cmd run build
```

Die Rechenprüfungen decken Seed-Konsistenz, monatliche Restbeträge, Teil-/Vollzahlung, abgelehnte Vorauszahlung, historische Preise, Korrekturen, Stornos, persönliche Monatsübersichten, PIN-Regeln und flexible Datumsbereiche ab. Für Datumsbereiche werden inklusive Tagesgrenzen, Schaltjahre, Sommerzeit, Quartale und gleich lange Vergleichszeiträume geprüft. Die Monatsbeleg-Prüfungen unterscheiden Zahlung und Verzehr, beziehen ältere Forderungen und Teilzahlungen ein und schließen nicht zahlende Personen aus. Zusätzlich werden Browser-Interaktionen, bekannte Jahres-/Quartalsvergleichswerte, Exporte, lokale Ressourcen sowie die vorgegebenen Tablet- und Desktopgrößen geprüft. PDF-Dateien werden auf Text, Beträge, Namen, Seitenzahlen und A4-Format geprüft und mit Poppler für eine Sichtkontrolle gerendert. Screenshots und Beispiel-PDFs werden außerhalb des Quellprojekts als Ausgaben bereitgestellt.

### Barzahlung und Banküberweisung

Unter **Verwaltung → Zahlungen → Zahlung erfassen** die Zahlungsart wählen. Als Banküberweisung wird ausschließlich ein bereits auf dem Vereinskonto eingegangener Betrag bestätigt. Das Eingangsdatum ist auswählbar (keine zukünftigen Daten); damit kann auch ein nachträglich erfasster Kontoauszug dem richtigen Monat zugeordnet werden. Beide Methoden reduzieren den offenen Betrag und gleichen ältere Forderungen zuerst aus. Zahlungsübersicht, persönliches Konto und CSV zeigen die Zahlungsart.

Dashboard und Vergleichswerte für Barzahlungen zählen ausschließlich Bargeld. Im Monatsbeleg sind Barzahlungen die Hauptsumme. Banküberweisungen stehen separat mit eigener Summe, Personen, Monatsverzehr und Einzelzahlungen zur Kenntnisnahme. Es gibt keine Addition der Überweisungen zur Bargeldsumme. Eine Person mit beiden Zahlungsarten erscheint in beiden Abschnitten; ihr Monatsverzehr darf deshalb nicht doppelt addiert werden. Bestehende Demo-Zahlungen ohne Zahlungsart gelten weiterhin als Barzahlungen. Neue Beispieldaten enthalten auch Überweisungen.

Das PDF verwendet weiße Hintergründe, dunkle Schrift und dezente Tabellenlinien für einen sparsamen Ausdruck. Auf der ersten Seite steht rechts unter der Einnahmensumme ein freies, dezent umrandetes Feld von 62,5 × 20 mm für den Buchungsstempel. Es steht vor der variablen Personenliste und bleibt deshalb auch bei mehrseitigen Berichten auf Seite 1. Keine automatische Bankanbindung; die Verwaltung bestätigt den Eingang manuell.
