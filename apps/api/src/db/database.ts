import SQLite from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { State, Booking, Payment, InvoiceClaim } from '@svog/shared';
import * as schema from './schema.js';
export function openDatabase(filename: string) {
    if (filename !== ':memory:')
        mkdirSync(dirname(resolve(filename)), { recursive: true });
    const db = new SQLite(filename);
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    const mode = db.pragma('journal_mode = WAL', { simple: true });
    if (filename !== ':memory:' && mode !== 'wal')
        throw Error('WAL konnte nicht aktiviert werden.');
    db.pragma('synchronous = FULL');
    db.exec('CREATE TABLE IF NOT EXISTS migrations(version TEXT PRIMARY KEY,applied_at TEXT NOT NULL)');
    const folder = fileURLToPath(new URL('../../migrations/', import.meta.url));
    const versions = readdirSync(folder).filter(n => /^\d+.*\.sql$/.test(n)).sort();
    const applied = db.prepare('SELECT version FROM migrations').all() as {
        version: string;
    }[];
    if (applied.some(row => !versions.includes(row.version))) {
        db.close();
        throw Error('Datenbankschema passt nicht zu diesem Release.');
    }
    for (const name of versions)
        if (!db.prepare('SELECT 1 FROM migrations WHERE version=?').get(name))
            db.transaction(() => { db.exec(readFileSync(resolve(folder, name), 'utf8')); db.prepare('INSERT INTO migrations VALUES(?,?)').run(name, new Date().toISOString()); }).immediate();
    return db;
}
export function repository(db: SQLite.Database) {
    const orm = drizzle(db, { schema });
    return {
        state(): State { const claims = db.prepare("SELECT id,person_id personId,cancelled_at FROM invoices").all() as {id:string;personId:string;cancelled_at:string|null}[]; return {invoiceClaims:claims.map(c=>({id:c.id,personId:c.personId,cancelled:!!c.cancelled_at,lines:db.prepare("SELECT booking_id bookingId,position,amount FROM invoice_claims WHERE invoice_id=?").all(c.id) as InvoiceClaim["lines"]})), people: orm.select().from(schema.people).all().map(({ pinHash, ...p }) => ({ ...p, kind: p.kind as 'member' | 'guest', memberNumber: p.memberNumber ?? undefined, hasPin: !!pinHash })), articles: orm.select().from(schema.articles).all(), bookings: (db.prepare('SELECT id,person_id personId,date,status,note,replaces,cancelled_at cancelledAt,reversal_of reversalOf FROM bookings ORDER BY date,id').all() as Omit<Booking, 'lines'>[]).map(b => ({ ...b, lines: db.prepare('SELECT article_id articleId,name,size,price,quantity,category FROM booking_lines WHERE booking_id=? ORDER BY position').all(b.id) as Booking['lines'] })), payments: db.prepare('SELECT p.id,p.person_id personId,p.date,p.amount,p.actor,p.method,l.invoice_id invoiceId FROM payments p LEFT JOIN payment_invoice_links l ON l.payment_id=p.id WHERE p.id NOT IN(SELECT payment_id FROM reversals) ORDER BY p.date,p.id').all() as Payment[] }; },
        booking(b: Booking) { db.prepare('INSERT INTO bookings(id,person_id,date,status,note,replaces,cancelled_at,reversal_of) VALUES(?,?,?,?,?,?,?,?)').run(b.id, b.personId, b.date, b.status, b.note, b.replaces ?? null, b.cancelledAt ?? null,b.reversalOf??null); const stmt = db.prepare('INSERT INTO booking_lines VALUES(?,?,?,?,?,?,?,?)'); b.lines.forEach((l, i) => stmt.run(b.id, i, l.articleId, l.name, l.size, l.category, l.price, l.quantity)); }
    };
}
