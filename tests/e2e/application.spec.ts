import { test, expect, request as requestFactory, type Page, type Route } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const username = 'vorstand-e2e',
  password = 'Nur-fuer-E2E-Tests-2026!';

/**
 * Legt einen synthetischen Testbestand über die autorisierte API an.
 * @returns API-Kontext, CSRF-Token, Testperson, Testartikel und Hilfsfunktion für weitere Testanlagen.
 * @throws Error Wenn der Testserver oder eine erforderliche Testanlage nicht erfolgreich antwortet.
 */
async function setup() {
  const api = await requestFactory.newContext({ baseURL: 'http://127.0.0.1:4180' });
  const response = await api.post('/api/v1/auth/login', {
    headers: { 'X-SVOG-Request': '1' },
    data: { username, password },
  });
  expect(response.ok()).toBeTruthy();
  const csrf = (await response.json()).csrfToken,
    suffix = randomUUID().slice(0, 8);
  const post =
    /**
     * Legt einen synthetischen Datensatz mit CSRF-Token und eigenem Vorgangsschlüssel an.
     * @param path - API-Pfad relativ zu /api/v1.
     * @param data - Ausschließlich synthetische Nutzdaten des Tests.
     * @returns Dekodierte bestätigte JSON-Antwort.
     * @throws Error Wenn der Testserver oder eine erforderliche Testanlage nicht erfolgreich antwortet.
     */
    async (path: string, data: unknown) => {
      const r = await api.post('/api/v1' + path, {
        headers: { 'X-SVOG-Request': '1', 'X-CSRF-Token': csrf, 'Idempotency-Key': randomUUID() },
        data,
      });
      expect(r.ok(), await r.text()).toBeTruthy();
      return r.json();
    };
  const person = (
    await post('/people', {
      first: 'Ada',
      last: 'Test-' + suffix,
      kind: 'member',
      memberNumber: String(Date.now()) + '0007',
    })
  ).result;
  const article = (
    await post('/articles', {
      name: 'Cola ' + suffix,
      size: '0,33 l',
      category: 'Alkoholfrei',
      price: 150,
    })
  ).result;
  return { api, csrf, person, article, post };
}

/**
 * Meldet das persönliche Test-Verwaltungskonto über die echte Oberfläche an.
 * @param page - Isolierte Playwright-Browserseite.
 */
async function login(page: Page) {
  await page.getByRole('button', { name: 'Verwaltung', exact: true }).click();
  await page.getByLabel('Benutzername', { exact: true }).fill(username);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.locator('.admin-heading h1')).toHaveText('Dashboard');
}

/**
 * Öffnet einen Verwaltungsbereich über dessen sichtbaren Navigationsknopf.
 * @param page - Isolierte Playwright-Browserseite.
 * @param name - Exakte sichtbare Beschriftung des Navigationspunkts.
 */
async function nav(page: Page, name: string) {
  await page.locator('.admin-sidebar nav').getByRole('button', { name, exact: true }).click();
}

/**
 * Leitet eine abgefangene Browseranfrage unverändert an den lokalen Testserver weiter.
 * @param route - Abgefangene Browseranfrage an den lokalen Testserver.
 * @returns Tatsächliche HTTP-Antwort des Testservers.
 * @throws Error Wenn der Testserver oder eine erforderliche Testanlage nicht erfolgreich antwortet.
 */
async function fetchRoute(route: Route) {
  const url = new URL(route.request().url());
  return route.fetch({
    url: 'http://127.0.0.1:4180' + url.pathname + url.search,
    headers: { ...route.request().headers(), host: url.host },
  });
}

/**
 * Wählt die synthetische Testperson anhand ihrer stabilen Kennung aus.
 * @param page - Isolierte Playwright-Browserseite.
 * @param id - Stabile Kennung der synthetischen Testperson.
 */
async function choose(page: Page, id: string) {
  await page.locator(`[data-person="${id}"]`).click();
}

/**
 * Gibt einen vierstelligen Test-PIN in den persönlichen Zugangsdialog ein.
 * @param page - Isolierte Playwright-Browserseite.
 * @param value - Vierstelliger Test-PIN einschließlich möglicher führender Nullen.
 */
async function pin(page: Page, value: string) {
  await page.getByLabel('Dein vierstelliger PIN', { exact: true }).fill(value);
  await page
    .getByRole('dialog', { name: 'Konto mit PIN öffnen', exact: true })
    .getByRole('button', { name: 'Konto öffnen', exact: true })
    .click();
}

test('Startfehler ist keine leere Suche und lässt sich erneut laden',
  /** Prüft die Wiederverbindung nach Startabbruch. @param fixtures - Testseite. */
  async ({ page }) => {
  await page.route('**/api/v1/bootstrap',
    /** Simuliert einen Netzfehler. @param route - Startabruf. @returns Abbruch. */
    route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Vereinsserver nicht erreichbar' })).toBeVisible();
  await expect(page.getByTestId('new-guest')).toHaveCount(0);
  await page.unrouteAll();
  await page.getByRole('button', { name: 'Erneut verbinden' }).click();
  await expect(page.getByLabel('Person suchen', { exact: true })).toBeVisible();
});

test('Mobile Konten, Zeitfilter und Fokus nach PIN-Abbruch',
  /** Prüft die mobile Bedienung. @param fixtures - Testseite. @param info - Testausgabe. */
  async ({ page }, info) => {
  const f = await setup();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const search = page.getByLabel('Person suchen', { exact: true });
    await search.fill(f.person.last);
    await expect(page.locator('.list-caption span').first()).toHaveText('1 Person');
    await search.fill('keine-treffer-xyz');
    await page.getByRole('button', { name: 'Suche zurücksetzen' }).click();
    await expect(search).toHaveValue('');
    await choose(page, f.person.id);
    await page.locator(`[data-article="${f.article.id}"]`).click();
    await page.getByTestId('book-now').click();
    await page.getByRole('button', { name: 'Fertig', exact: true }).click();
    await page.getByTestId('public-account-mode').click();
    await choose(page, f.person.id);
    await expect(page.locator('#account-pin')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator(`[data-person="${f.person.id}"]`)).toBeFocused();
    await login(page);
    await expect(page.locator('#range-start')).toBeHidden();
    await page.getByRole('button', { name: 'Filter ändern' }).click();
    await page.locator('#range-start').fill('2099-01-01');
    await page.getByTestId('apply-range').click();
    await expect(page.locator('.range-panel [role=alert]')).toBeVisible();
    const menu = page.getByRole('button', { name: 'Menü', exact: true });
    await menu.press('Enter');
    await page.locator('.admin-sidebar nav button').first().press('Escape');
    await expect(menu).toBeFocused();
    await menu.press('Enter');
    await nav(page, 'Mitgliederkonten');
    await page.getByLabel('Konto suchen').fill(f.person.last);
    await expect(page.locator('.account-list [data-label="Offen"]')).toHaveText('1,50 €');
    const payment = page.getByRole('button', { name: 'Zahlung erfassen' });
    for (const [width, height] of [[390,844],[800,1280],[1024,768],[1280,800],[1920,1080]]) {
      await page.setViewportSize({ width, height });
      await expect(payment).toBeEnabled();
      await page.screenshot({ path: info.outputPath(`accounts-${width}.png`) });
      await expect.poll(
        /** Misst die rechte Aktionskante. @returns Position in Pixeln. */
        () => payment.evaluate(
          /** Bestimmt die Kante des Zahlungsbuttons. @param el - Schaltfläche. @returns Rechte Kante. */
          el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(width);
      expect(await page.evaluate(
        /** Liest die Dokumentbreite. @returns Breite in Pixeln. */
        () => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await payment.press('Enter');
    await expect(page.getByRole('dialog')).toContainText(f.person.last);
  } finally { await f.api.dispose(); }
});

test(
  'ordinary HTTP: booking, PIN account, cash/bank receipt and tablet layout',
  /**
   * Prüft Buchung, persönlichen PIN-Zugang, Bar- und Bankzahlung, PDF-Beleg und Tabletansichten über gewöhnliches HTTP.
   * @param fixtures - Isolierte Browserseite aus dem Playwright-Testkontext.
   * @param info - Playwright-Testkontext für Screenshots und PDF-Ausgabepfade.
   */
  async ({ page }, info) => {
    const f = await setup();
    try {
      await page.goto('/');
      expect(
        await page.evaluate(
          /**
           * Prüft, ob die Testseite wie der produktive HTTP-Betrieb ohne sicheren Browserkontext läuft.
           * @returns Wahr nur für einen vom Browser als sicher eingestuften Kontext.
           */
          () => window.isSecureContext,
        ),
      ).toBe(false);
      const bootstrap = await page.evaluate(
        /**
         * Liest den öffentlichen Startzustand zur Prüfung der Datenminimierung.
         * @returns JSON-Startzustand ohne private Verwaltungsdaten.
         */
        async () => {
          const r = await fetch('/api/v1/bootstrap');
          return r.json();
        },
      );
      expect(bootstrap.state.bookings).toEqual([]);
      expect(JSON.stringify(bootstrap)).not.toContain(f.person.memberNumber);
      await choose(page, f.person.id);
      await page.locator(`[data-article="${f.article.id}"]`).click();
      await page.locator(`[data-article="${f.article.id}"]`).click();
      await page.getByTestId('book-now').click();
      await expect(page.locator('.success-screen')).toBeVisible();
      await page.getByRole('button', { name: 'Fertig', exact: true }).click();
      await page.getByTestId('public-account-mode').click();
      await choose(page, f.person.id);
      await pin(page, '0000');
      await expect(page.getByRole('dialog')).toContainText('Der PIN stimmt nicht');
      await pin(page, '0007');
      await expect(page.locator('.public-account')).toBeVisible();
      await expect(page.locator('.public-account-metrics article>strong').last()).toHaveText(
        '3,00 €',
      );
      await page.locator('.public-account-footer .button').click();
      const billingResponse = await f.api.patch('/api/v1/admin/people/'+f.person.id+'/billing', {headers:{'X-SVOG-Request':'1','X-CSRF-Token':f.csrf},data:{street:'Syntheticstra?e 1',postalCode:'00000',city:'Teststadt'}});
      expect(billingResponse.ok()).toBeTruthy();
      const invoiceMonth=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit'}).format(new Date());
      const invoicePreview=await (await f.api.get('/api/v1/admin/invoices/preview?personId='+f.person.id+'&month='+invoiceMonth)).json();
      const invoice=(await f.post('/admin/invoices',{personId:f.person.id,month:invoiceMonth,previewToken:invoicePreview.previewToken})).invoice;
      await login(page);
      await nav(page, 'Mitgliederkonten');
      await page.getByLabel('Konto suchen', { exact: true }).fill(f.person.last);
      for (const [method, amount, label, confirm] of [
        [
          'bank',
          '1.00',
          'Eingegangene Überweisung in Euro',
          'Überweisung eingegangen · bestätigen',
        ],
        ['cash', '2.00', 'Erhaltenes Bargeld in Euro', 'Bargeld erhalten · bestätigen'],
      ]) {
        await page.getByRole('button', { name: 'Zahlung erfassen', exact: true }).click();
        await page.getByLabel('Zahlungsart', { exact: true }).selectOption(method);
        if(method==='bank') await page.getByLabel('Rechnung', {exact:true}).selectOption(invoice.id);
        await page.getByLabel(label, { exact: true }).fill(amount);
        await page.getByRole('button', { name: confirm, exact: true }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await nav(page, 'Monatsbeleg');
      await expect(page.locator('.receipt-cash>strong')).toHaveText('2,00 €');
      await expect(page.locator('.receipt-bank-total>strong')).toHaveText('1,00 €');
      await expect(page.locator('.receipt-total>strong')).toHaveText('3,00 €');
      const monthly = await (await f.api.get('/api/v1/reports/monthly?month=' + invoiceMonth)).json();
      expect(monthly.totalCash).toBe(200);
      expect(monthly.totalBank).toBe(100);
      expect(monthly.totalReceived).toBe(300);
      await expect(page.locator('.receipt-bank .surface-heading>strong')).toHaveText('1,00 €');
      const downloading = page.waitForEvent('download');
      await page.getByTestId('receipt-export').click();
      const file = await downloading;
      const filename = info.outputPath('Einnahmenbeleg.pdf');
      await file.saveAs(filename);
      expect((await readFile(filename)).subarray(0, 5).toString()).toBe('%PDF-');
      for (const [width, height] of [
        [1280, 800],
        [1024, 768],
        [800, 1280],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(
            /**
             * Prüft den horizontalen Seitenüberlauf für das aktuelle Tabletformat.
             * @returns Wahr ohne horizontalen Seitenüberlauf.
             */
            () =>
              page.evaluate(
                /**
                 * Prüft den horizontalen Seitenüberlauf für das aktuelle Tabletformat.
                 * @returns Wahr ohne horizontalen Seitenüberlauf.
                 */
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
          )
          .toBe(true);
        await page.screenshot({ path: info.outputPath(`receipt-${width}.png`) });
      }
      await page.getByRole('button', { name: 'Menü', exact: true }).click();
      await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Wer bist du?', exact: true })).toBeVisible();
      const after = await page.evaluate(
        /**
         * Liest den öffentlichen Startzustand nach der bestätigten Verwaltungsabmeldung.
         * @returns JSON-Startzustand ohne Verwaltungssitzung und private Zahlungen.
         */
        async () => {
          const r = await fetch('/api/v1/bootstrap');
          return r.json();
        },
      );
      expect(after.admin).toBeNull();
      expect(after.state.payments).toEqual([]);
    } finally {
      await f.api.dispose();
    }
  },
);

test(
  'lost booking response retries same transaction after a price refresh',
  /**
   * Prüft die idempotente Wiederholung einer Buchung nach verlorener Antwort und zwischenzeitlicher Preisänderung.
   * @param fixtures - Isolierte Browserseite aus dem Playwright-Testkontext.
   */
  async ({ page }) => {
    const f = await setup();
    try {
      const keys: string[] = [];
      let first = true;
      await page.route(
        '**/api/v1/bookings',
        /**
         * Simuliert den Verlust genau der ersten Buchungsantwort und erfasst die verwendeten Vorgangsschlüssel.
         * @param route - Abgefangene Browseranfrage an den lokalen Testserver.
         */
        async (route) => {
          keys.push(route.request().headers()['idempotency-key']);
          const response = await fetchRoute(route);
          if (first) {
            first = false;
            await route.abort('failed');
          } else await route.fulfill({ response });
        },
      );
      await page.goto('/');
      await choose(page, f.person.id);
      await page.locator(`[data-article="${f.article.id}"]`).click();
      await page.getByTestId('book-now').click();
      await expect(page.getByTestId('book-now')).toContainText('Status erneut prüfen');
      const updated = await f.api.patch('/api/v1/articles/' + f.article.id, {
        headers: { 'X-SVOG-Request': '1', 'X-CSRF-Token': f.csrf },
        data: {
          name: f.article.name,
          size: f.article.size,
          category: f.article.category,
          price: 200,
          active: true,
          art: 'water',
        },
      });
      expect(updated.ok()).toBeTruthy();
      // The public poll refreshes prices while the unconfirmed request must keep its original payload.
      await page.clock.install();
      await page.clock.fastForward(31000);
      await page.getByTestId('book-now').click();
      await expect(page.locator('.success-screen')).toBeVisible();
      expect(keys).toHaveLength(2);
      expect(keys[0]).toBe(keys[1]);
      const state = (await (await f.api.get('/api/v1/admin/state')).json()).state;
      const bookings = state.bookings.filter(
        /**
         * Begrenzt die Prüfung auf Buchungen der synthetischen Testperson.
         * @param b - Buchung aus dem synthetischen Testbestand.
         * @returns Wahr bei passender Testpersonenkennung.
         */
        (b: any) => b.personId === f.person.id,
      );
      expect(bookings).toHaveLength(1);
      expect(bookings[0].lines[0].price).toBe(150);
    } finally {
      await f.api.dispose();
    }
  },
);

for (const origin of ['selection', 'order'])
  test(
    'late PIN response after cancelling ' + origin + ' is discarded and its grant revoked',
    /**
     * Prüft, dass eine nach Abbruch eintreffende PIN-Antwort verworfen und ihre Sitzung widerrufen wird.
     * @param fixtures - Isolierte Browserseite aus dem Playwright-Testkontext.
     */
    async ({ page }) => {
      const f = await setup();
      let release!: () => void;
      const gate = new Promise<void>(
        /**
         * Stellt eine Freigabefunktion für die gezielt verzögerte Testantwort bereit.
         * @param resolve - Freigabefunktion des kontrolliert verzögerten Test-Promises.
         * @returns Zugewiesene Freigabefunktion; der Promise-Konstruktor ignoriert den Rückgabewert.
         */
        (resolve) => (release = resolve),
      );
      let intercepted!: () => void;
      const started = new Promise<void>(
        /**
         * Stellt eine Freigabefunktion für die gezielt verzögerte Testantwort bereit.
         * @param resolve - Freigabefunktion des kontrolliert verzögerten Test-Promises.
         * @returns Zugewiesene Freigabefunktion; der Promise-Konstruktor ignoriert den Rückgabewert.
         */
        (resolve) => (intercepted = resolve),
      );
      try {
        await page.route(
          '**/api/v1/account/login',
          /**
           * Verzögert die bereits vom Server bestätigte PIN-Antwort bis zum Abbruch im Browser.
           * @param route - Abgefangene Browseranfrage an den lokalen Testserver.
           */
          async (route) => {
            const response = await fetchRoute(route);
            intercepted();
            await gate;
            await route.fulfill({ response });
          },
        );
        await page.goto('/');
        if (origin === 'selection') await page.getByTestId('public-account-mode').click();
        await choose(page, f.person.id);
        if (origin === 'order')
          await page.getByRole('button', { name: 'Mein Konto', exact: true }).click();
        await pin(page, '0007');
        await started;
        await page
          .getByRole('dialog')
          .getByRole('button', { name: 'Abbrechen', exact: true })
          .click();
        release();
        await expect(page.locator('.public-account')).toHaveCount(0);
        await expect
          .poll(
            /**
             * Fragt den persönlichen Sitzungsstatus zur Prüfung des serverseitigen Widerrufs ab.
             * @returns HTTP-Status der persönlichen Zustandsabfrage; nach Widerruf 401.
             */
            async () =>
              page.evaluate(
                /**
                 * Fragt den persönlichen Sitzungsstatus zur Prüfung des serverseitigen Widerrufs ab.
                 * @returns HTTP-Status der persönlichen Zustandsabfrage; nach Widerruf 401.
                 */
                async () => {
                  const r = await fetch('/api/v1/account/state');
                  return r.status;
                },
              ),
          )
          .toBe(401);
      } finally {
        release();
        await f.api.dispose();
      }
    },
  );

test(
  'failed admin logout locks the screen until server confirmation',
  /**
   * Prüft die Bildschirmsperre einer fehlgeschlagenen Verwaltungsabmeldung auch nach einem Reload.
   * @param fixtures - Isolierte Browserseite aus dem Playwright-Testkontext.
   */
  async ({ page }) => {
    await page.goto('/');
    await login(page);
    await page.route(
      '**/api/v1/auth/logout',
      /**
       * Simuliert den Verbindungsabbruch während der Verwaltungsabmeldung.
       * @param route - Abgefangene Browseranfrage an den lokalen Testserver.
       */
      (route) => route.abort('failed'),
    );
    await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Abmeldung noch nicht bestätigt', exact: true }),
    ).toBeVisible();
    await expect(page.locator('.admin-shell')).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Abmeldung noch nicht bestätigt', exact: true }),
    ).toBeVisible();
    await page.unroute('**/api/v1/auth/logout');
    await page.getByRole('button', { name: 'Abmeldung erneut prüfen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Wer bist du?', exact: true })).toBeVisible();
  },
);

test(
  'guest self-registration and personal PIN change need no administration',
  /**
   * Prüft Gastanlage und persönliche PIN-Änderung ohne Verwaltungszugriff.
   * @param fixtures - Isolierte Browserseite aus dem Playwright-Testkontext.
   */
  async ({ page }) => {
    const surname = 'Gast-' + randomUUID().slice(0, 8);
    await page.goto('/');
    await page.getByTestId('new-guest').click();
    await page.getByLabel('Vorname', { exact: true }).fill('Testgast');
    await page.getByLabel('Nachname', { exact: true }).fill(surname);
    await page.getByLabel('Persönlicher PIN', { exact: true }).fill('0426');
    await page.getByLabel('PIN wiederholen', { exact: true }).fill('0426');
    await page.getByRole('button', { name: 'Gast anlegen', exact: true }).click();
    await page.getByRole('button', { name: 'Mein Konto', exact: true }).click();
    await pin(page, '0426');
    await expect(page.locator('.public-account')).toBeVisible();
    await page.getByRole('button', { name: 'PIN ändern', exact: true }).click();
    await page.getByLabel('Bisheriger PIN', { exact: true }).fill('0426');
    await page.getByLabel('Neuer PIN', { exact: true }).fill('0726');
    await page.getByLabel('Neuen PIN wiederholen', { exact: true }).fill('0726');
    await page.getByRole('button', { name: 'PIN speichern', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.public-account')).toBeVisible();
    await page.locator('.public-account-footer .button').click();
    await page.getByTestId('public-account-mode').click();
    await page.getByRole('button').filter({ hasText: surname }).click();
    await pin(page, '0426');
    await expect(page.getByRole('dialog')).toContainText('Der PIN stimmt nicht');
    await pin(page, '0726');
    await expect(page.locator('.public-account')).toBeVisible();
    await expect(page.locator('.public-account-metrics article>strong').last()).toHaveText(
      '0,00 €',
    );
  },
);

// Normal press duration lets Angular process pointerdown before release; instant clicks miss the regression.
for (const kind of ['member', 'guest'] as const) {
  test(`${kind}: account and edit actions survive pointer interaction`,
    /** Prüft Zeigeraktionen. @param fixtures - Testseite. @param info - Testausgabe. */
    async ({ page }, info) => {
    const f = await setup();
    try {
      const person = kind === 'member' ? f.person : (await f.post('/people', {
        first: 'Gast', last: f.person.last, kind: 'guest', pin: '1234',
      })).result;
      await f.post('/bookings', { personId: person.id, items: [{ articleId: f.article.id, quantity: 2 }], expectedPrices: { [f.article.id]: 150 } });
      await page.goto('/');
      await login(page);
      await nav(page, kind === 'member' ? 'Mitglieder' : 'Gäste');
      await page.getByLabel('Personen suchen', { exact: true }).fill(person.last);
      for (const [width, height] of [[1280, 800], [800, 1280]]) {
        await page.setViewportSize({ width, height });
        await page.getByRole('button', { name: 'Konto', exact: true }).click({ delay: 120 });
        const accountDialog = page.getByRole('dialog', { name: 'Kontoaufstellung', exact: true });
        await expect(accountDialog).toBeVisible();
        await expect(accountDialog).toContainText(`${person.first} ${person.last}`);
        await expect(accountDialog).toContainText('3,00');
        await page.screenshot({ path: info.outputPath(`account-${width}.png`) });
        await page.keyboard.press('Escape');
        await expect(accountDialog).toHaveCount(0);
        await page.getByRole('button', { name: `${person.first} ${person.last} bearbeiten`, exact: true }).click({ delay: 120 });
        const editDialog = page.getByRole('dialog', { name: 'Person bearbeiten', exact: true });
        await expect(editDialog).toBeVisible();
        await expect(editDialog.getByLabel('Vorname', { exact: true })).toHaveValue(person.first);
        await expect(editDialog.getByLabel('Nachname', { exact: true })).toHaveValue(person.last);
        await page.screenshot({ path: info.outputPath(`edit-${width}.png`) });
        await editDialog.getByRole('button', { name: 'Abbrechen', exact: true }).click({ delay: 120 });
      }
      await page.getByRole('button', { name: `${person.first} ${person.last} bearbeiten`, exact: true }).click({ delay: 120 });
      await page.getByLabel('Vorname', { exact: true }).fill('Geändert');
      await page.getByRole('button', { name: 'Speichern', exact: true }).click({ delay: 120 });
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.reload();
      await nav(page, kind === 'member' ? 'Mitglieder' : 'Gäste');
      await page.getByLabel('Personen suchen', { exact: true }).fill(person.last);
      await expect(page.getByRole('button', { name: `Geändert ${person.last} bearbeiten`, exact: true })).toBeVisible();
      const state = (await (await f.api.get('/api/v1/admin/state')).json()).state;
      expect(state.people.find(/** Sucht die Testperson. @param p - Person. @returns Treffer. */ (p: any) => p.id === person.id).first).toBe('Geändert');
    } finally {
      await f.api.dispose();
    }
  });
}

for (const kind of ['member', 'guest'] as const) {
  test(`${kind}: settled person is removed from active selection while booking history remains`,
    /** Prüft die logische Löschung mit echten Tablet-Klicks und erhaltenen historischen Personenbezügen. @param fixtures - Isolierte Browserseite. @param info - Testkontext für Screenshots. */
    async ({ page }, info) => {
      const f = await setup();
      try {
        const person = kind === 'member' ? f.person : (await f.post('/people', {
          first: 'Gast', last: f.person.last, kind: 'guest', pin: '1234',
        })).result;
        await f.post('/bookings', { personId: person.id, items: [{ articleId: f.article.id, quantity: 2 }], expectedPrices: { [f.article.id]: 150 } });
        await page.setViewportSize(kind === 'member' ? { width: 1280, height: 800 } : { width: 800, height: 1280 });
        await page.goto('/');
        await login(page);
        await nav(page, kind === 'member' ? 'Mitglieder' : 'Gäste');
        await page.getByLabel('Personen suchen', { exact: true }).fill(person.last);
        const remove = page.getByRole('button', { name: `${person.first} ${person.last} löschen`, exact: true });
        await expect(remove).toBeDisabled();
        await f.post('/payments', { personId: person.id, amount: 300, method: 'cash', receivedOn: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) });
        await page.reload();
        await nav(page, kind === 'member' ? 'Mitglieder' : 'Gäste');
        await page.getByLabel('Personen suchen', { exact: true }).fill(person.last);
        await expect(remove).toBeEnabled();
        await remove.click({ delay: 120 });
        const dialog = page.getByRole('dialog', { name: 'Person löschen', exact: true });
        await expect(dialog).toContainText(`${person.first} ${person.last}`);
        await expect(dialog).toContainText('Buchungen, Zahlungen und Rechnungen bleiben');
        await page.screenshot({ path: info.outputPath(`delete-${kind}.png`) });
        await dialog.getByRole('button', { name: 'Person löschen', exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(remove).toHaveCount(0);
        await page.reload();
        await nav(page, kind === 'member' ? 'Mitglieder' : 'Gäste');
        await page.getByLabel('Personen suchen', { exact: true }).fill(person.last);
        await expect(remove).toHaveCount(0);
        await nav(page, 'Buchungen');
        await page.getByLabel('Buchungen suchen', { exact: true }).fill(person.last);
        await expect(page.locator('tbody')).toContainText(`${person.first} ${person.last}`);
        await page.screenshot({ path: info.outputPath(`history-${kind}.png`) });
        const state = (await (await f.api.get('/api/v1/admin/state')).json()).state;
        expect(state.people.find(/** Sucht die Testperson. @param p - Person. @returns Treffer. */ (p: any) => p.id === person.id).deleted).toBe(true);
        expect(state.bookings.filter(/** Prüft die Zuordnung. @param b - Buchung. @returns Treffer. */ (b: any) => b.personId === person.id)).toHaveLength(1);
        // A fresh unauthenticated browser confirms removal from self-service selection.
        await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
        await expect(page.locator(`[data-person="${person.id}"]`)).toHaveCount(0);
      } finally { await f.api.dispose(); }
    });
}
