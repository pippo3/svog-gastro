import { test, expect, request as requestFactory } from '@playwright/test';
import { readFileSync } from 'node:fs';

test(
  'cold start, booking, administration, charts and PDF work with external requests blocked',
  /**
   * Prüft die wesentlichen Abläufe ohne Internetzugriff über die produktive Express-Auslieferung.
   * @remarks Ausschließlich synthetische Testdaten; die Verbindung zum lokalen Pi bleibt erreichbar.
   * @param fixtures - Isolierte Browserseite des Playwright-Tests.
   * @param info - Testkontext für die Tablet-Screenshots und den PDF-Download.
   */
  async ({ page }, info) => {
    const api = await requestFactory.newContext({ baseURL: 'http://127.0.0.1:4180' });
    const username = 'vorstand-e2e',
      password = 'Nur-fuer-E2E-Tests-2026!';
    const errors: string[] = [],
      external: string[] = [],
      resources: string[] = [];
    page.on(
      'pageerror',
      /**
       * Merkt unbehandelte JavaScript-Fehler für die Offline-Abnahme.
       * @param error - Vom Browser gemeldeter Laufzeitfehler.
       */
      (error) => {
        errors.push(error.message);
      },
    );
    await page.route(
      '**/*',
      /**
       * Erlaubt nur den lokalen Vereinsserver und blockiert jeden externen Ressourcenabruf.
       * @param route - Angeforderte Browserressource mit zugehöriger URL.
       */
      async (route) => {
        const url = new URL(route.request().url());
        resources.push(url.pathname);
        if (url.origin === 'http://svog.test:4180') await route.continue();
        else {
          external.push(url.href);
          await route.abort('internetdisconnected');
        }
      },
    );
    try {
      const login = await api.post('/api/v1/auth/login', {
        headers: { 'X-SVOG-Request': '1' },
        data: { username, password },
      });
      expect(login.ok()).toBeTruthy();
      const { csrfToken } = await login.json();
      /**
       * Legt einen künstlichen Testdatensatz mit eindeutigem Vorgangsschlüssel an.
       * @param path - Verwaltungsroute relativ zu /api/v1.
       * @param data - Synthetische Personen- oder Artikelstammdaten.
       * @returns Von der API bestätigter Datensatz.
       */
      async function post(path: string, data: unknown) {
        const response = await api.post('/api/v1' + path, {
          headers: {
            'X-SVOG-Request': '1',
            'X-CSRF-Token': csrfToken,
            'Idempotency-Key': crypto.randomUUID(),
          },
          data,
        });
        expect(response.ok(), await response.text()).toBeTruthy();
        return (await response.json()).result;
      }
      const suffix = crypto.randomUUID().slice(0, 8);
      const person = await post('/people', {
        first: 'Offline',
        last: suffix,
        kind: 'member',
        memberNumber: String(Date.now()) + '0042',
      });
      const article = await post('/articles', {
        name: 'Offline-Wasser ' + suffix,
        size: '0,5 l',
        category: 'Alkoholfrei',
        price: 150,
      });
      await page.goto('/');
      await expect(page.locator(`[data-person="${person.id}"]`)).toBeVisible();
      let initialCode = '';
      for (const file of resources) {
        if (file.endsWith('.js'))
          initialCode += readFileSync('apps/web/dist/verein/browser' + file, 'utf8');
      }
      expect(initialCode).not.toContain('Historische Buchungen bleiben erhalten.');
      const initialResources = new Set(resources);
      await page.locator(`[data-person="${person.id}"]`).click();
      await page.locator(`[data-article="${article.id}"]`).click();
      await page.locator(`[data-article="${article.id}"]`).click();
      await page.getByRole('button', { name: article.name + ' weniger', exact: true }).click();
      await expect(page.locator('.basket-sum strong')).toHaveText('1,50 €');
      await page.getByTestId('book-now').evaluate(
        /**
         * Löst zwei unmittelbare Klicks aus, um den synchronen Doppeltippschutz zu prüfen.
         * @param button - Tatsächlich gerenderte Buchungsschaltfläche.
         */
        (button: HTMLButtonElement) => {
          button.click();
          button.click();
        },
      );
      await expect(page.locator('.success-screen')).toBeVisible();
      const { state } = await (await api.get('/api/v1/admin/state')).json();
      let bookings = 0;
      for (const booking of state.bookings) if (booking.personId === person.id) bookings++;
      expect(bookings).toBe(1);
      await page.getByTestId('done').click();
      await page.getByRole('button', { name: 'Verwaltung', exact: true }).click();
      await page.getByLabel('Benutzername', { exact: true }).fill(username);
      await page.getByLabel('Passwort', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
      await expect(page.locator('.admin-heading h1')).toHaveText('Dashboard');
      await expect(page.locator('canvas')).toHaveCount(4);
      let deferredCode = '';
      for (const file of resources) {
        if (file.endsWith('.js') && !initialResources.has(file))
          deferredCode += readFileSync('apps/web/dist/verein/browser' + file, 'utf8');
      }
      expect(deferredCode).toContain('Historische Buchungen bleiben erhalten.');
      await page
        .locator('.admin-sidebar nav')
        .getByRole('button', { name: 'Auswertungen', exact: true })
        .click();
      await expect(page.locator('.admin-heading h1')).toHaveText('Auswertungen');
      await page
        .locator('.admin-sidebar nav')
        .getByRole('button', { name: 'Monatsbeleg', exact: true })
        .click();
      const downloaded = page.waitForEvent('download');
      await page.getByTestId('receipt-export').click();
      const pdf = await downloaded;
      const path = info.outputPath('offline-beleg.pdf');
      await pdf.saveAs(path);
      expect(readFileSync(path).subarray(0, 4).toString()).toBe('%PDF');
      for (const [width, height] of [
        [800, 1280],
        [1280, 800],
      ]) {
        await page.setViewportSize({ width, height });
        expect(
          await page.evaluate(
            /**
             * Prüft die horizontale Begrenzung der Tabletansicht.
             * @returns Wahr, wenn kein unbeabsichtigter horizontaler Seitenüberlauf besteht.
             */
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        ).toBeTruthy();
        await page.screenshot({ path: info.outputPath(`offline-${width}.png`) });
      }
      expect(errors).toEqual([]);
      expect(external).toEqual([]);
    } finally {
      await api.dispose();
    }
  },
);

test(
  'an unreachable local server never produces a successful booking',
  /**
   * Prüft den ausdrücklich gesperrten Erfolgsfall bei verlorener Verbindung zum Vereinsserver.
   * @param fixtures - Isolierte Browserseite des Playwright-Tests.
   */
  async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-person]').first().click();
    await page.locator('[data-article]').first().click();
    await page.route(
      '**/api/v1/bookings',
      /**
       * Simuliert eine nicht bestätigte Buchung durch Verbindungsabbruch.
       * @param route - Öffentliche Buchungsanfrage des Browsers.
       */
      (route) => route.abort('internetdisconnected'),
    );
    await page.getByTestId('book-now').click();
    await expect(page.getByTestId('book-now')).toContainText('Status erneut prüfen');
    await expect(page.locator('.success-screen')).toHaveCount(0);
  },
);
