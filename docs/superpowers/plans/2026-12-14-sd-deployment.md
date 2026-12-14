# SD Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Frisches SD-System mit geprüfter Anwendung, Diensten, lokalen Sicherungen und autorisierten Stammdaten bereitstellen.

**Architecture:** Vorhandene native Releasewerkzeuge werden an die neuen Produktionspfade und eine UUID-gebundene SD-Speicherprüfung angepasst. Konfiguration, Daten und Geheimnisse bleiben außerhalb der Releases; ausgehende Synchronisation bleibt deaktiviert.

**Tech Stack:** Raspberry Pi OS ARM64, Node 24.24.0, npm 11.21.3, systemd, Bash, SQLite, Angular Application Builder.

**Spec:** docs/superpowers/specs/2026-12-14-sd-deployment-design.md

## Global Constraints

- Keine privaten Daten oder Geheimnisse in Git; bestehende AGENTS.md-Änderungen erhalten.
- SSH und SCP ausschließlich mit `-o BatchMode=yes` und Alias `svog-server`.
- Keine pauschale sudo-Freigabe, keine Änderungen an SSH, Firewall oder Netzwerk.
- Pfade und Hauptdienst wie in AGENTS.md; lokale Sicherungen sind ausdrücklich kein unabhängiger Ausfallschutz.

## Review Focus

- Ein `rw`-Mount mit zusätzlichem `emergency_ro` muss dennoch sperren.
- Eine andere Root-UUID oder ein unerwarteter Datenträger darf nicht automatisch freigegeben werden.
- Fehlendes separates Sicherungsmedium darf nie in ein leeres Mountverzeichnis schreiben.
- Importwiederholung darf keine Personen, Artikel oder Verwaltungskonten duplizieren.
- Test- und Restoreprüfungen dürfen keine produktiven Buchungen erzeugen oder Daten überschreiben.

## Tasks

- [ ] Betriebsskripte und Tests: Pfade/Dienstnamen aktualisieren; Root-Speicherprüfung rot/grün testen; lokale Sicherungen aktiv, externe Timer aus; Restore-/Rollbacktests erhalten.
- [ ] Systemvorbereitung: Pakete und verifizierte Node-Binärdateien installieren; npm pinnen; Dienstbenutzer und begrenztes Journal einrichten.
- [ ] Quelldaten: Excel-Spalten und Einheiten prüfen; private normalisierte Daten validieren; wiederholbaren Import mit synthetischen Tests absichern.
- [ ] Release: Build und Tests lokal; thematischer Commit, geprüfter Quelltransfer; nativer Build und Tests auf ARM64; isolierte Initialisierung und Datenimport.
- [ ] Betrieb: Dienste und Timer installieren/starten; Healthcheck, Rechte, Backup und isolierte Restoreprobe prüfen; Browseranmeldung/Bestand/Offline-Ressourcen testen.
- [ ] Abschluss: Gesamtänderung unabhängig prüfen; technische Nachweise und verbleibendes Einzelkartenrisiko dokumentieren.
