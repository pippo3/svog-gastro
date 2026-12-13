# Projektregeln

- Produktive Anwendung: apps/web (Angular), apps/api (Express), packages/shared (Abrechnung), packages/sync (Berichte).
- Verbindliche Anforderungen: ARCHITECTURE.md, DESIGN.md und docs/API-CONTRACT.md. Die aktuelle Produktionsanforderung ersetzt die historischen Einschränkungen auf einen Klickdummy.
- Node 24.24.0, npm 11; Abhängigkeiten über das Root-Lockfile installieren.
- Keine echten Vereinsdaten, Zugangsdaten, privaten Schlüssel, Datenbanken oder Backups in Git.
- Geld in ganzen Cent, historische Preise erhalten, Korrekturen als referenzierte Gegenbuchungen.
- PINs und Berechtigungen serverseitig prüfen. Öffentliche Auswahl enthält keine Kontodaten oder Mitgliedsnummern.
- HTTP im vertrauenswürdigen lokalen Netz ist Betreiberentscheidung. Optionale ausgehende Synchronisation immer HTTPS.
- Bei Änderungen Build und betroffene Tests ausführen; für finanzielle/Zugriffsänderungen Integrationstests ergänzen.
- Shellskripte mit LF speichern und Betriebsregeln inklusive UUID-Mountprüfung und Restore testen.
- Standardmäßig keine Produktivfreigabe auf einem Datenträger mit kritischer SMART-Warnung. Eine ausdrückliche Betreiberfreigabe darf ausschließlich als root-geschützte, host- und seriennummergebundene Ausnahme mit festgelegter SMART-Baseline umgesetzt werden; Verschlechterungen bleiben gesperrt. Christian hat am 13.12.2026 diese Ausnahme für den vorbereiteten Raspberry ausdrücklich erteilt.
