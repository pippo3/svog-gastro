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

## Technologien und bewusste Versionsentscheidung

- Angular 21.2.27, Standalone Components und TypeScript 5.9.3
- Angular CLI/Build 21.2.33, CDK 21.2.14
- PrimeNG **21.1.10 Community**, PrimeUIX Themes **2.0.3**
- PrimeIcons 7, Chart.js 4.6.3
- Lokal gebündelte Inter Variable und Bricolage Grotesque
- CSS Custom Properties, Grid und Flexbox

PrimeNG 22 wurde geprüft. Diese neuere Hauptversion verlangt einen Lizenzschlüssel. Für den unabhängig ausführbaren Entwurf wird deshalb die stabile, MIT-lizenzierte Community-Linie 21 mit kompatiblem Angular verwendet. Die Original-Lizenzdatei wurde geprüft. Ein Wechsel zu 22 ist eine spätere bewusste Lizenzentscheidung; es werden keine Lizenzhinweise unterdrückt. Herstellerinformation: https://primeui.dev/licenses/community (Abschnitt Open Source Projects). Exakte Paketstände sind in `package-lock.json` festgehalten. Ein Backend und eine Datenbank sind ausdrücklich nicht enthalten.

## Projektstruktur

- `src/app/kiosk.ts` und `.html`: Personenauswahl, Gastanlage, Artikel und Mengen, Buchung, Erfolg und Inaktivität
- `src/app/public-account.ts` und `.html`: öffentliche Kontoübersicht für Mitglieder und Gäste, Monatsaufteilung und filterbarer Verlauf
- `src/app/admin.ts` und `.html`: Verwaltung, Konten, Zahlungen, Berichtigungen, Auswertungen und Demo-Einstellungen
- `src/app/domain.ts`: Typen, konsistente Beispieldaten, Berechnungen und Buchungsregeln
- `src/app/mock.service.ts`: lokaler Mock-Service mit Browser-Speicherung und Rücksetzen
- `src/app/date-range.ts`: inklusive Datumsgrenzen, Quartals-/Jahresvorgaben, Vergleichszeiträume und Diagrammabschnitte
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
- Öffentliche, rein lesende Kontoansicht ohne Anmeldung für Mitglieder und Gäste: auf der Startseite „Mein Verzehr & Konto“ wählen und den eigenen Namen auswählen. Alternativ aus der Artikelauswahl über „Mein Konto“ aufrufen. Auf den Namenskacheln werden keine Salden angezeigt.
- Kontogesamtstand mit Verzehr, erhaltenen Barzahlungen, offenem Betrag und Rest aus Vormonaten; monatliche Aufteilung sowie filterbarer Verlauf mit Einzelpositionen, Zahlungsdaten und Korrekturen. „Davon bezahlt“ pro Monat bezeichnet die Verrechnung auf die ältesten Forderungen, nicht den tatsächlichen Zahlungseingangsmonat.
- Die öffentliche Ansicht bietet keine Zahlungs- oder Bearbeitungsaktionen. Nach Inaktivität erfolgt eine Rückfrage und die Rückkehr zur Personenauswahl. Eine noch ungebuchte Artikelauswahl bleibt beim Wechsel zu „Mein Konto“ und zurück erhalten.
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
- Lokaler Browser-Speicher über Neuladen hinweg; Rücksetzen unter Einstellungen

## Beispieldaten und Grenzen

25 fiktive Mitglieder, 6 Gäste, 17 Artikel und sechs Monate Verzehr, Zahlungen und eine historische Korrektur. Alle Summen basieren auf derselben Buchungshistorie, Geldbeträge auf ganzzahligen Cent-Werten. Ein neues Demo-Dataset orientiert sich am Datum des Browsers. Wird es länger aufbewahrt, bleiben seine ursprünglichen Zeiträume bestehen; bei Bedarf zurücksetzen.

Es gibt keine Vorauszahlungen. Eine Korrektur, die wegen bereits erhaltener Zahlung ein Guthaben erzeugen würde, wird mit Erklärung abgelehnt; ein späterer Erstattungsprozess ist noch nicht spezifiziert. CSV ist ein verständlicher Export, keine abgestimmte Schnittstelle zu einem Buchhaltungsprogramm. Eigene Produktbilder und eine vollständige Lagerverwaltung sind nicht enthalten.

Speicherung findet nur im Browser (`localStorage`, Schlüssel `svog-design-v2-demo-1`) statt. Keine echten personenbezogenen Daten eingeben. Keine produktive Zugriffskontrolle, keine echte Geldtransaktion, keine API, kein Cloud-Hosting, keine Sicherungen oder Synchronisation. Löschen der Browserdaten entfernt die Demo-Änderungen. Im Online-Lesemodus werden dieselben lokalen Daten als Vorschau angezeigt, kein echter übertragener Datenstand.

## Prüfung

```powershell
npm.cmd run test:domain
npm.cmd run build
```

Die Rechenprüfungen decken Seed-Konsistenz, monatliche Restbeträge, Teil-/Vollzahlung, abgelehnte Vorauszahlung, historische Preise, Korrekturen, Stornos, öffentliche Monatsübersichten und flexible Datumsbereiche ab. Für Datumsbereiche werden inklusive Tagesgrenzen, Schaltjahre, Sommerzeit, Quartale und gleich lange Vergleichszeiträume geprüft. Zusätzlich werden Browser-Interaktionen, bekannte Jahres-/Quartalsvergleichswerte, Exporte, lokale Ressourcen sowie die vorgegebenen Tablet- und Desktopgrößen geprüft. Screenshots werden außerhalb des Quellprojekts als Ausgaben bereitgestellt.
