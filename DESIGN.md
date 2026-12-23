# UI/UX-Konzept und interaktiver Klickdummy

> Produktionsphase seit 13.12.2026: Die aktuelle Beauftragung ersetzt die historischen Vorgaben zum Klickdummy und separaten Entwurfsverzeichnis. Die Gestaltungs- und Bedienregeln dieser Datei gelten weiter. Frühere Entwürfe bleiben in der Git-Historie erhalten.

## 1. Zielsetzung

Erstelle auf Grundlage der bisherigen Projektanforderungen
einen modernen, vollständig interaktiven High-Fidelity-Klickdummy
für die digitale Getränke- und Speisenverwaltung des
SV OG Kaufungen 1951 e.V.

Analysiere zunächst den vorhandenen Klickdummy und die bereits
dokumentierten fachlichen Anforderungen.

Übernimm alle vorhandenen fachlichen Abläufe und verbessere
die Benutzeroberfläche grundlegend.

Der bestehende Klickdummy soll als Referenz erhalten bleiben.

Erstelle die neue Variante in einem separaten Projektverzeichnis.

In dieser Phase stehen ausschließlich Design, Benutzerführung
und Interaktion im Vordergrund.

Noch keine produktive Backend-Implementierung, Datenbank oder
Online-Synchronisation erstellen.

## 2. Corporate Design

Orientiere dich am bestehenden Corporate Design der Website

https://schaeferhunde-kaufungen.de/

Analysiere die Website hinsichtlich Farbgebung, Typografie,
Formsprache und visueller Identität.

Übertrage die Gestaltung auf eine moderne Verwaltungsanwendung.

### Verbindliche Farbpalette

Definiere sämtliche Farben zentral als CSS Design Tokens.

--color-primary: #1A3560;
--color-primary-dark: #0B1A33;
--color-accent: #CDBD9C;
--color-accent-dark: #76643F;
--color-background: #F6F2EA;
--color-surface: #FFFFFF;
--color-text: #0D1A2E;
--color-text-secondary: #48526A;

Ergänze harmonisch abgestimmte semantische Farben für
Erfolg, Warnungen, Fehler und Informationen.

Verwende Sandgold gezielt für Hervorhebungen und ausgewählte
Elemente. Auf goldenen Flächen ist dunkelblaue Schrift zu verwenden.

Vermeide eine übermäßige Verwendung von Akzentfarben.

### Vereinslogo

Das originale Vereinslogo befindet sich im lokalen Verzeichnis

C:\Users\Christian\Documents\SVOG Kaufungen\Bilder

Durchsuche dieses Verzeichnis nach dem passenden Vereinslogo
und prüfe die verfügbaren Varianten.

Bevorzuge eine SVG-Datei oder alternativ eine hochauflösende
PNG-Datei mit transparentem Hintergrund.

Kopiere das ausgewählte Logo in das lokale Assets-Verzeichnis
der Anwendung.

Das Logo muss unverändert und proportional dargestellt werden.

Keine Neugenerierung des Logos.
Keine absoluten Windows-Dateipfade im Anwendungscode.

### Typografie

- Inter Variable für Fließtexte und Bedienelemente
- Bricolage Grotesque für Hauptüberschriften
- Instrument Serif optional für dekorative Akzente
- Alle Schriftarten lokal einbinden
- Keine externen Schriftarten zur Laufzeit laden

## 3. Allgemeine Designsprache

Die Anwendung soll hochwertig, modern, freundlich,
übersichtlich und professionell wirken.

Orientiere dich an aktuellen Tablet-Anwendungen,
Selbstbedienungsterminals und modernen POS-Systemen.

Gestaltungsprinzipien

- Großzügige Weißräume
- Klare visuelle Hierarchie
- Warmer cremefarbener Hintergrund
- Weiße Inhaltsflächen
- Dunkelblaue Navigation
- Dezente goldene Akzente
- Abgerundete Ecken zwischen 12 und 16 Pixeln
- Dezente Schatten und feine Trennlinien
- Einheitliches 8-Pixel-Abstandsraster
- Konsistente Icons aus einer Icon-Bibliothek
- Kurze Animationen zwischen 150 und 250 ms
- Sichtbare Rückmeldungen bei jeder Interaktion
- Unterstützung für reduzierte Animationen

Vermeide

- Überladene Benutzeroberflächen
- Unnötige Farbverläufe
- Glassmorphism
- Übermäßige Schatten
- Emojis als funktionale Icons
- Kleine Bedienelemente
- Unnötige Bestätigungsdialoge
- Generisches Standarddesign einer UI-Library
- Große dekorative Elemente ohne funktionalen Nutzen

## 4. Tablet First und Barrierearmut

Die primäre Zielplattform ist ein gemeinsam genutztes Tablet
im Vereinsheim.

Optimiere die Anwendung insbesondere für folgende Auflösungen

- 1280 × 800 Pixel
- 1024 × 768 Pixel
- 800 × 1280 Pixel
- 1920 × 1080 Pixel für den Verwaltungsbereich

Hochformat und Querformat müssen unterstützt werden.

Vorgaben für die Selbstbedienung

- Touch-Flächen mindestens 56 × 56 CSS-Pixel
- Primäre Buttons mindestens 64 Pixel hoch
- Gut lesbare Schriftgrößen von 18 bis 24 Pixeln
- Hauptüberschriften zwischen 28 und 40 Pixeln
- Ausreichender Abstand zwischen Bedienelementen
- Keine Funktionen, die ausschließlich Hover benötigen
- Keine horizontale Seitennavigation durch Scrollen
- Ausreichende Farbkontraste gemäß WCAG 2.2 AA
- Statusinformationen zusätzlich durch Text oder Icons vermitteln
- Sichtbare Fokuszustände
- Bedienbarkeit mit Bildschirmtastatur berücksichtigen

## 5. Anwendungskonzept

Erstelle zwei deutlich voneinander getrennte Bereiche.

A. Selbstbedienung für Mitglieder und Gäste
B. Geschützter Verwaltungsbereich für Kassierer und Vorstand

Beide Bereiche verwenden dasselbe Corporate Design,
aber unterschiedliche Navigations- und Bedienkonzepte.

# A. Selbstbedienung

## 6. Startseite und Personenauswahl

Die Startseite soll unmittelbar zur Bedienung einladen.

Kopfbereich

- Vereinslogo
- SV OG Kaufungen
- Bezeichnung Getränke & Speisen
- Aktuelles Datum und Uhrzeit
- Dezent positionierter Zugang zur Verwaltung

Hauptbereich

- Freundliche Begrüßung
- Überschrift „Wer bist du?“
- Große Suchfunktion
- Übersichtliche Namenskacheln
- Alphabetische Sortierung
- Auswahl zwischen Mitgliedern und Gästen
- Gut sichtbare Funktion „Neuen Gast anlegen“

Jede Person erhält eine gut erkennbare Kachel mit Initialen,
Vorname und Nachname.

Auf der Startseite dürfen keine persönlichen Kontostände,
offenen Forderungen oder Zahlungsinformationen sichtbar sein.

## 7. Gäste anlegen

Erstelle einen übersichtlichen Dialog mit

- Vorname
- Nachname
- Validierung der Pflichtfelder
- Hinweis bei möglichen Dubletten
- Abbrechen
- Gast anlegen

Nach erfolgreicher Anlage direkt zur Artikelauswahl wechseln.

## 8. Artikel- und Getränkeauswahl

Dies ist die wichtigste Ansicht der Anwendung.

Erstelle ein modernes, touchoptimiertes Kachelsystem.

Im Querformat

- Artikelauswahl auf etwa 70 Prozent der verfügbaren Breite
- Aktuelle Buchungsübersicht auf etwa 30 Prozent
- Dauerhaft erreichbare Buchungsaktion

Im Hochformat

- Artikelauswahl über die gesamte Breite
- Fixierte Zusammenfassung am unteren Bildschirmrand
- Aufklappbare Buchungsübersicht

Kopfbereich

- Name der ausgewählten Person
- Funktion „Person wechseln“
- Funktion „Abbrechen“

Beispielhafte Kategorien

- Alle Artikel
- Alkoholfreie Getränke
- Bier
- Heißgetränke
- Speisen
- Sonstiges

Übernimm vorhandene Artikel und Kategorien aus dem Projekt.

Jede Artikelkachel enthält

- Passendes lokal verfügbares Produktbild oder Illustration
- Artikelbezeichnung
- Gebindegröße, sofern vorhanden
- Einzelpreis
- Aktuell ausgewählte Menge
- Große Plus- und Minus-Schaltflächen

Ein Antippen der Artikelkachel erhöht die Menge um eins.

Ausgewählte Artikel werden durch eine deutliche Umrandung,
eine Mengenanzeige und einen goldenen Akzent hervorgehoben.

Die Buchungsübersicht enthält

- Ausgewählte Artikel
- Menge
- Einzelpreis und Positionssumme
- Möglichkeit zur Mengenkorrektur
- Möglichkeit zum Entfernen
- Gesamtsumme
- Großen Button „Jetzt buchen“

Die Gesamtsumme wird unmittelbar aktualisiert.

Es gibt keine Bezahlfunktion in der Selbstbedienung.
Sämtliche Beträge werden nachträglich abgerechnet.

## 9. Buchungsbestätigung

Nach erfolgreicher Buchung erscheint eine gut erkennbare
Bestätigungsansicht mit

- Erfolgssymbol
- Persönlicher Ansprache
- Gebuchten Artikeln
- Gesamtbetrag der aktuellen Buchung
- Button „Fertig“

Nach fünf Sekunden automatisch zur Personenauswahl zurückkehren.

Alle personenbezogenen Informationen der vorherigen Buchung
aus der Selbstbedienungsansicht entfernen.

Mehrfachbuchungen durch schnelles mehrfaches Antippen verhindern.

Bei Inaktivität während einer noch offenen Buchung eine
Rückfrage mit Countdown anzeigen.

# B. Verwaltungsbereich

## 10. Navigation und Layout

Erstelle ein professionelles, modernes Administrationsdashboard.

Verwende eine dunkelblaue, einklappbare Sidebar mit Vereinslogo,
einheitlichen Icons und eindeutigen Beschriftungen.

Aktive Navigationseinträge erhalten einen goldenen Akzent.

Menüpunkte

- Dashboard
- Mitglieder
- Gäste
- Artikel und Preise
- Buchungen
- Mitgliederkonten
- Barzahlungen
- Auswertungen
- Einstellungen
- Zurück zur Selbstbedienung
- Abmelden

Der Zugang wird im Klickdummy über eine simulierte
Anmeldung demonstriert.

## 11. Dashboard

Erstelle eine übersichtliche Startseite mit Kennzahlen.

- Umsatz im aktuellen Monat
- Offene Forderungen insgesamt
- Erhaltene Barzahlungen
- Anzahl der Buchungen
- Anzahl der Personen mit offenen Beträgen

Ergänze aussagekräftige Diagramme für

- Umsatzentwicklung
- Meistverbrauchte Artikel
- Verbrauch nach Kategorien
- Entwicklung offener Forderungen

Darunter eine Tabelle mit den letzten Buchungen.

Kennzahlen und Diagramme müssen auf konsistenten
Beispieldaten basieren.

## 12. Mitgliederkonten

Erstelle eine durchsuchbare und sortierbare Tabelle.

Spalten

- Name
- Verzehr
- Zahlungen
- Offener Betrag
- Letzte Buchung
- Status
- Aktionen

Über eine Detailansicht sollen folgende Informationen
sichtbar sein

- Aktueller Kontostand
- Monatsübergreifende Buchungshistorie
- Einzelne Verzehrpositionen
- Teilzahlungen
- Korrekturbuchungen
- Zahlungsübersicht

Offene Beträge müssen über Monatsgrenzen hinweg
erhalten bleiben.

Barzahlungen und Teilzahlungen sollen im Klickdummy
interaktiv erfasst werden können.

## 13. Weitere Verwaltungsfunktionen

Erstelle funktionsfähige Ansichten und Dialoge für

- Mitglieder anlegen und bearbeiten
- Gäste verwalten
- Artikel anlegen und bearbeiten
- Artikel aktivieren und deaktivieren
- Preise ändern
- Buchungen korrigieren
- Buchungen stornieren
- Barzahlungen erfassen
- Zeitraum auswählen
- Auswertungen filtern
- Daten herunterladen

Historische Buchungen behalten ihren ursprünglich
gebuchten Einzelpreis.

Korrekturen müssen nachvollziehbar dargestellt werden.

## 14. Technische Umsetzung des Klickdummys

Bevorzugter Technologie-Stack

- Angular mit Standalone Components
- TypeScript
- PrimeNG
- PrimeIcons
- Chart.js
- CSS Custom Properties
- CSS Grid und Flexbox

Verwende aktuelle, stabile und miteinander kompatible Versionen.

Erstelle ein eigenes PrimeNG Theme auf Basis der
definierten Vereinsfarben.

Nutze wiederverwendbare Komponenten.

Trenne UI-Komponenten, Beispieldaten und Anwendungslogik
sauber voneinander.

Simuliere die Datenhaltung über einen lokalen Mock-Service.

Änderungen an Beispieldaten sollen während der Nutzung
erhalten bleiben und zurückgesetzt werden können.

Keine externen CDN-Abhängigkeiten.
Keine externen Bildquellen zur Laufzeit.
Keine externen API-Aufrufe.
Keine produktiven personenbezogenen Daten.

Die gebaute Anwendung muss vollständig ohne Internet
im lokalen Netzwerk funktionieren.

## 15. Beispieldaten

Verwende realistische, fiktive Beispieldaten.

- 25 Mitglieder
- Mindestens 5 Gäste
- Mindestens 15 Artikel
- Unterschiedliche Kategorien und Preise
- Buchungen aus mehreren Monaten
- Vollständig bezahlte Konten
- Teilweise bezahlte Konten
- Offene Forderungen
- Korrekturbuchungen

Alle Beträge müssen rechnerisch konsistent sein.

Verwende deutsche Datums- und Währungsformate.

## 16. Qualitätssicherung

Nutze die verfügbaren Frontend- und Browser-Testwerkzeuge.

Teste alle wesentlichen Interaktionen selbstständig.

Prüfe insbesondere

- Darstellung im Hoch- und Querformat
- Touch-Bedienbarkeit
- Lesbarkeit und Kontraste
- Funktionierende Navigation
- Buchung mehrerer Artikel
- Mengenkorrekturen
- Gastanlage
- Teilzahlungen
- Monatsübergreifende Kontostände
- Responsive Tabellen
- Darstellung bei fehlenden Daten
- Fehlermeldungen und Validierung
- Offline-Betrieb ohne externe Ressourcen

Erstelle Screenshots der wichtigsten Ansichten und
überprüfe diese visuell.

Verbessere das Layout selbstständig, wenn Elemente
abgeschnitten sind, überlappen oder unruhig wirken.

## 17. Erwartetes Ergebnis

Liefere einen lokal ausführbaren, vollständig interaktiven
High-Fidelity-Klickdummy.

Der Klickdummy soll bereits den visuellen Eindruck einer
fertigen, professionellen Anwendung vermitteln.

Alle sichtbaren wesentlichen Bedienelemente sollen
funktionieren und die vorgesehenen Abläufe demonstrieren.

Dokumentiere abschließend

- Verwendete Technologien
- Projektstruktur
- Startanleitung
- Design Tokens
- Verfügbare Demo-Zugangsdaten
- Umgesetzte Funktionen
- Noch simulierte Funktionen

Beginne nach der Analyse direkt mit der Umsetzung.

### Anwendungslogo und Dokumentlogo · 23.12.2026

Die Anwendungsoberfläche verwendet die unveränderte lokale Datei `apps/web/public/assets/platzpause-logo-v1.png` für Selbstbedienung, Anmeldung und Verwaltung. Die breite Wortmarke wird proportional angezeigt und erhält in der dunkelblauen Sidebar einen hellen Hintergrund. Bei eingeklappter oder schmaler Sidebar erscheint das vollständige Logo stattdessen in der hellen Kopfzeile. Für Belegvorschauen und sämtliche generierten PDFs bleibt das ursprüngliche Vereinslogo unter `assets/vereinslogo.png` erhalten; Rechnungen verwenden weiterhin das getrennte Backend-Asset. Das Anwendungslogo ersetzt keine Dokumentressource und benötigt keine externe Verbindung.
