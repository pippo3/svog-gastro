import SQLite from 'better-sqlite3';
import { mkdtempSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { renderInvoicePdf, type PdfInvoiceSnapshot } from './invoice-pdf.js';

/** Gespeicherte Testrechnung einschließlich des unveränderten ursprünglichen PDFs. */
interface StoredInvoice {
  id: string;
  snapshot: string;
  pdf: Buffer;
}

/**
 * Ersetzt ausschließlich PDFs einer ausdrücklich freigegebenen Testdatenbank aus deren Snapshots.
 * @param options - Bestehende Testdatenbank, unabhängiges Backupverzeichnis und ausdrückliche Testfreigabe.
 * @returns Anzahl erneuerter PDFs und Verzeichnis der konsistenten Originalsicherung.
 * @throws Error Bei fehlender Testfreigabe, Produktionspfaden, fremden Snapshots oder zwischenzeitlichen Änderungen.
 * @remarks Beide Dienste müssen durch das Deployment gestoppt sein. Nummern, Snapshots und Finanzdaten bleiben erhalten.
 */
export async function refreshTestInvoices(options: {
  database: string;
  backupDirectory: string;
  testEnvironment: boolean;
}) {
  if (options.testEnvironment !== true) throw Error('Explicit --test authorization required.');
  const database = realpathSync(options.database);
  if (!database.split(sep).includes('svog-gastro-test')) {
    throw Error('Only a database inside svog-gastro-test may be changed.');
  }
  const backupDirectory = realpathSync(options.backupDirectory);
  const db = new SQLite(database, { fileMustExist: true });
  try {
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    db.pragma('synchronous = FULL');
    const rows = db.prepare('SELECT id,snapshot,pdf FROM invoices ORDER BY id').all() as StoredInvoice[];
    const replacements: { row: StoredInvoice; pdf: Buffer }[] = [];
    for (const row of rows) {
      const snapshot = JSON.parse(row.snapshot) as PdfInvoiceSnapshot;
      if (snapshot.testEnvironment !== true) throw Error('Non-test invoice found; no PDFs changed.');
      replacements.push({ row, pdf: await renderInvoicePdf(snapshot) });
    }
    const backup = mkdtempSync(join(backupDirectory, 'test-invoice-pdfs-'));
    await db.backup(join(backup, 'original.sqlite'));
    const saved = new SQLite(join(backup, 'original.sqlite'), { readonly: true });
    try {
      if (saved.pragma('integrity_check', { simple: true }) !== 'ok' || (saved.pragma('foreign_key_check') as unknown[]).length) {
        throw Error('Original backup failed integrity verification; no PDFs changed.');
      }
    } finally {
      saved.close();
    }
    db.transaction(
      /** Ersetzt alle Test-PDFs gemeinsam und protokolliert die ausdrücklich gewünschte Layoutkorrektur. */
      () => {
        const update = db.prepare('UPDATE invoices SET pdf=? WHERE id=? AND snapshot=? AND pdf=?');
        const audit = db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)');
        for (const { row, pdf } of replacements) {
          if (update.run(pdf, row.id, row.snapshot, row.pdf).changes !== 1) {
            throw Error('Invoice changed while preparing PDFs; no PDFs changed.');
          }
          audit.run(randomUUID(), new Date().toISOString(), 'deployment', 'invoice.test_pdf_refreshed', row.id,
            'TEST-Wasserzeichen auf ausdrücklichen Betreiberwunsch entfernt; Original gesichert.');
        }
      },
    ).immediate();
    return { count: replacements.length, backup };
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length !== 5 || args[0] !== '--test' || args[1] !== '--database' || args[3] !== '--backup-directory') {
    throw Error('Usage: refresh-test-invoices --test --database TEST_DB --backup-directory EXISTING_DIRECTORY');
  }
  const result = await refreshTestInvoices({ database: args[2], backupDirectory: args[4], testEnvironment: true });
  console.log(JSON.stringify(result));
}
