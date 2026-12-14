import { chromium, type Browser } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AddressInfo } from 'node:net';
import type { createApplication as ApplicationFactory } from '../apps/api/src/app.js';

const label = process.argv[2] || 'after';
const apiModule = process.argv[3] || 'apps/api/dist/app.js';
const webRoot = resolve(process.argv[4] || 'apps/web/dist/verein/browser');
const output = resolve(process.argv[5] || `.runtime/web-browser-${label}.json`);
const { createApplication, createAdmin } = (await import(
  pathToFileURL(resolve(apiModule)).href
)) as {
  createApplication: typeof ApplicationFactory;
  createAdmin: typeof import('../apps/api/src/app.js').createAdmin;
};
const directory = mkdtempSync(join(tmpdir(), 'svog-performance-'));
const instance = createApplication({ database: join(directory, 'test.db'), webRoot });
const username = 'performance-test';
const password = 'Ausschliesslich-Testdaten-2026!';
createAdmin(instance.database, { username, password, displayName: 'Messtest', role: 'board' });
const server = instance.app.listen(0, '127.0.0.1');
await new Promise<void>(
  /**
   * Wartet auf den ausschließlich lokal erreichbaren Testserver.
   * @param done - Freigabe nach erfolgreichem Binden an einen freien Port.
   */
  (done) => {
    server.once('listening', done);
  },
);
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

/**
 * Erstellt einen reproduzierbaren synthetischen Bestand über die echte API.
 * @returns Kennungen der ersten Testperson und des ersten Testartikels.
 * @throws Error Bei abgelehnter Anmeldung oder Anlage der Testdaten.
 */
async function seed() {
  const login = await fetch(origin + '/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SVOG-Request': '1' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(login.status, 200);
  const { csrfToken } = await login.json();
  const cookie = login.headers
    .getSetCookie()
    .map(
      /**
       * Entnimmt nur das Cookie-Paar für nachfolgende lokale Testanfragen.
       * @param value - Set-Cookie-Kopfzeile des Testservers.
       * @returns Cookie-Name und Wert ohne Attribute.
       */
      (value) => value.split(';')[0],
    )
    .join('; ');
  /**
   * Legt einen künstlichen Stammdatensatz mit eigener Vorgangskennung an.
   * @param path - Verwaltungsroute relativ zu /api/v1.
   * @param body - Ausschließlich synthetische Stammdaten.
   * @returns Bestätigtes Ergebnis der API-Anlage.
   * @throws AssertionError Wenn der Testserver die Anlage ablehnt.
   */
  async function post(path: string, body: unknown) {
    const response = await fetch(origin + '/api/v1' + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SVOG-Request': '1',
        'X-CSRF-Token': csrfToken,
        'Idempotency-Key': crypto.randomUUID(),
        Cookie: cookie,
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()).result as { id: string };
  }
  let personId = '',
    articleId = '';
  for (let index = 0; index < 25; index++) {
    const person = await post('/people', {
      first: 'Testperson',
      last: String(index).padStart(2, '0'),
      kind: 'member',
      memberNumber: `1234${String(index).padStart(4, '0')}`,
    });
    if (!index) personId = person.id;
  }
  for (let index = 0; index < 15; index++) {
    const article = await post('/articles', {
      name: `Testgetränk ${index}`,
      size: '0,5 l',
      category: 'Alkoholfrei',
      price: 150,
    });
    if (!index) articleId = article.id;
  }
  return { personId, articleId };
}

/**
 * Markiert im Browser den ersten gezeichneten Zustand mit vollständiger Personenauswahl.
 * @remarks Läuft vor der Anwendung; misst Browserzeit statt Playwright-Bedienlatenz.
 */
function observeReadiness() {
  let scheduled = false;
  /** Markiert den nächsten Zeichenzyklus als bedienbare Personenauswahl. */
  function markReady() {
    performance.mark('svog-ready');
    observer.disconnect();
  }
  /** Prüft DOM-Änderungen auf die vollständigen 25 synthetischen Personenkacheln. */
  function inspect() {
    if (!scheduled && document.querySelectorAll('[data-person]').length === 25) {
      scheduled = true;
      requestAnimationFrame(markReady);
    }
  }
  const observer = new MutationObserver(inspect);
  observer.observe(document, { subtree: true, childList: true });
}

/**
 * Liest Browserzeit und tatsächlich übertragene Ressourcengrößen nach dem Start aus.
 * @returns Zeit bis zur Personenauswahl in Millisekunden und HTTP-Größen in Byte.
 */
function readNavigation() {
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  let transfer = 0,
    encoded = 0,
    scriptAndStyle = 0;
  for (const resource of resources) {
    transfer += resource.transferSize;
    encoded += resource.encodedBodySize;
    if (/\.(js|css)$/.test(new URL(resource.name).pathname))
      scriptAndStyle += resource.transferSize;
  }
  return {
    readyMs: performance.getEntriesByName('svog-ready')[0].startTime,
    transferBytes: transfer,
    encodedBodyBytes: encoded,
    scriptAndStyleTransferBytes: scriptAndStyle,
  };
}

/**
 * Misst eine echte Angular-Mengenänderung bis zu deren nächstem Zeichenzyklus.
 * @returns Millisekunden zwischen ausgelöstem Klick und aktualisierter Mengenanzeige.
 */
async function quantityLatency() {
  const button = document.querySelector<HTMLButtonElement>('[data-article]')!;
  const tile = button.closest('.article-tile')!;
  const previous = tile.querySelector('.quantity-badge')?.textContent;
  return new Promise<number>(
    /**
     * Beobachtet die vom Angular-Handler ausgelöste Änderung der Artikelmenge.
     * @param done - Übergabe der gemessenen Dauer in Millisekunden.
     */
    (done) => {
      const start = performance.now();
      const observer = new MutationObserver(
        /** Wartet auf die geänderte Mengenanzeige und anschließend auf den Zeichenzyklus. */
        () => {
          if (tile.querySelector('.quantity-badge')?.textContent !== previous) {
            observer.disconnect();
            requestAnimationFrame(
              /** Übergibt die verstrichene Browserzeit nach der sichtbaren Mengenänderung. */
              () => done(performance.now() - start),
            );
          }
        },
      );
      observer.observe(tile, { subtree: true, childList: true, characterData: true });
      button.click();
    },
  );
}

/**
 * Misst kalten und warmen Browsercache ohne cachedeaktivierendes Request-Routing.
 * @param browser - Gestarteter Chromium-Testbrowser.
 * @param personId - Kennung einer ausschließlich künstlichen Testperson.
 * @returns Startmessungen, Mengenlatenzen und beobachtete JavaScript-Fehler.
 */
async function measure(browser: Browser, personId: string) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors: string[] = [],
    external: string[] = [];
  page.on(
    'pageerror',
    /**
     * Erfasst JavaScript-Fehler, ohne sie als erfolgreiche Messung zu übergehen.
     * @param error - Vom Browser gemeldeter Laufzeitfehler.
     */
    (error) => {
      errors.push(error.message);
    },
  );
  page.on(
    'request',
    /**
     * Erfasst unerwartete Ressourcen außerhalb des lokalen Testservers.
     * @param request - Vom Browser tatsächlich gestartete Anfrage.
     */
    (request) => {
      if (!request.url().startsWith(origin + '/')) external.push(request.url());
    },
  );
  await page.addInitScript(observeReadiness);
  const navigation = [];
  for (const cache of ['cold', 'warm']) {
    await page.goto(origin);
    await page
      .waitForFunction(
        /**
         * Wartet auf die Browsermarkierung der vollständigen Personenauswahl.
         * @returns Wahr, sobald die Personenkacheln erstmals gezeichnet werden können.
         */
        () => performance.getEntriesByName('svog-ready').length > 0,
      )
      .catch(
        /**
         * Ergänzt bei fehlgeschlagenem Start die gemeldeten Browserfehler um die sichtbare Ansicht.
         * @param error - Timeout oder Fehler beim Warten auf die Startmarkierung.
         * @throws Error Mit Startdiagnose zur untersuchbaren Ursache der fehlgeschlagenen Messung.
         */
        async (error) => {
          throw new Error(
            String(error) +
              '\n' +
              errors.join('\n') +
              '\n' +
              (await page.locator('body').innerText()),
          );
        },
      );
    await page.evaluate(
      /**
       * Wartet auf die lokal ausgelieferten Schriften, damit deren Transfer mit erfasst wird.
       * @returns Aufgelöster Zustand nach Ende aller aktuell angeforderten Schriftladevorgänge.
       */
      () =>
        document.fonts.ready.then(
          /** Beendet das Warten, ohne DOM-Objekte über die Browsergrenze zu übertragen. */
          () => undefined,
        ),
    );
    navigation.push({ cache, ...(await page.evaluate(readNavigation)) });
  }
  await page.locator(`[data-person="${personId}"]`).click();
  await page.locator('[data-article]').first().waitFor();
  const quantityMs = [];
  for (let index = 0; index < 10; index++) quantityMs.push(await page.evaluate(quantityLatency));
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  await context.close();
  return { navigation, quantityMs };
}

let browser: Browser | undefined;
try {
  const { personId } = await seed();
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
  const runs = [];
  for (let index = 0; index < 3; index++) runs.push(await measure(browser, personId));
  const result = {
    label,
    node: process.version,
    browser: browser.version(),
    viewport: '1280x800',
    people: 25,
    articles: 15,
    runs,
  };
  writeFileSync(output, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await new Promise<void>(
    /**
     * Beendet den isolierten HTTP-Testserver vor dem Schließen der Testdatenbank.
     * @param done - Freigabe nach Ende aller Verbindungen.
     */
    (done) => {
      server.close(
        /** Meldet den vollständig geschlossenen HTTP-Server. */
        () => done(),
      );
    },
  );
  instance.close();
  rmSync(directory, { recursive: true, force: true });
}
