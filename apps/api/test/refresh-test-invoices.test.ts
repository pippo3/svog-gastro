import test from 'node:test';
import assert from 'node:assert/strict';
import SQLite from 'better-sqlite3';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db/database.js';
import { createInvoiceService } from '../src/invoices.js';
import { refreshTestInvoices } from '../src/refresh-test-invoices.js';

/**
 * Erstellt eine isolierte Testrechnung mit ursprünglichen PDF-Bytes und echten Finanzreferenzen.
 * @returns Temporärverzeichnis, Datenbankpfad und geöffnete Testdatenbank; Aufräumen erfolgt im Test.
 */
async function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'svog-pdf-refresh-'));
  const directory = join(root, 'svog-gastro-test');
  mkdirSync(directory);
  const database = join(directory, 'test.db');
  const db = openDatabase(database);
  db.prepare("INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES('p','Test','Person','member','1234',NULL)").run();
  db.prepare("INSERT INTO articles VALUES('a','Wasser','','Getränke',100,1,'')").run();
  db.prepare("INSERT INTO bookings(id,person_id,date,status,note) VALUES('b','p','2026-10-10T12:00:00Z','posted','')").run();
  db.prepare("INSERT INTO booking_lines VALUES('b',0,'a','Wasser','','Getränke',100,2)").run();
  const service = createInvoiceService(db, {
    issuer: { name: 'Testverein', street: 'Testweg 1', postalCode: '00000', city: 'Testort', iban: 'TEST' },
    testEnvironment: true,
    /** Liefert ein festes Ausstellungsdatum für das synthetische Szenario. @returns Ausstellungszeitpunkt in UTC. */
    now: () => new Date('2026-12-19T12:00:00Z'),
    /** Archiviert erkennbare Originalbytes für den Sicherungsnachweis. @returns Ursprüngliches synthetisches PDF. */
    renderPdf: async () => Buffer.from('%PDF-original-test'),
  });
  service.saveBilling('p', { street: 'Test 1', postalCode: '00000', city: 'Testort' });
  await service.issue('p', '2026-10', 'synthetic-refresh-request');
  return { root, database, db };
}

test('refresh preserves invoice identity and financial references and backs up the original PDF',
  /** Prüft die Layoutkorrektur am echten SQLite-Archiv einschließlich Originalsicherung. */
  async () => {
    const f = await fixture();
    try {
      const before = f.db.prepare('SELECT * FROM invoices').get() as any;
      const claims = f.db.prepare('SELECT * FROM invoice_claims').all();
      const result = await refreshTestInvoices({ database: f.database, backupDirectory: f.root, testEnvironment: true });
      assert.equal(result.count, 1);
      const after = f.db.prepare('SELECT * FROM invoices').get() as any;
      assert.equal(after.pdf.subarray(0, 5).toString(), '%PDF-');
      assert.equal(/\/ca 0\.06\b/.test(after.pdf.toString('latin1')), false);
      assert.deepEqual({ ...after, pdf: null }, { ...before, pdf: null });
      assert.deepEqual(f.db.prepare('SELECT * FROM invoice_claims').all(), claims);
      assert.equal((f.db.prepare("SELECT count(*) n FROM audit WHERE action='invoice.test_pdf_refreshed'").get() as any).n, 1);
      const original = new SQLite(join(result.backup, 'original.sqlite'), { readonly: true });
      try {
        assert.deepEqual((original.prepare('SELECT pdf FROM invoices').get() as any).pdf, before.pdf);
      } finally {
        original.close();
      }
    } finally {
      f.db.close();
      rmSync(f.root, { recursive: true, force: true });
    }
  });

test('refresh rejects missing test authorization, production paths and production snapshots',
  /** Verhindert Änderungen an Produktionsrechnungen selbst bei einem versehentlichen Aufruf gegen fremde Daten. */
  async () => {
    const f = await fixture();
    try {
      await assert.rejects(refreshTestInvoices({ database: f.database, backupDirectory: f.root, testEnvironment: false }), /Explicit/);
      const production = join(f.root, 'production.db');
      await f.db.backup(production);
      await assert.rejects(refreshTestInvoices({ database: production, backupDirectory: f.root, testEnvironment: true }), /Only a database/);
      const row = f.db.prepare('SELECT snapshot,pdf FROM invoices').get() as any;
      f.db.prepare('UPDATE invoices SET snapshot=?').run(JSON.stringify({ ...JSON.parse(row.snapshot), testEnvironment: false }));
      await assert.rejects(refreshTestInvoices({ database: f.database, backupDirectory: f.root, testEnvironment: true }), /Non-test invoice/);
      assert.deepEqual((f.db.prepare('SELECT pdf FROM invoices').get() as any).pdf, row.pdf);
      assert.equal((f.db.prepare("SELECT count(*) n FROM audit WHERE action='invoice.test_pdf_refreshed'").get() as any).n, 0);
    } finally {
      f.db.close();
      rmSync(f.root, { recursive: true, force: true });
    }
  });
