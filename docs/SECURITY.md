# Sicherheit und verbleibende Abhängigkeiten

## Betrieb und Meldungen

Der Pi ist das führende System. Der lokale HTTP-Betrieb im vertrauenswürdigen Vereinsnetz ist eine ausdrückliche Betreiberentscheidung. Keine Portweiterleitung aus dem Internet. Verwaltungsrechte, persönliche PIN-Sitzungen, CSRF-Schutz und wiederholbare Buchungsanfragen werden serverseitig geprüft. Ausgehende Synchronisation verwendet HTTPS; der getrennte Berichtsreceiver benötigt seine eigene geschützte Bereitstellung. Betriebsdetails, Schlüssel und Wiederherstellung: [Betriebsanleitung](operations/README.md).

Keine echten Vereinsdaten, Zugangsdaten, PINs, Sitzungscookies, Datenbanken, Schlüsseldateien oder Sicherungen in öffentliche Issues oder CI-Artefakte aufnehmen. Sicherheitsprobleme über [GitHub Private Vulnerability Reporting](https://github.com/pippo3/svog-gastro/security/advisories/new) melden, sofern die Funktion im Repository freigeschaltet ist. Falls sie nicht verfügbar ist, zunächst nur um einen privaten Kontaktweg bitten und keine ausnutzbaren Details oder personenbezogenen Daten veröffentlichen.

## Bekannte Einschränkung im Entwicklungswerkzeug

Stand der Abhängigkeitsprüfung: 13.12.2026. Angular CLI und Build bleiben bei **21.2.33**, Angular Runtime bei **21.2.27** und PrimeNG Community bei **21.1.10**. Diese Versionen vermeiden einen ungeprüften Wechsel auf einen neuen Angular-/PrimeNG-Hauptstand. Die exakten Overrides für `css-what` 8.1.0, `minimatch` 11.0.13, `glob` 14.0.6 und `esbuild` 0.28.1 werden durch Build und Tests geprüft.

Ein **hoher tar-Befund** bleibt im Entwicklungs-/Build-Abhängigkeitsbaum: Angular CLI 21.2.33 verwendet pacote 21.5.1 mit tar 7; auch pacote 22.0.2 fordert noch tar 7. Node-gyp 12 verwendet ebenfalls tar 7 für den Download von Node-Headern beim nativen Build. Die [tar-Sicherheitsmeldung](https://github.com/advisories/GHSA-7c32-79xj-j3jp) nennt 8.0.2 als korrigierte Version. Tar 8 ändert jedoch die Stream-API: vorhandene pacote-Aufrufe erwarten `.on()` und `.pipe()`, während die neue API Promises beziehungsweise Web Streams verwendet. Ein globaler tar-8-Override würde diese Verbraucher beschädigen. Es gibt im geprüften Angular-21-Stand keinen passenden Elternpaket-Patch; der Befund wird nicht durch einen inkompatiblen Override verborgen.

Diese Pakete gehören zum Werkzeugbaum, nicht zu den direkt vom Anwendungsserver angebotenen Upload-, Buchungs- oder Berichts-Endpunkten. Die Risikogrenze bleibt der Build: npm-/Angular-Befehle, die fremde Pakete herunterladen, packen oder entpacken, beispielsweise `ng add`, `ng update`, `ng new`, pacote-Extraktion und native Node-Header-Downloads. Diese Funktionen sind für den laufenden Vereinsbetrieb nicht erforderlich. Auf dem Pi werden keine fremden Archive über die App entpackt. Entwicklungsbefehle nur aus geprüften Quellen und mit vertrauenswürdigem Lockfile verwenden; die nativen Installationsskripte bauen als unprivilegierter Benutzer und führen den Server ebenfalls unprivilegiert aus. Ein kompromittiertes Build-Werkzeug kann dennoch erzeugte Artefakte verändern; „nur Entwicklung“ bedeutet keine vollständige Entwarnung.

Nach Aktualisierung von minimatch auf 11.0.13 verbleibt im vollständigen Audit ein hoher Befund für tar; der Produktionsgraph (`npm audit --omit=dev`) meldet keine bekannten Schwachstellen. Das sind zeitgebundene Audit-Ergebnisse, keine Garantie für zukünftige Meldungen. Dev-Server bleiben ausschließlich lokal erreichbar.

Vor jeder Freigabe beide Prüfungen ausführen und tatsächliche Ausgabe aufbewahren:

```bash
npm audit --omit=dev --audit-level=high
npm audit
```

Die erste Prüfung ist ein blockierender CI-Schritt für hohe/kritische Befunde im Produktionsgraphen. Ein grüner Lauf belegt nur den zu diesem Zeitpunkt geprüften Graphen; er beweist weder das Fehlen aller Schwachstellen noch die Abwesenheit des bekannten Entwicklungsbefunds. Ein noch nicht ausgeführter Audit ist kein Freigabenachweis. Abhängigkeiten und Werkzeug-Elternpakete regelmäßig erneut prüfen und die verbleibende Ausnahme entfernen, sobald ein kompatibler Fix verfügbar ist.

## CI und Freigabegrenze

[Release checks](../.github/workflows/ci.yml) baut und testet unter Node 24.24.0/npm 11.21.3 auf Linux x64 und ARM64. Der x64-Lauf prüft zusätzlich Chromium über gewöhnliches lokales HTTP. GitHub dokumentiert `ubuntu-24.04-arm` als [Standardrunner für öffentliche Repositories](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#standard-github-hosted-runners-for-public-repositories). Die verwendeten offiziellen Actions sind auf die überprüften v7-Commitstände festgelegt: [checkout](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node), [upload-artifact](https://github.com/actions/upload-artifact).

Pushes, Pull Requests und `v*`-Tags führen dieselben Prüfungen aus. Über „Run workflow“ kann ein bestehender Tag oder Commit als `release_ref` ausgewählt werden. Das prüft einen Release-Kandidaten; es erstellt weder Tags noch Releases und führt kein Deployment durch. Der Workflow erhält ausschließlich `contents: read`, speichert keine Checkout-Zugangsdaten und verwendet keine produktiven Secrets. Fehlerprotokolle und Browserdiagnosen mit synthetischen Testdaten werden sieben Tage aufbewahrt; Schlüssel-, Konfigurations- und Datenbankdateien sind vom Upload ausgeschlossen.

ARM64-CI ersetzt keine Wiederherstellungsprobe, Offline-Kaltstartprüfung und Hardwareabnahme am Pi. Die vorhandene NVMe mit SMART FAILED bleibt ein bekanntes Risiko. Die ausdrückliche Betreiberfreigabe vom 13.12.2026 gilt nur als root-geschützte Ausnahme für dieses Laufwerk und die dokumentierte Baseline; eine Verschlechterung blockiert den Start weiterhin und stoppt den laufenden Dienst über den Watchdog.
