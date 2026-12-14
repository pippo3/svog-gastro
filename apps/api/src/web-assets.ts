import express from 'express';
import compression from 'compression';
import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';

/**
 * Liefert ausschließlich den öffentlichen Angular-Browserordner aus.
 * @remarks Nach den API-Routen einbinden: private Antworten bleiben unkomprimiert und no-store.
 * Gehashte Dateien sind ein Jahr unveränderlich; HTML und ungehashte Assets revalidieren.
 * @param app - Express-Anwendung mit bereits registrierten API-Routen.
 * @param directory - Lokaler Browser-Ausgabeordner des Application Builders.
 */
export function mountWebAssets(app: express.Express, directory: string): void {
  const root = resolve(directory);
  const index = resolve(root, 'index.html');

  app.use(
    /**
     * Sperrt Build-Statistiken und Source Maps auch bei versehentlich mitkopierten Dateien.
     * @param req - Anfrage auf eine öffentliche Browserressource.
     * @param res - Antwort, die für Diagnosedateien ohne Inhalt mit 404 endet.
     * @param next - Übergabe zulässiger Ressourcen an die statische Auslieferung.
     */
    (req, res, next) => {
      if (/(?:^|\/)(?:stats\.json|[^/]*\.map)$/i.test(req.path)) {
        res.status(404).end();
        return;
      }
      next();
    },
  );
  app.use(compression());
  app.use(
    express.static(root, {
      index: false,
      /**
       * Setzt die Cache-Laufzeit anhand des vom Angular-Builder erzeugten Inhalts-Hashes.
       * @param res - Ausgehende Antwort für eine vorhandene statische Datei.
       * @param file - Absoluter Dateipfad innerhalb des Browserordners.
       */
      setHeaders(res, file) {
        const hashed = /-[A-Z0-9]{8}\.(?:js|css|woff2?|ttf|eot|svg|png|jpe?g|webp|avif)$/i.test(
          basename(file),
        );
        res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }),
  );
  app.get(
    '/{*path}',
    /**
     * Liefert bei HTML-Navigation den stets zu revalidierenden Angular-Einstiegspunkt.
     * @param req - Browsernavigation, auch nach einem Reload auf einer Unterseite.
     * @param res - HTML-Antwort mit unveränderter CSP der Anwendung.
     * @param next - Übergabe, wenn HTML oder die gebaute index.html fehlen.
     */
    (req, res, next) => {
      if (req.accepts('html') && existsSync(index)) {
        res.set('Cache-Control', 'no-cache');
        res.sendFile(index);
        return;
      }
      next();
    },
  );
}
