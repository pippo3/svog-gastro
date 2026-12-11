# Vereinszeit – Click-Dummy

Interaktiver UI-/UX-Entwurf für die Verzehrerfassung der SV OG Kaufungen.

## Öffnen

`index.html` direkt im Browser öffnen. Keine Installation, Bibliotheken oder Internetverbindung erforderlich.

Optional: `node server.cjs`, anschließend http://127.0.0.1:4173 öffnen.

## Ausprobieren

- Mitglied auswählen, Artikel und Mengen auswählen, Buchung prüfen und bestätigen.
- Gast spontan anlegen; vorhandene Namen werden erkannt.
- Verwaltung → Demo-Verwaltung öffnen: Konten, Teilzahlungen, Aufstellungen, Mitglieder und Artikel.
- Artikel anlegen, Preis ändern oder Angebot pausieren.
- Verbrauchsstatistik und CSV-Downloads ausprobieren.
- Online-Auswertungen zeigen den geplanten Lesemodus. Der Zugangsschutz ist hier noch nicht implementiert.

## Bewusste Grenzen

Nur Beispieldaten im Arbeitsspeicher. Neuladen setzt alles zurück. Keine echte Anmeldung, Datenbank, Synchronisation oder Sicherung. Kein Einsatz für echte personenbezogene Daten oder echte Buchhaltung.

Verzehrpreise werden für neue Demo-Buchungen festgehalten. Historische Jahresmengen und daraus gezeigte Umsätze sind illustrative Beispielwerte, keine Buchhaltung. Offene Salden werden mangels abgestimmter Sichtbarkeitsregel nur in der Demo-Verwaltung gezeigt.

Gestaltungsrichtung: ruhiges Vereinsgrün, warme helle Flächen, große Touch-Ziele, getrennte Eingabe und Verwaltung. Tablet zuerst, zusätzlich schmale Bildschirmansichten.

Geplante Zielarchitektur: Raspberry Pi per Ethernet am separaten WLAN-Router; lokaler Browserbetrieb; gelegentliche ausgehende Übertragung über Handy-Hotspot; geschützte Online-Auswertungen ausschließlich lesend.
