# PlatzPause · UI/UX-Audit vom 30.12.2026

**SVOG Gastro – Selbstbedienung und Verwaltung**
Die wichtigste Korrektur betrifft den Start ohne erreichbaren Vereinsserver. Die Oberfläche verwechselt fehlende Daten mit einer erfolglosen Suche. In der Verwaltung ist auf kleinen Geräten vor allem der Weg zur Zahlung zu lang. Das bestehende Vereinsdesign kann bleiben.

## Methode und Aussagekraft

Lokaler Angular-Build, Express und SQLite im Arbeitsspeicher, ausschließlich synthetische Daten (ein Mitglied, ein Artikel, eine Buchung über 1,50 €). Edge über Playwright. Keine Produktivdaten, keine externen Dienste für Anwendungsdaten. Maßstab: [Designvorgaben](../DESIGN.md), [Projektregeln](../AGENTS.md) und UI-Skills-MCP (Baseline UI, Fixing Accessibility).

Für Personenauswahl, Artikelauswahl mit Warenkorb, persönliches Konto und elf Verwaltungsseiten wurde die Dokumentbreite bei 390 × 844, 800 × 1280, 1024 × 768, 1280 × 800 und 1920 × 1080 CSS-Pixeln gemessen. Keine der 70 Kombinationen erforderte horizontales Scrollen der **gesamten Seite**. Das schließt abgeschnittene Inhalte innerhalb von Tabellen nicht aus. Visuelle Stichproben auf Smartphone und im Querformat; keine vollständige Sichtprüfung aller Größen.

Getestet: Start mit leerer Datenbank, Suche ohne Treffer, Buchung und Bestätigung, falsche und richtige PIN, Konto, Verwaltungsanmeldung, Navigation, Rechnungsauswahl, verzögerter und abgebrochener Startabruf. Tastaturstichprobe mit Tab und Escape. Keine vollständige WCAG-Prüfung.

## Priorisierte Befunde

### 1 · Hoch – Serverausfall sieht aus wie ein leerer Mitgliederbestand

**Reproduktion:** Den Abruf von `/api/v1/bootstrap` beim ersten Laden verzögern und abbrechen. Zunächst erscheint „Vereinsserver wird geladen …“. Danach zeigt die Seite „0 Personen“, „Niemand gefunden“ und „Neuen Gast anlegen“. Der Hinweis „Der Vereinsserver ist nicht erreichbar“ mit „Erneut verbinden“ liegt bei 1280 × 800 unten rechts teilweise über dem Hilfetext. Im [Kiosk-Fußbereich](../apps/web/src/app/kiosk.html#L12) ist auch für den Fehler ein Häkchen vorgesehen.

**Risiko:** Gäste oder Mitglieder können annehmen, sie müssten neu angelegt werden. Eine erfolgreiche Speicherung bei Serverausfall wurde nicht beobachtet.

**Empfehlung:** Ohne erfolgreichen Erstabruf statt der Trefferliste einen dauerhaften Fehlerbereich mit Warnsymbol und „Erneut verbinden“ zeigen. Keine Neuanlage anbieten, bis der Bestand bekannt ist. Bei späterem Ausfall vorhandene Daten als möglicherweise veraltet kennzeichnen. Fehlendes Internet allein ist kein Serverausfall.

**Abnahme:** Erststart ohne Server, Wiederverbindung, gültige leere Liste und erfolglose Suche ergeben vier unterscheidbare Zustände. Kein Hinweis verdeckt Text oder Aktionen.

### 2 · Hoch – Offener Betrag und Zahlung auf Mobilgeräten schwer auffindbar

**Reproduktion:** Verwaltung → Mitgliederkonten bei 390 × 844. Die Tabelle ist 800 px breit, sichtbar sind 268 px. „Offen“, „Status“ und „Zahlung erfassen“ liegen rechts außerhalb der ersten Ansicht. Der Scrollcontainer hat tabIndex −1; das allein beweist keine vollständige Tastaturblockade.

**Empfehlung:** Auf schmalen Geräten je Person zuerst Name, offenen Betrag und „Zahlung erfassen“ anzeigen. Verzehr, Zahlungen und letzte Buchung über Details zugänglich machen. Breite Tabellen auf Desktop beibehalten. Die [persönliche Kontoübersicht](../apps/web/src/app/public-account.html#L15) liefert bereits ein Muster für beschriftete, fokussierbare Scrollbereiche.

**Abnahme:** Bei 390 px sind Person, offener Betrag und Einstieg zur Zahlung ohne seitliches Wischen erkennbar. Tab und Enter führen zur richtigen Person. Keine Änderung der Berechnungen oder Rechte.

### 3 · Mittel – Filter verdrängen die eigentlichen Inhalte

Bei 390 × 844 nehmen Zeitraum, zwei Datumsfelder, Vergleich und „Übernehmen“ auf Buchungen und Zahlungen fast den ersten Bildschirm ein. Auf dem Dashboard beginnt erst die erste Kennzahl. Im Querformat ist die kompakte Filterzeile dagegen gut nutzbar.

**Empfehlung:** Mobil den aktiven Zeitraum und Vergleich als Kurztext mit „Filter ändern“ anzeigen. Details aufklappen, bei ungültigen Werten geöffnet lassen. **Abnahme:** Der aktive Zeitraum und das erste Ergebnis oder der Leerzustand sind direkt sichtbar; Änderungen lassen sich per Tastatur übernehmen.

### 4 · Mittel – Navigation auf kleinen Geräten schwer zu unterscheiden

Die mobile Verwaltung zeigt elf Symbole ohne dauerhaft sichtbare Beschriftungen. Der geprüfte Dashboard-Button besitzt einen zugänglichen Namen. Der Schalter zum Einklappen misst nur 36 × 20 px. Die 56-px-Regel des Projekts gilt für die Selbstbedienung, nicht pauschal für die Verwaltung.

**Empfehlung:** Beschriftetes Menü anbieten, das die feste Symbolleiste auf schmalen Geräten ersetzt. Den Schalter vergrößern oder ausblenden, wenn er keine weitere Breite freigibt. **Abnahme:** Alle Bereiche sind ohne Hover identifizierbar; nach Schließen kehrt der Fokus zum Menüknopf zurück.

### 5 · Mittel – PIN-Fokus gezielt nachprüfen

Die Fehlermeldung bei falscher PIN war sichtbar; die richtige PIN öffnete das Konto. Rund 210 ms nach dem Öffnen und kurz nach Escape war jeweils der Dokumentkörper fokussiert. Wegen des möglichen Dialogübergangs ist das ein Prüfhinweis, kein nachgewiesener dauerhafter Fokusverlust.

**Abnahme:** Nach abgeschlossener Öffnung liegt der Fokus im [PIN-Feld](../apps/web/src/app/kiosk.html#L19), Tab bleibt im Dialog, Escape schließt ihn und setzt den Fokus auf die auslösende Person. Fehlermeldung mit dem Eingabefeld verknüpfen und mit Screenreader prüfen.

### 6 · Niedrig – Texte an den tatsächlichen Zustand anpassen

Bei einem Mitglied steht „1 Personen“. Eine leere Datenbank und eine erfolglose Suche zeigen denselben Hinweis zur Schreibweise. **Empfehlung:** „1 Person“, „Noch keine Personen angelegt“ und „Keine Treffer – Suche zurücksetzen“ unterscheiden. Im Kontomodus keine unnötige Gastanlage nahelegen.

## Empfehlungen je Ansicht

Zusätzliche Breite bezeichnet die Strecke innerhalb des jeweiligen Scrollbereichs bei 390 px, nicht die Seitenbreite. Die Vorschläge sind keine weiteren bestätigten Funktionsfehler.

| Ansicht | Beobachtung | Empfehlung |
|---|---|---|
| Personenauswahl | Suche und Moduswechsel klar getrennt | Zustände gemäß 1 und 6 trennen |
| Artikel und Warenkorb | Summe und Buchungsaktion mobil unten sichtbar | Bei langen Listen prüfen, ob der letzte Artikel vollständig erreichbar bleibt |
| Persönliches Konto | Monatsübersicht +339 px | Monat und offenen Betrag zuerst zeigen |
| Dashboard | Tabelle +62 px; Kennzahlen im Querformat gut gegliedert | Filter kürzen, Diagramme durch lesbare Werte ergänzen |
| Mitglieder | Tabelle +274 px | Name, Status und Bearbeiten priorisieren |
| Gäste | Leere Tabelle +89 px | Im Leerzustand Gastanlage statt leerer Spalten hervorheben |
| Artikel und Preise | Tabelle +382 px | Preis direkt neben Artikel und Größe zeigen |
| Buchungen | Tabelle +492 px | Person, Betrag und Zeitpunkt zuerst, Details ausklappbar |
| Mitgliederkonten | Tabelle +532 px | Zahlung direkt anbieten, siehe 2 |
| Zahlungen | Tabelle +256 px | Betrag, Zahlungsart und Person zusammenhalten |
| Rechnungen | Person und Monat auswählbar; Adressformular passt | Vor verbindlicher Ausstellung Positionen und Summe mit mehreren Artikeln testen |
| Monatsbeleg | Mehrere Tabellen mit bis zu +372 px | Summen außerhalb der Scrollbereiche sichtbar halten |
| Auswertungen | Tabelle +86 px | Zeitraum und Bezugsgröße unmittelbar am Ergebnis zeigen |
| Einstellungen | Tabelle +217 px | Kontoname und Verwaltungsaktionen zusammen anzeigen |

## Umsetzung und Nachprüfung

1. Serverzustände und Personentexte korrigieren. Tests für Abbruch, erneuten Abruf und 0/1/mehrere Treffer ergänzen.
2. Mitgliederkonten als erste mobile Tabellenansicht überarbeiten. Erst nach Prüfung mit der Kasse das Muster auf weitere Tabellen übertragen.
3. Filter und Navigation als gemeinsame Angular-/PrimeNG-Komponenten anpassen. Blautöne, Sandgold, lokale Ressourcen und die klare Buchungsbestätigung beibehalten.
4. In der [Browser-Testkonfiguration](../playwright.config.ts) gezielte Szenarien für Smartphone und beide Tabletformate ergänzen. Neben der Seitenbreite die Sichtbarkeit zentraler Aktionen prüfen.

**Noch offen:** physisches Tablet mit Bildschirmtastatur, vollständiger Tastaturdurchlauf, Screenreader, Kontrastmessung, Zoom, große Datenbestände und lange Namen, weitere Browser, vollständige Rechnungs- und Zahlungsabläufe sowie Ausfall während einer laufenden Buchung. Die Prüfung umfasst keine fachliche oder buchhalterische Freigabe.
