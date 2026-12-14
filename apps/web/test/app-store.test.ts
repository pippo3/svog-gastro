import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppStore } from '../src/app/app-store.service.js';
const empty = { people: [], articles: [], bookings: [], payments: [] };
const secretState = {
  ...empty,
  people: [{ id: 'p', first: 'Private', last: 'Member', kind: 'member' as const }],
  payments: [
    {
      id: 'pay',
      personId: 'p',
      date: '2026-12-01T10:00:00.000Z',
      amount: 250,
      actor: 'Kasse',
      method: 'cash' as const,
    },
  ],
};
const admin = { id: 'a', username: 'board', displayName: 'Vorstand', role: 'board' as const };
/**
 * Erzeugt eine im Test gezielt verzögerbare HTTP-Antwort.
 * @returns Promise und Freigabefunktion zur Simulation verspäteter Serverantworten.
 */
function deferred() {
  let release!: (response: Response) => void;
  const promise = new Promise<Response>(
    /**
     * Stellt die Freigabefunktion für die im Test verzögerte Antwort bereit.
     * @param resolve - Funktion zur Übergabe des erfolgreich geladenen Ergebnisses.
     * @returns Ergebnis des beschriebenen Verarbeitungsschritts.
     */ (resolve) => (release = resolve),
  );
  return { promise, release };
}
const json =
  /**
   * Erzeugt eine erfolgreiche JSON-Antwort für einen isolierten Store-Test.
   * @param value - Zu formatierender oder zu serialisierender Zellwert.
   * @returns HTTP-Antwort mit Status 200 und JSON-Inhalt.
   */
  (value: unknown) =>
    new Response(JSON.stringify(value), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
test(
  'late admin mutation cannot repopulate private state after access was discarded',

  /**
   * Prüft, dass verspätete API-Antworten nach Zugangsverlust keine privaten Kontodaten wiederherstellen.
   * @remarks Ersetzt fetch nur während des Tests und beendet den Store-Timer im finally-Block.
   */
  async () => {
    const store = new AppStore(),
      oldFetch = globalThis.fetch,
      waiting = deferred();
    globalThis.fetch =
      /**
       * Hält die simulierte API-Antwort bis zur Freigabe durch den Test zurück.
       * @returns Vom Test freizugebende HTTP-Antwort.
       */
      () => waiting.promise;
    try {
      store.admin.set(admin);
      store.state.set(secretState);
      const pending = store.mutate('/payments', 'POST', {}, 'test-mutation-key');
      store.forgetAdmin();
      waiting.release(json({ result: { id: 'saved' }, state: secretState }));
      assert.deepEqual(await pending, { id: 'saved' });
      assert.deepEqual(store.state(), empty);
      assert.equal(store.admin(), null);
    } finally {
      globalThis.fetch = oldFetch;
      store.ngOnDestroy();
    }
  },
);
test(
  'late correct PIN grant is rejected and revoked after cancellation',

  /**
   * Protokolliert Testaufrufe und simuliert eine verspätete PIN-Antwort mit anschließender Abmeldung.
   */
  async () => {
    const store = new AppStore(),
      oldFetch = globalThis.fetch,
      waiting = deferred();
    const paths: string[] = [];
    globalThis.fetch =
      /**
       * Protokolliert Testaufrufe und simuliert eine verspätete PIN-Antwort mit anschließender Abmeldung.
       * @param input - Vom Test abgefangene Fetch-Adresse.
       * @returns Verzögerte Erstantwort oder erfolgreiche Abmeldeantwort.
       */
      async (input) => {
        paths.push(String(input));
        return paths.length === 1 ? waiting.promise : json({ ok: true });
      };
    try {
      const pending = store.openAccount('p', '0007');
      store.forgetAccount();
      waiting.release(
        json({
          personId: 'p',
          state: secretState,
          csrfToken: 'test-token',
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      );
      await assert.rejects(pending, /abgebrochen/);
      assert.equal(store.accountPerson(), null);
      assert.deepEqual(store.state().payments, []);
      assert.deepEqual(paths, ['/api/v1/account/login', '/api/v1/account/logout']);
    } finally {
      globalThis.fetch = oldFetch;
      store.ngOnDestroy();
    }
  },
);
