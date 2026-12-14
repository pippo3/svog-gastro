import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/database.js';
import { hashSecret, checkSecret } from '../src/auth.js';
import { importInitialData } from '../src/initial-data.js';

const member = { first: 'Test', last: 'Mitglied', memberNumber: '12345678' };
const article = {
  name: 'Testgetränk',
  size: '',
  category: 'Getränke',
  price: 150,
  art: 'bottle',
};

test(
  'initial import is atomic, repeatable and preserves changed PINs and historical prices',
  /** Prüft Wiederholung und Konflikte ausschließlich mit synthetischen Stammdaten. */
  () => {
    const db = openDatabase(':memory:');
    try {
      assert.deepEqual(
        importInitialData(db, { members: [member], articles: [article] }),
        { createdMembers: 1, createdArticles: 1 },
      );
      const changedPin = hashSecret('9876');
      db.prepare('UPDATE people SET pin_hash=?').run(changedPin);
      assert.deepEqual(
        importInitialData(db, { members: [member], articles: [article] }),
        { createdMembers: 0, createdArticles: 0 },
      );
      assert.ok(
        checkSecret(
          '9876',
          (db.prepare('SELECT pin_hash FROM people').get() as any).pin_hash,
        ),
      );
      assert.throws(
        /** Verifiziert den vollständigen Rollback bei einer widersprüchlichen Preisangabe.
 * @returns Importanzahlen ausschließlich bei unerwartet erfolgreichem Import.
 */
        () =>
          importInitialData(db, {
            members: [{ ...member, memberNumber: '87654321' }],
            articles: [{ ...article, price: 180 }],
          }),
        /abweichend/,
      );
      assert.equal(
        (db.prepare('SELECT count(*) n FROM people').get() as any).n,
        1,
      );
      assert.equal(
        (db.prepare('SELECT price FROM articles').get() as any).price,
        150,
      );
      for (const table of ['bookings', 'payments', 'users'])
        assert.equal(
          (db.prepare(`SELECT count(*) n FROM ${table}`).get() as any).n,
          0,
        );
      assert.equal(
        (db.prepare('SELECT count(*) n FROM audit').get() as any).n,
        2,
      );
    } finally {
      db.close();
    }
  },
);

test(
  'initial import rejects fractional cents, duplicate identities and unexpected private fields',
  /** Prüft Eingabegrenzen, ohne ungültige Datensätze zu speichern. */
  () => {
    const db = openDatabase(':memory:');
    try {
      for (const data of [
        { members: [], articles: [{ ...article, price: 1.5 }] },
        { members: [member, member], articles: [] },
        { members: [], articles: [article, article] },
        {
          members: [{ ...member, email: 'test@example.invalid' }],
          articles: [],
        },
      ])
        assert.throws(
          /** Verlangt die Ablehnung der jeweiligen ungültigen Importdatei.
 * @returns Importanzahlen ausschließlich bei unerwartet erfolgreichem Import.
 */
          () => importInitialData(db, data),
        );
      assert.equal(
        (db.prepare('SELECT count(*) n FROM people').get() as any).n,
        0,
      );
    } finally {
      db.close();
    }
  },
);
