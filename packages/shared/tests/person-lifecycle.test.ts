import { test } from 'node:test';
import assert from 'node:assert/strict';
import { account, recordBooking, recordPayment, correctBooking, type State } from '../src/domain.ts';
import { createMonthlyReceipt } from '../src/monthly-receipt.ts';

test('deleted people retain historical balances and monthly consumption but reject new financial changes',
  /** Prüft die Löschkennzeichnung direkt an den gemeinsam genutzten Fachregeln ohne API-Schutz als Voraussetzung. */
  () => {
    const state: State = {
      people: [{ id: 'p', first: 'Test', last: 'Archiv', kind: 'member', deleted: true }],
      articles: [{ id: 'a', name: 'Wasser', size: '', category: 'Getränke', price: 150, active: true, art: '' }],
      bookings: [{ id: 'b', personId: 'p', date: '2026-02-10T12:00:00Z', status: 'posted', note: '', lines: [
        { articleId: 'a', name: 'Wasser', size: '', category: 'Getränke', price: 150, quantity: 2 },
      ] }], payments: [],
    };
    assert.equal(account(state, 'p').open, 300);
    assert.equal(createMonthlyReceipt(state, '2026-02', 'Test').totalConsumption, 300);
    assert.throws(
      /** Versucht einen neuen Verzehr gegen die archivierte Person. */
      () => recordBooking(state, 'p', { a: 1 }),
    );
    assert.throws(
      /** Versucht eine ansonsten gültige Teilzahlung auf ein archiviertes Konto. */
      () => recordPayment(state, 'p', 100, 'Test'),
    );
    assert.throws(
      /** Versucht eine ansonsten gültige Erhöhung eines historischen Verzehrs. */
      () => correctBooking(state, 'b', [3], 'Testkorrektur'), /gelöschte Personen/,
    );
    assert.equal(state.bookings.length, 1);
    assert.equal(state.payments.length, 0);
    assert.equal(account(state, 'p').open, 300);
  });
