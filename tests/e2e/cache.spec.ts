import { test, expect } from '@playwright/test';
import express from 'express';
import helmet from 'helmet';
import { mkdtempSync, writeFileSync, unlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { mountWebAssets } from '../../apps/api/src/web-assets';

test(
  'a release change loads fresh HTML and new hashes with an existing browser cache',
  /**
   * Prüft einen Versionswechsel mit echten Browser-Caches und künstlichen Release-Dateien.
   * @param fixtures - Isolierte Browserseite ohne cachedeaktivierendes Request-Routing.
   * @remarks Verändert ausschließlich selbst angelegte temporäre Testdateien, keine Build-Ausgaben.
   */
  async ({ page }) => {
    const root = mkdtempSync(join(tmpdir(), 'svog-cache-'));
    const app = express();
    app.use(helmet());
    mountWebAssets(app, root);
    // Port 4181 ist für diesen Test reserviert; zufällige Ports können im Browser gesperrt sein.
    const server = app.listen(4181, '127.0.0.1');
    await new Promise<void>(
      /**
       * Wartet auf den lokalen Cache-Testserver auf Port 4181.
       * @param done - Freigabe nach erfolgreichem Serverstart.
       */
      (done) => {
        server.once('listening', done);
      },
    );
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      writeFileSync(
        join(root, 'index.html'),
        '<!doctype html><h1>Start</h1><script src="/main-AAAA1111.js"></script>',
      );
      writeFileSync(
        join(root, 'main-AAAA1111.js'),
        'document.querySelector("h1").textContent="Version eins";',
      );
      await page.goto(origin);
      await expect(page.getByRole('heading')).toHaveText('Version eins');
      await page.reload();
      await expect(page.getByRole('heading')).toHaveText('Version eins');
      writeFileSync(
        join(root, 'index.html'),
        '<!doctype html><!-- neuer Release --><h1>Start</h1><script src="/main-BBBB2222.js"></script>',
      );
      writeFileSync(
        join(root, 'main-BBBB2222.js'),
        'document.querySelector("h1").textContent="Version zwei";',
      );
      unlinkSync(join(root, 'main-AAAA1111.js'));
      await page.reload();
      await expect(page.getByRole('heading')).toHaveText('Version zwei');
      const oldAsset = await page.evaluate(
        /**
         * Liest die vorherige unveränderliche Datei aus dem bestehenden Browsercache.
         * @returns Alter Skriptinhalt, obwohl dessen Testdatei auf dem Server nicht mehr vorhanden ist.
         */
        async () => (await fetch('/main-AAAA1111.js')).text(),
      );
      expect(oldAsset).toContain('Version eins');
    } finally {
      await new Promise<void>(
        /**
         * Beendet den lokalen Cache-Testserver vor dem Aufräumen.
         * @param done - Freigabe nach dem Serverende.
         */
        (done) => {
          server.close(
            /** Meldet den vollständig geschlossenen Cache-Testserver. */
            () => done(),
          );
        },
      );
      rmSync(root, { recursive: true, force: true });
    }
  },
);
