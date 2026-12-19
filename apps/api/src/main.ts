import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { attachReportSync } from './report-sync.js';
import { createApplication } from './app.js';

const port = Number(process.env.SVOG_PORT ?? 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error('Ungültiger Port.');
const mode = process.env.SVOG_MODE ?? 'local';
if (mode !== 'local' && mode !== 'reports')
  throw Error('Ungültiger Betriebsmodus.');
const production = process.env.NODE_ENV === 'production';
const keyFile =
  process.env.SVOG_IDEMPOTENCY_KEY_FILE ??
  (production ? '/etc/svog-gastro/idempotency.key' : undefined);
const idempotencySecret = keyFile
  ? readFileSync(keyFile, 'utf8').trim()
  : undefined;
const secureCookies = process.env.SVOG_SECURE_COOKIES === '1';
const trustProxy = process.env.SVOG_TRUST_PROXY === 'loopback';
if (mode === 'reports' && production && (!secureCookies || !trustProxy)) {
  throw Error(
    'Onlineberichte benötigen HTTPS, sichere Cookies und einen lokalen vertrauenswürdigen Reverseproxy.',
  );
}
const instance = createApplication({
  invoicing:process.env.SVOG_INVOICE_SETTINGS_FILE?JSON.parse(readFileSync(process.env.SVOG_INVOICE_SETTINGS_FILE,'utf8')):undefined,
  testEnvironment:process.env.SVOG_TEST_ENVIRONMENT==='1',
  cookiePrefix:process.env.SVOG_TEST_ENVIRONMENT==='1'?'svog_test':'svog',
  database: process.env.SVOG_DATABASE ?? './data/svog.db',
  webRoot: process.env.SVOG_WEB_ROOT ?? resolve('apps/web/dist/verein/browser'),
  mode,
  secureCookies,
  trustProxy,
  idempotencySecret,
  /**
   * Bindet die optionale Berichtssynchronisation mit der lokalen Konfiguration ein.
   * @param context - Anwendungskontext mit Datenbank und serverseitiger Berechtigungsprüfung.
   * @returns Erweiterung mit Zugriff auf den geprüften Berichtssnapshot.
   */
  configureRoutes: (context) =>
    attachReportSync(context, {
      mode,
      directory:
        process.env.SVOG_SYNC_DIRECTORY ??
        '/var/lib/svog-gastro/exports/reports',
      url: process.env.SVOG_SYNC_URL,
      token: process.env.SVOG_SYNC_TOKEN,
      sourceId: process.env.SVOG_SYNC_SOURCE_ID,
      secret: process.env.SVOG_SYNC_SECRET,
    }),
});
const server = instance.app.listen(
  port,
  process.env.SVOG_HOST ?? '127.0.0.1' ,

/**
   * Meldet den erfolgreichen Start des lokalen HTTP-Dienstes.
   */
() => console.info('SVOG-Dienst gestartet.'),
);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(
    signal ,

/**
     * Leitet das geordnete Schließen des HTTP-Servers ein.
     * @returns HTTP-Server während des geordneten Schließens.
     */
() =>
      server.close(
        /**
         * Schließt nach Ende aller HTTP-Verbindungen die Datenbank und den Prozess.
         */
        () => {
          instance.close();
          process.exit(0);
        },
      ),
  );
}
