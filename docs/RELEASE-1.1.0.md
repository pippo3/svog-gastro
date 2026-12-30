# PlatzPause · SVOG Gastro 1.1.0

Diese Version setzt die priorisierten Befunde des [UI/UX-Audits](UI-UX-AUDIT-2026-12-30.md) um. Die Versionsnummer kennzeichnet den Softwarestand, keine Freigabe für den Produktivbetrieb.

## Änderungen

- Selbstbedienung: Bei fehlgeschlagenem Startabruf erscheint „Erneut verbinden“ statt einer leeren Personenliste. Nach einem späteren Verbindungsfehler warnt die App vor veralteten Daten. Der aktuelle Vorgang bleibt beim Aktualisieren bestehen.
- Suche: Unterschiedliche Hinweise für fehlende Personen und erfolglose Filter. „Suche zurücksetzen“ löscht den Suchtext und setzt die Personenart zurück. Im Kontomodus entfällt die Gastanlage.
- Konto: Nach Öffnen des PIN-Dialogs erhält das Eingabefeld den Fokus. Abbrechen führt zur Person oder zum Kontoknopf zurück. Der offene Monatsbetrag steht direkt neben dem Monat.
- Verwaltung: Bis 760 CSS-Pixel Breite öffnet „Menü“ die beschriftete Navigation einschließlich „Abmelden“. Zeitraumdetails öffnen sich über „Filter ändern“. Fehlerhafte Eingaben bleiben sichtbar.
- Listen: Bis 1100 CSS-Pixel Breite erscheinen Mitglieder, Gäste, Artikel, Buchungen, Konten, Zahlungen und Artikelverbrauch als beschriftete Einträge. Beim Konto stehen Name, offener Betrag und Zahlung zuerst. Breite Berichts- und Rechnungstabellen sind als beschriftete Tastaturbereiche erreichbar.

## Betrieb und Prüfung

Keine neuen Abhängigkeiten, keine Schemaänderung und kein zusätzlicher Internetbedarf. Das Beispiel für die Bash-Konfiguration wird auch unter Windows mit LF ausgecheckt.

Für lokale Prüfungen Node 24.24.0 und npm 11 verwenden. Unter Windows muss Git Bash für die Deployment-Tests im Suchpfad stehen. Nach Installation der Abhängigkeiten:

1. `npm run check` – Build und Tests für Shared, API, Web, Sync und Deployment.
2. `npm run check:web-docs` – Funktionsdokumentation.
3. `npm run test:e2e` – synthetische Browserabläufe, inklusive Serverausfall, Offline-Betrieb, PIN-Abbruch und mobilem Zahlungsdialog.

Die Kontenansicht wird bei 390 × 844, 800 × 1280, 1024 × 768, 1280 × 800 und 1920 × 1080 geprüft. Die Browserprüfung ersetzt weder den Test auf dem Vereinsgerät mit Bildschirmtastatur noch eine vollständige Screenreader- oder WCAG-Abnahme.
