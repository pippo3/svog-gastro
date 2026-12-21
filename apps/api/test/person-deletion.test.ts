import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApplication, createAdmin } from '../src/app.js';

const headers = { 'X-SVOG-Request': '1' };

/**
 * Erstellt eine isolierte API mit Testperson, Artikel und persönlichem Verwaltungszugang.
 * @param kind - Synthetisches Mitglied oder synthetischer Gast.
 * @returns API, angemeldeter Testagent und Hilfen für bestätigte Testmutationen.
 */
async function fixture(kind: 'member' | 'guest' = 'member') {
  const instance = createApplication({ database: ':memory:', invoicing: {
    name: 'Testverein', street: 'Testweg 1', postalCode: '00000', city: 'Testort', iban: 'TEST',
  } });
  createAdmin(instance.database, { username: 'board', displayName: 'Testvorstand', role: 'board', password: 'synthetic-password-for-deletion' });
  const agent = request.agent(instance.app);
  const login = await agent.post('/api/v1/auth/login').set(headers).send({ username: 'board', password: 'synthetic-password-for-deletion' });
  assert.equal(login.status, 200);
  const csrf = login.body.csrfToken;
  /** Sendet eine autorisierte synthetische Mutation mit eindeutiger Vorgangskennung. @param path - API-Pfad. @param body - Synthetische Nutzdaten. @returns HTTP-Antwort. */
  const post = (path: string, body: unknown) => agent.post('/api/v1' + path).set(headers).set('X-CSRF-Token', csrf).set('Idempotency-Key', randomUUID()).send(body);
  const personResponse = await post('/people', { first: 'Ada', last: 'Testperson', kind, ...(kind === 'member' ? { memberNumber: '12345678' } : { pin: '2468' }) });
  assert.equal(personResponse.status, 200);
  const articleResponse = await post('/articles', { name: 'Testwasser', size: '', category: 'Getränke', price: 150 });
  assert.equal(articleResponse.status, 200);
  const person = personResponse.body.result;
  /** Fordert die logische Löschung mit CSRF-Schutz und wiederholbarer Kennung an. @param key - Vorgangskennung. @returns HTTP-Antwort. */
  const remove = (key = randomUUID()) => agent.delete('/api/v1/people/' + person.id).set(headers).set('X-CSRF-Token', csrf).set('Idempotency-Key', key).send({});
  return { instance, agent, csrf, person, article: articleResponse.body.result, post, remove };
}

for (const kind of ['member', 'guest'] as const) {
  test(`${kind}: deletion requires settled debts and preserves history while blocking new activity`,
    /** Prüft die vollständige Löschungskette einschließlich bezahlter Rechnung und gesperrtem persönlichem Zugang. */
    async () => {
      const f = await fixture(kind);
      try {
        const bookingResponse = await f.post('/bookings', { personId: f.person.id, items: [{ articleId: f.article.id, quantity: 2 }] });
        assert.equal(bookingResponse.status, 200);
        const booking = bookingResponse.body.result;
        const beforePayment = await f.remove();
        assert.equal(beforePayment.status, 409);
        assert.equal(beforePayment.body.error.code, 'ACCOUNT_NOT_SETTLED');
        const billing = await f.agent.patch('/api/v1/admin/people/' + f.person.id + '/billing').set(headers).set('X-CSRF-Token', f.csrf).send({ street: 'Test 1', postalCode: '00000', city: 'Testort' });
        assert.equal(billing.status, 200);
        const month = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 7);
        const preview = await f.agent.get('/api/v1/admin/invoices/preview').query({ personId: f.person.id, month });
        assert.equal(preview.status, 200);
        const invoiceResponse = await f.post('/admin/invoices', { personId: f.person.id, month, previewToken: preview.body.previewToken });
        assert.equal(invoiceResponse.status, 200);
        const invoice = invoiceResponse.body.invoice;
        const originalPdf = await f.agent.get('/api/v1/admin/invoices/' + invoice.id + '/pdf');
        const paymentResponse = await f.post('/payments', { personId: f.person.id, amount: 150, method: 'bank', receivedOn: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), invoiceId: invoice.id });
        assert.equal(paymentResponse.status, 200);
        assert.equal((await f.remove()).status, 409);
        assert.equal((await f.post('/payments', { personId: f.person.id, amount: 150, method: 'bank', receivedOn: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), invoiceId: invoice.id })).status, 200);
        const personal = request.agent(f.instance.app);
        assert.equal((await personal.post('/api/v1/account/login').set(headers).send({ personId: f.person.id, pin: kind === 'member' ? '5678' : '2468' })).status, 200);
        const key = randomUUID();
        const deleted = await f.remove(key);
        assert.equal(deleted.status, 200);
        assert.equal(deleted.body.result.deleted, true);
        assert.equal((f.instance.database.prepare('SELECT deleted FROM people WHERE id=?').get(f.person.id) as any).deleted, 1);
        assert.equal((f.instance.database.prepare('SELECT count(*) n FROM bookings').get() as any).n, 1);
        assert.equal((f.instance.database.prepare('SELECT count(*) n FROM payments').get() as any).n, 2);
        assert.equal((f.instance.database.prepare('SELECT count(*) n FROM invoices').get() as any).n, 1);
        assert.equal((await f.remove(key)).status, 200);
        assert.equal((await f.remove()).status, 200);
        assert.equal((f.instance.database.prepare("SELECT count(*) n FROM audit WHERE action='person.deleted'").get() as any).n, 1);
        assert.equal((await personal.get('/api/v1/account/state')).status, 401);
        assert.equal((await request(f.instance.app).post('/api/v1/account/login').set(headers).send({ personId: f.person.id, pin: kind === 'member' ? '5678' : '2468' })).status, 401);
        const publicState = (await request(f.instance.app).get('/api/v1/bootstrap')).body.state;
        assert.equal(publicState.people.length, 0);
        const history = (await f.agent.get('/api/v1/admin/state')).body.state;
        assert.equal(history.people[0].deleted, true);
        assert.equal(history.bookings[0].personId, f.person.id);
        assert.deepEqual((await f.agent.get('/api/v1/admin/invoices/' + invoice.id + '/pdf')).body, originalPdf.body);
        const report = await f.agent.get('/api/v1/reports/monthly').query({ month });
        assert.equal(report.body.totalBank, 300);
        assert.equal(report.body.bankPayers[0].name, 'Ada Testperson');
        for (const response of [
          await f.post('/bookings', { personId: f.person.id, items: [{ articleId: f.article.id, quantity: 1 }] }),
          await f.post('/payments', { personId: f.person.id, amount: 1, method: 'cash', receivedOn: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) }),
          await f.post('/payments/' + paymentResponse.body.result.id + '/reversal', { note: 'Testkorrektur' }),
          await f.post('/bookings/' + booking.id + '/correction', { quantities: [3], note: 'Testkorrektur' }),
        ]) {
          assert.equal(response.status, 409);
          assert.equal(response.body.error.code, 'PERSON_DELETED');
        }
        const patch = await f.agent.patch('/api/v1/people/' + f.person.id).set(headers).set('X-CSRF-Token', f.csrf).send({ first: 'Neu', last: 'Testperson', kind, ...(kind === 'member' ? { memberNumber: '12345678' } : {}) });
        assert.equal(patch.status, 409);
        assert.equal((await f.agent.get('/api/v1/admin/invoices/preview').query({ personId: f.person.id, month })).status, 409);
        assert.equal((await f.agent.get('/api/v1/admin/invoices/' + invoice.id)).status, 200);
      } finally { f.instance.close(); }
    });
}

test('deletion rejects credit balances, missing authorization, missing CSRF and missing request keys',
  /** Prüft Saldo exakt null und die serverseitigen Zugriffsgrenzen unabhängig von der Oberfläche. */
  async () => {
    const f = await fixture();
    try {
      assert.equal((await request(f.instance.app).delete('/api/v1/people/' + f.person.id).set(headers).send({})).status, 401);
      assert.equal((await f.agent.delete('/api/v1/people/' + f.person.id).set(headers).send({})).status, 403);
      assert.equal((await f.agent.delete('/api/v1/people/' + f.person.id).set(headers).set('X-CSRF-Token', f.csrf).send({})).status, 400);
      f.instance.database.prepare('INSERT INTO payments VALUES(?,?,?,?,?,?)').run(randomUUID(), f.person.id, new Date().toISOString(), 100, 'Test', 'cash');
      const response = await f.remove();
      assert.equal(response.status, 409);
      assert.equal(response.body.error.code, 'ACCOUNT_NOT_SETTLED');
      assert.equal((f.instance.database.prepare('SELECT deleted FROM people').get() as any).deleted, 0);
    } finally { f.instance.close(); }
  });

test('deletion and personal session invalidation roll back together when audit fails',
  /** Prüft die atomare Erhaltung von Person und persönlicher Sitzung bei einem gescheiterten Löschvorgang. */
  async () => {
    const f = await fixture();
    try {
      const personal = request.agent(f.instance.app);
      assert.equal((await personal.post('/api/v1/account/login').set(headers).send({ personId: f.person.id, pin: '5678' })).status, 200);
      f.instance.database.exec("CREATE TRIGGER reject_person_delete BEFORE INSERT ON audit WHEN NEW.action='person.deleted' BEGIN SELECT RAISE(FAIL,'synthetic audit failure'); END");
      assert.equal((await f.remove()).status, 409);
      assert.equal((f.instance.database.prepare('SELECT deleted FROM people').get() as any).deleted, 0);
      assert.equal((await personal.get('/api/v1/account/state')).status, 200);
    } finally { f.instance.close(); }
  });
