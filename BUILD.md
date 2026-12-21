# SVOG Gastro – Dokumentation und Production Build

Diese Vorgaben gelten für Codex und alle, die Quellcode für SVOG Gastro schreiben. Der Quellcode bleibt lesbar und vollständig dokumentiert. Die Angular CLI optimiert die ausgelieferten Browserdateien beim Build. Die Anwendung muss im Vereins-WLAN ohne Internetzugang funktionieren.

## 1. Verbindliche Arbeitsweise

1. Vor Änderungen den tatsächlichen Workspace ermitteln. `AGENTS.md`, `package.json`, Lockfile, `angular.json`, TypeScript-Konfigurationen und vorhandene Formatierungs- und Testregeln lesen. In einem Monorepo das passende Projekt auswählen.
2. Bestehende Konventionen und funktionierende Skripte erhalten. Bei einem reinen HTML-Klickdummy die Dokumentationsregeln sofort anwenden. Eine Angular-Migration als eigenen Arbeitsschritt behandeln.
3. Neue und geänderte Funktionen im selben Änderungssatz dokumentieren. Fehlende Blöcke in Bestandsdateien bei deren Überarbeitung ergänzen. Das Ziel ist die vollständige Abdeckung aller handgeschriebenen Funktionen. Größere Nachdokumentationen separat durchführen, damit fachliche Änderungen im Diff erkennbar bleiben.
4. Generierte Dateien, Abhängigkeiten und Build-Ausgaben von Hand unberührt lassen. Bei einer Abweichung die Ursache im Quellcode oder in der Build-Konfiguration beheben.

## 2. Lesbarer Quellcode

- Aussagekräftige Namen mit fachlicher Bedeutung und Einheit wählen, etwa `unitPriceCents` und `quantity`. Kurze Namen nur dort verwenden, wo ihre Bedeutung unmittelbar klar ist.
- Zusammengehörige Anweisungen gruppieren. Zwischen Validierung, Berechnung, Persistenz und Rückgabe jeweils dort eine Leerzeile setzen, wo ein neuer Gedankenschritt beginnt. Operatoren mit Leerzeichen umgeben.
- Bestehenden Formatter verwenden. Ohne Projektvorgabe gelten zwei Leerzeichen pro Ebene, keine Tabs, eine abschließende Leerzeile und etwa 100 Zeichen pro Zeile als Richtwert. Lange Aufrufe, Objektliterale und Template-Attribute sinnvoll umbrechen.
- Funktionen auf eine klar erkennbare Aufgabe begrenzen. Frühe Rückgaben und benannte Zwischenwerte gegenüber tiefer Verschachtelung bevorzugen. Komplexe Ausdrücke aus Angular-Templates in testbare Funktionen oder abgeleitete Werte auslagern.
- Inline-Kommentare erklären fachliche Gründe, Grenzfälle und technische Einschränkungen. Redundante Kommentare entfernen. Bei Änderungen Dokumentation und Beispiele gleichzeitig aktualisieren.
- Keine manuellen Kürzungen für kleinere Bundles. Niemals optimierte Dateien zurück in den Quellbaum kopieren.

## 3. Dokumentationsblock für jede Funktion

Über **jeder handgeschriebenen Funktion** steht ein deutscher Block der Form `/** … */`. Das gilt in TypeScript und JavaScript für öffentliche und private Methoden, Konstruktoren, Getter und Setter, Angular-Lifecycle-Hooks, Arrow Functions, Callbacks, Hilfsfunktionen, Skripte und Tests. Das gilt auch für kurze Funktionen. Bei Inline-Callbacks den Block unmittelbar vor die Callback-Funktion setzen oder die Funktion benannt auslagern. Bei dekorierten Methoden steht der Block vor dem ersten Dekorator.

- Erste Zeile: Zweck und fachliches Ergebnis in einem präzisen Satz.
- `@param` für jeden Parameter mit Bedeutung, Einheit und relevanten Einschränkungen.
- `@returns` bei Rückgabewerten mit Bedeutung und Einheit. Bei Promises das aufgelöste Ergebnis beschreiben. Bei `void` ohne Rückgabewert sowie Konstruktoren entfällt der Tag.
- `@throws` für relevante Fehler und ihre Auslöser, einschließlich abgelehnter Promises. Nur tatsächliches Verhalten dokumentieren.
- `@remarks` bei Seiteneffekten, Datenbanktransaktionen, Rollenprüfungen, Wiederholungen oder fachlichen Sonderfällen. `@example` ergänzen, wenn ein Beispiel die Regel verdeutlicht.
- TypeScript-Typen in der Signatur pflegen. In reinem JavaScript die Typen über JSDoc angeben. Für Komponenten, Services, Klassen und öffentliche Schnittstellen zusätzlich deren Verantwortung beschreiben.

### TypeScript-Beispiel

```ts
/**
 * Berechnet den Betrag einer gebuchten Verzehrposition in Cent.
 *
 * @remarks Verwendet den Preis zum Buchungszeitpunkt. Spätere Änderungen
 * am Artikelpreis dürfen den bereits gebuchten Umsatz nicht verändern.
 * @param quantity - Anzahl der Artikel als positive ganze Zahl.
 * @param unitPriceCents - Gespeicherter Stückpreis in Cent, mindestens null.
 * @returns Positionsbetrag in ganzen Cent.
 * @throws RangeError Bei ungültiger Menge, ungültigem Preis oder Überlauf.
 * @example calculateLineTotalCents(2, 150) // 300
 */
export function calculateLineTotalCents(quantity: number, unitPriceCents: number): number {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new RangeError('Die Menge muss eine positive ganze Zahl sein.');
  }

  if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new RangeError('Der Stückpreis in Cent ist ungültig.');
  }

  const totalCents = quantity * unitPriceCents;

  if (!Number.isSafeInteger(totalCents)) {
    throw new RangeError('Der Positionsbetrag ist zu groß.');
  }

  return totalCents;
}
```

### JavaScript-Beispiel

```js
/**
 * Ermittelt den offenen Betrag über alle Abrechnungsmonate.
 *
 * @param {number} consumptionCents - Verzehr nach Korrekturen in Cent.
 * @param {number} paidCents - Summe der wirksamen Zahlungen in Cent.
 * @returns {number} Saldo in Cent. Ein negativer Wert bedeutet Guthaben.
 */
const getBalanceCents = (consumptionCents, paidCents) => consumptionCents - paidCents;
```

## 4. Angular-Build konfigurieren

Die lokale Angular CLI über die Projekt-Skripte ausführen. Für neue kompatible Angular-Anwendungen den integrierten Application Builder mit esbuild verwenden. Bei bestehenden Buildern zuerst Angular-Version, unterstützte Optionen und Ausgabepfade prüfen. Einen Wechsel des Builders getrennt testen. Grunt, Gulp und zusätzliche Minifier sind für diesen Ablauf nicht erforderlich.

| Einstellung | Entwicklung | Produktion |
| --- | --- | --- |
| Optimierung | Aus für schnelle Iterationen | Skripte und Styles optimieren |
| Source Maps | Für Debugging aktiv | Keine öffentlich ausgelieferten Maps |
| Angular-Templates | Gut diagnostizierbar | AOT-Kompilierung |
| Dateinamen | Für lokale Entwicklung | Inhalts-Hashes für Cache-Invalidierung |
| Schriftarten | Lokale Dateien | Lokale Dateien, kein externer Abruf |

### Beispiel für die Produktionskonfiguration

Die folgenden Optionen in den vorhandenen Abschnitt `projects.<projekt>.architect.build.configurations.production` integrieren, soweit das installierte Builder-Schema sie unterstützt. Bereits vorhandene Optionen wie `budgets`, `fileReplacements` und Asset-Pfade erhalten.

```json
{
  "aot": true,
  "optimization": {
    "scripts": true,
    "styles": {
      "minify": true,
      "inlineCritical": true
    },
    "fonts": false
  },
  "sourceMap": false,
  "outputHashing": "all",
  "extractLicenses": true
}
```

Der Optimierer entfernt entbehrliche Leerzeichen und Kommentare, kürzt geeignete interne Bezeichner und entfernt ungenutzten Code, soweit statisch erkennbar. Lizenzhinweise und erforderliche Kommentare erhalten. Fachlogik darf weder von Funktionsnamen noch von Klassennamen zur Laufzeit abhängen. API-Feldnamen, JSON-Schlüssel, Datenbankspalten und persistierte Werte bleiben stabil.

`fonts: false` schaltet die externe Font-Optimierung ab. Schriften, Icons, Logos und Produktbilder zusätzlich lokal einbinden. Externe URLs in CSS, Templates und Laufzeitcode prüfen.

### Beispiel für npm-Skripte

Nur bei passender Workspace-Struktur in das vorhandene `scripts`-Objekt der Frontend-`package.json` übernehmen. Bei mehreren Apps den Projektnamen nach `ng build` ergänzen. Vorhandene Skripte für das Backend oder das gesamte Projekt erhalten.

```json
{
  "build:dev": "ng build --configuration development",
  "build:prod": "ng build --configuration production",
  "build:stats": "ng build --configuration production --stats-json"
}
```

Bei vorhandenem npm-Lockfile im zugehörigen Paketverzeichnis `npm ci` ausführen. Danach die eingerichteten Prüfungen und `npm run build:prod` starten. Einmalig definierte Skripte samt Lockfile versionieren. Die Produktion liefert nur den Browser-Ausgabeordner mit der gebauten `index.html` aus. Den tatsächlichen Pfad anhand des Builds ermitteln.

## 5. Performance für das Vereinstablet

- Personenauswahl und häufig genutzte Buchungsfunktionen für kurze Startzeiten priorisieren. Verwaltung, Diagramme und große Exportbibliotheken erst bei Bedarf per Lazy Loading laden. Die CLI darf mehrere Chunks erzeugen.
- Nur benötigte PrimeNG-Komponenten importieren. Vorschaubilder für Kacheln in passender Größe ausliefern und gleichbleibende Bildabmessungen vorsehen.
- Initiales JavaScript und CSS, größte nachgeladene Bundles und tatsächliche Übertragungsgröße vor und nach Optimierungen erfassen. Bei Bedarf `build:stats` zur Ursachenanalyse verwenden. Statistikdateien aus dem veröffentlichten Verzeichnis ausschließen.
- Angular-Budgets für `initial` und `anyComponentStyle` nach einer gemessenen Ausgangsbasis festlegen. Bestehende Grenzwerte nur mit dokumentierter Begründung ändern.
- Für Dateien mit Inhalts-Hash lange Cache-Laufzeiten nutzen. `index.html` bei jedem Aufruf revalidieren. Private API-Antworten von gemeinsamem Caching ausschließen. Gzip oder Brotli bei der Auslieferung prüfen.
- Auf dem Zieltablet mit leerem und warmem Cache messen. Zeit bis zur bedienbaren Personenauswahl und Reaktionszeit beim Ändern der Menge festhalten. Nur gemessene Verbesserungen als Performancegewinn melden.

## 6. Node.js und Release

Das TypeScript-Backend mit der vorhandenen Server-Konfiguration separat kompilieren. Lesbare Stacktraces und stabile Namen haben Vorrang. Serverseitige Minifizierung nur bei nachgewiesenem Nutzen einführen. Native Abhängigkeiten wie `better-sqlite3` müssen zur Node-Version und zu Linux ARM64 passen. Keine Windows-Version von `node_modules` auf den Pi kopieren.

Vor der Auslieferung auf dem Raspberry Pi den Produktionsbuild über Express testen. API-Routen vor dem Angular-Fallback registrieren. Die Anwendung muss auch nach einem Reload auf einer Unterseite funktionieren. Lizenzdateien im Release behalten. Secrets, echte Vereinsdaten, Testdatenbanken, private Source Maps und Diagnosedateien aus dem öffentlichen Webverzeichnis fernhalten.

## 7. Abnahme durch Codex

- [ ] Alle neuen und geänderten Funktionen haben einen zutreffenden Dokumentationsblock. Vorhandene Formatierungs-, Lint-, Typ- und Testprüfungen wurden ausgeführt.
- [ ] Der Produktionsbuild ist erfolgreich. Warnungen, Bundle-Größen und Ergebnis der Budgetprüfung sind festgehalten.
- [ ] Der ausgelieferte Build funktioniert ohne Internet bei erreichbarem Pi. Netzwerkprotokoll auf externe Anfragen prüfen.
- [ ] Mit Testdaten Person auswählen, Mengen korrigieren, einmal buchen und den Schutz gegen Doppeltippen prüfen. Verwaltung sowie Auswertungen erstmals ohne Internet öffnen.
- [ ] Hoch- und Querformat auf dem Tablet prüfen. Einen Versionswechsel mit bestehendem Browser-Cache testen.
- [ ] Im Abschlussbericht geänderte Dateien, ausgeführte Befehle, Messwerte und offene Prüfungen nennen. Fehlende Tests ausdrücklich als offen kennzeichnen.

## Referenzen

- [Angular CLI – Build](https://angular.dev/tools/cli/build)
- [Angular – Workspace-Konfiguration](https://angular.dev/reference/configs/workspace-config)
- [Angular – Build-Optionen](https://angular.dev/cli/build)
