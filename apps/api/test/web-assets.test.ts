import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import { mountWebAssets } from '../src/web-assets.js';

/**
 * Erstellt eine isolierte Auslieferung mit ausschließlich künstlichen Browserdateien.
 * @returns Anwendung und Aufräumfunktion für den temporären Testordner.
 */
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'svog-web-'));
  writeFileSync(
    join(root, 'index.html'),
    '<!doctype html><title>Test</title><app-root></app-root>',
  );
  writeFileSync(join(root, 'main-ABCD1234.js'), 'const text="Testdaten";\n'.repeat(1000));
  writeFileSync(join(root, 'styles-EFGH5678.css'), 'body { color: #1A3560; }');
  writeFileSync(join(root, 'logo.png'), 'synthetisches Bild');
  writeFileSync(join(root, 'stats.json'), '{"privateBuildPath":"test"}');
  writeFileSync(join(root, 'main-ABCD1234.js.map'), '{"sourcesContent":["test"]}');
  const app = express();
  app.use(helmet());
  app.get(
    '/api/v1/private',
    /**
     * Simuliert eine private API-Antwort vor der statischen Komprimierung.
     * @param _req - Im Test inhaltlich nicht benötigte Anfrage.
     * @param res - Antwort mit ausdrücklich untersagter Speicherung.
     */
    (_req, res) => {
      res.set('Cache-Control', 'no-store').json({ value: 'Nur Testdaten'.repeat(1000) });
    },
  );
  mountWebAssets(app, root);
  return {
    app,
    /** Entfernt ausschließlich den von diesem Test angelegten temporären Ordner. */
    close() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test(
  'hashed assets are immutable; HTML, deep links and unhashed assets revalidate',
  /** Prüft Cache-Klassen und ETag-Revalidierung ohne Veränderung des HTML-Einstiegspunkts. */
  async () => {
    const f = fixture();
    try {
      for (const path of ['/main-ABCD1234.js', '/styles-EFGH5678.css']) {
        const response = await request(f.app).get(path).expect(200);
        assert.equal(response.headers['cache-control'], 'public, max-age=31536000, immutable');
      }
      for (const path of ['/', '/index.html', '/verwaltung/konten', '/logo.png']) {
        const response = await request(f.app).get(path).expect(200);
        assert.equal(response.headers['cache-control'], 'no-cache');
        await request(f.app).get(path).set('If-None-Match', response.headers.etag).expect(304);
      }
    } finally {
      f.close();
    }
  },
);

test(
  'static compression negotiates gzip and Brotli and keeps private API responses untouched',
  /** Prüft komprimierte, identische Browserinhalte und die unveränderte private API-Antwort. */
  async () => {
    const f = fixture();
    try {
      const plain = await request(f.app)
        .get('/main-ABCD1234.js')
        .set('Accept-Encoding', 'identity')
        .expect(200);
      for (const encoding of ['gzip', 'br']) {
        const compressed = await request(f.app)
          .get('/main-ABCD1234.js')
          .set('Accept-Encoding', encoding)
          .expect(200);
        assert.equal(compressed.headers['content-encoding'], encoding);
        assert.match(compressed.headers.vary, /Accept-Encoding/i);
        assert.equal(compressed.text, plain.text);
        assert.equal(compressed.headers.etag, plain.headers.etag);
      }
      const privateResponse = await request(f.app)
        .get('/api/v1/private')
        .set('Accept-Encoding', 'gzip, br')
        .expect(200);
      assert.equal(privateResponse.headers['cache-control'], 'no-store');
      assert.equal(privateResponse.headers['content-encoding'], undefined);
    } finally {
      f.close();
    }
  },
);

test(
  'diagnostic files are blocked and script CSP remains self-only',
  /** Prüft auch versehentlich in den Browserordner kopierte Statistik- und Source-Map-Dateien. */
  async () => {
    const f = fixture();
    try {
      for (const path of ['/stats.json', '/main-ABCD1234.js.map', '/nested/test.map']) {
        await request(f.app).get(path).expect(404);
      }
      const response = await request(f.app).get('/').expect(200);
      assert.match(response.headers['content-security-policy'], /script-src 'self'(?:;|$)/);
      assert.doesNotMatch(
        response.headers['content-security-policy'],
        /script-src[^;]*unsafe-inline/,
      );
    } finally {
      f.close();
    }
  },
);
