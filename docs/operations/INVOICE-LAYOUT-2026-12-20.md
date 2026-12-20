# Rechnungsansicht und Briefbogen – 20.12.2026

Die bisherige Beispielvorlage ist auf Wunsch des Betreibers durch ein eigenes Vereinslayout ersetzt. Die Ansicht gliedert Auswahl, Anschrift, Positionen, neuen Rechnungsbetrag, frühere Rechnungen und Archiv mit klaren Abständen und Trennlinien. Finanzregeln, Nummerierung und archivierte Originale bleiben unverändert.

## Drucklayout

Weißer A4-Briefbogen, originales proportionales Logo aus apps/api/assets/vereinslogo.png, dezente dunkelblaue Überschriften, unbedruckte Flächen und lokale Schriften. Das Logo ist identisch mit dem vorhandenen Web-Asset und benötigt keinen Netzwerkzugriff. Folgeseiten erhalten einen kleinen Briefkopf sowie wiederholte Tabellenüberschriften und Fußzeilen.

Fensteranschrift nach Form B: Anschriftfeld x20/y45 mm, 85×45 mm; Beschriftung links bei25 mm, Empfängerbeginn bei63,5 mm, maximal80 mm Textbreite. Rücksendezeile bei48 mm. Falzmarken bei105 und210 mm; auf A4 mit100 Prozent/tatsächlicher Größe drucken, ohne Skalierung. Grundlage: [Anschriftfeld nach DIN5008](https://www.sekretaria.de/bueroorganisation/korrespondenz/din-5008/adressfeld-geschaeftsbrief/). Die ausgewählten Maße ersetzen keine vollständige DIN-Zertifizierung.

## Verifikation und Einführung

Build erfolgreich.39 bestehende API-Tests,4 Webtests und zusätzlicher PDF-Regressionsfall bestanden; Browserprüfungen für Rechnungen, bisherigen Zahlungsablauf und Offlinebetrieb bestanden. Vorschau und Archiv bei1280/800/390 Pixeln geprüft. Einseitiges Beispiel sowie65 Positionen auf6 Seiten mit Poppler gerendert; Adresskoordinaten, lange vierzeilige Anschrift, eingebettetes Logo und Falzmarken mit pdfplumber geprüft.

Bestehende PDFs werden als unveränderliche Originale weiter ausgeliefert. Zum Prüfen des neuen Designs eine neue Rechnung in der separaten Testinstanz erstellen; alte Testrechnungen behalten ihr bisheriges Layout. Keine bestehenden Originale ersetzen, keine produktiven Testbuchungen oder Rechnungen erzeugen.

## EPC-QR-Code für Überweisungen

Neue Rechnungen enthalten im Zahlungsbereich einen lokal erzeugten GiroCode. Grundlage ist [EPC069-12 Version3.1](https://www.europeanpaymentscouncil.eu/document-library/guidance-documents/quick-response-code-guidelines-enable-data-capture-initiation?documents_id=607), Datenformat002/UTF-8/SCT. Empfängername, IBAN, vorhandene BIC, ursprünglicher Rechnungsbetrag in EUR und Rechnungsnummer als freier Verwendungszweck entsprechen dem sichtbaren Dokument. Frühere informative Rechnungen werden nicht zum QR-Betrag addiert.

Implementierung: apps/api/src/epc-qr.ts, etablierte Bibliothek qrcode1.5.4. Schwarze Module auf weißem Grund, KorrekturstufeM, vier Module Ruhezone, maximalVersion13 und331UTF-8-Bytes. Der Vektorcode ist einschließlich Ruhezone32mm breit. Keine externen Generatoren, URLs oder Datenübertragungen. Nicht QR-fähige Konfigurationen (etwa ungültige IBAN) behalten die manuelle Zahlungsanweisung. Ohne BIC wird nur für deutsche IBANs ein Code erzeugt.

Unterstützende Banking-Apps übernehmen die Daten; die Freigabe erfolgt in der Banking-App. Die Anwendung erfasst Zahlungseingänge unverändert gesondert. Ein Original-PDF inklusive QR-Betrag bleibt auch nach Teilzahlungen unverändert; der Zahlungshinweis fordert deshalb zur entsprechenden Reduzierung auf. Bestehende archivierte Rechnungen werden nicht umgeschrieben.

Prüfnachweis GiroCode: API-Build und44 API-Tests erfolgreich, produktiver Dependency-Audit ohne Befund. Ein unabhängiger ZXing-C++-Decoder hat den aus dem tatsächlichen PDF bei150dpi gerenderten Code bytegenau gegen die erwartete UTF-8-Nutzlast geprüft. Die kurze Musterrechnung bleibt einseitig; Tests decken den331-Byte-Grenzfall und den unveränderten PDF-Download nach Teilzahlung ab. Die Prüfung ersetzt keinen Test in einer bestimmten Bank-App.
