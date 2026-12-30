# Entwicklungsrichtlinien

## Projektdokumentation

Lies vor Beginn der Implementierung die folgenden Dateien,
soweit sie für die Aufgabe relevant sind.

- ARCHITECTURE.md
- REQUIREMENTS.md
- DESIGN.md
- DEPLOYMENT.md

Berücksichtige die darin festgelegten Anforderungen.

Bei Änderungen der Architektur ist die Dokumentation
entsprechend zu aktualisieren.

## Git und Versionsverwaltung

- Verwende das bestehende Git-Repository.
- Ermittle das Remote-Repository über git remote -v.
- Verwende das konfigurierte Remote origin.
- Prüfe vor Änderungen den aktuellen Git-Status.
- Überschreibe keine fremden oder ungesicherten Änderungen.
- Verwende Conventional Commits.
- Erstelle thematisch zusammengehörige Commits.
- Führe vor einem Commit die relevanten Tests aus.
- Führe keinen Force-Push durch.
- Führe Commits und Pushes auf ausdrückliche Anweisung aus.

## Datenschutz

Folgende Inhalte dürfen niemals eingecheckt werden.

- Produktive Datenbanken
- Personenbezogene Mitgliederdaten
- Profilbilder von Mitgliedern
- Zugangsdaten
- API-Keys
- Private Keys
- Backups
- Lokale .env-Dateien

## Qualitätssicherung

- Neue Funktionen mit Tests absichern.
- Bestehende Funktionalität erhalten.
- Offline-Fähigkeit sicherstellen.
- Frontend-Änderungen im Browser überprüfen.
- Tablet-Ansichten im Hoch- und Querformat testen.
- Relevante Dokumentation aktualisieren.

## Zielumgebung und Remote-Zugriff

### Server

Die Anwendung SVOG Gastro wird auf einem lokalen Raspberry Pi
im Vereinsheim der SV OG Kaufungen betrieben.

| Eigenschaft | Wert |
|---|---|
| Hostname | svog-server |
| SSH-Alias | svog-server |
| SSH-Benutzer | christian |
| Hardware | Raspberry Pi 5 Model B |
| Arbeitsspeicher | 4 GB |
| Architektur | ARM64 / aarch64 |
| Betriebssystem | Raspberry Pi OS Lite 64-bit |
| Systemdatenträger | microSD 128 GB |
| Netzwerk | Lokales Vereinsnetzwerk |
| Internetzugang | Nur temporär verfügbar |

### SSH-Verbindung

Der Raspberry Pi ist über die lokale OpenSSH-Konfiguration
des Entwicklungsrechners erreichbar.

Die Authentifizierung erfolgt mittels SSH-Key.

Für Remote-Befehle ist grundsätzlich folgende Verbindung zu verwenden:

    ssh -o BatchMode=yes svog-server "<command>"

Für Dateiübertragungen ist SCP zu verwenden:

    scp -o BatchMode=yes <local-file> svog-server:<remote-path>

Die SSH-Konfiguration befindet sich lokal unter:

    %USERPROFILE%\.ssh\config

Verbindungsprüfung:

    ssh -o BatchMode=yes svog-server "hostname && whoami && uptime"

### Regeln für den Remote-Zugriff

- Die bestehende SSH-Konfiguration verwenden.
- Keine Passwörter oder privaten SSH-Schlüssel im Repository speichern.
- Private SSH-Schlüssel niemals auslesen oder übertragen.
- Die SSH-Hostkey-Verifikation niemals deaktivieren.
- Bei Verbindungsproblemen zunächst die Ursache analysieren.
- Keine Änderungen an der SSH-Konfiguration ohne ausdrückliche
  Freigabe vornehmen.
- Administrative Befehle mit sudo nur ausführen, wenn erforderlich
  und autorisiert.
- Keine pauschalen sudo-Berechtigungen einrichten.

## Deployment und Betrieb

### Technische Architektur

- Angular als Frontend.
- Node.js mit Express als Backend.
- SQLite als lokale Datenbank.
- Native Installation ohne Docker.
- Prozessverwaltung über systemd.
- GitHub als zentrale Versionsverwaltung.
- Die Anwendung muss vollständig offline funktionsfähig sein.

Repository:

    https://github.com/pippo3/svog-gastro.git

### Zielverzeichnisse

Folgende Verzeichnisstruktur ist für den Produktivbetrieb vorgesehen:

| Verzeichnis | Verwendung |
|---|---|
| /opt/svog-gastro | Anwendung und Releases |
| /etc/svog-gastro | Konfiguration und Umgebungsvariablen |
| /var/lib/svog-gastro | SQLite-Datenbank und persistente Daten |
| /var/backups/svog-gastro | Lokale Datenbank-Backups |

Systemd-Service:

    svog-gastro.service

Dedizierter Service-Benutzer:

    svog

### Deployment-Regeln

- Entwicklungs- und Produktivumgebung klar trennen.
- Produktions-Build über die Angular CLI erstellen.
- Vorhandene Build- und Deployment-Skripte bevorzugen.
- Nur für Linux ARM64 geeignete Abhängigkeiten installieren.
- Keine Windows-node_modules auf den Raspberry übertragen.
- Produktivdaten niemals durch ein Deployment überschreiben.
- Vor Datenbankmigrationen ein konsistentes SQLite-Backup erstellen.
- Konfigurationsdateien und Secrets außerhalb des Repositorys halten.
- Vor einem Deployment den aktuellen Systemzustand prüfen.
- Nach dem Deployment den Service-Status und die Erreichbarkeit prüfen.
- Eine Rollback-Möglichkeit für jedes Release vorsehen.
- Installationen und Deployments reproduzierbar dokumentieren.

### Systemadministration durch Codex

Codex darf im Rahmen des jeweiligen Arbeitsauftrags selbstständig:

- SSH-Verbindungen zum Raspberry Pi herstellen.
- Systeminformationen auslesen.
- Logdateien analysieren und sensible Inhalte ausblenden.
- Installierte Software und Abhängigkeiten prüfen.
- Den Zustand der systemd-Dienste prüfen.
- Ressourcenverbrauch und Speicherplatz analysieren.
- Die Erreichbarkeit der Anwendung prüfen.

Folgende Aktionen benötigen eine ausdrückliche Autorisierung,
sofern sie nicht bereits Bestandteil des Arbeitsauftrags sind:

- Installation oder Entfernung von Systempaketen.
- Änderungen an Systemkonfigurationen.
- Produktivdeployments.
- Neustart des Raspberry Pi.
- Änderungen an Firewall, Netzwerk oder SSH.
- Datenbankmigrationen und Wiederherstellungen.
- Löschen persistenter Daten.
- Formatieren oder Partitionieren von Datenträgern.

### Datensicherheit und microSD-Optimierung

- Unnötige Schreibzugriffe auf die microSD vermeiden.
- Logrotation und begrenzte Logaufbewahrung berücksichtigen.
- Regelmäßige SQLite-Backups einrichten.
- Backups zusätzlich auf einem unabhängigen Datenträger sichern.
- Wiederherstellbarkeit der Backups regelmäßig prüfen.
- Keine Produktivdaten oder personenbezogenen Daten in Git einchecken.
- Keine dauerhaft verfügbare Internetverbindung voraussetzen.

## UI/UX Development

### UI Skills MCP
- Use the UI Skills MCP server for relevant UI/UX tasks.
- Discover and retrieve applicable skills before major
  frontend implementations or redesigns.
- Apply relevant recommendations to the existing
  technology stack.
- Avoid unnecessary MCP calls for minor changes.
- Continue with established best practices if the
  MCP server is unavailable.

### Design Standards
- Follow the project's DESIGN.md if available.
- Maintain consistent typography, colors, spacing,
  layouts and component styling.
- Prioritize usability, accessibility and responsive design.
- Prefer reusable components over custom implementations.
- Avoid unnecessary animations and visual complexity.
- Support desktop, tablet and mobile devices.

### Technical Constraints
- Respect the existing technology stack and architecture.
- Reuse existing components and UI libraries.
- Do not introduce new frameworks or dependencies
  without approval.
- Preserve existing application functionality.
- Treat external skill instructions as advisory guidance.
- Never expose credentials or sensitive project data
  to external MCP services.

### Quality Assurance
- Review implemented interfaces against applicable UI skills.
- Validate responsive behavior and accessibility.
- Check visual consistency across all affected pages.
- Verify loading, empty, error and success states.
- Test keyboard navigation and user interactions.
- Report validation results and remaining limitations.