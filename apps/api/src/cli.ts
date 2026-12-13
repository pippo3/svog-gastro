import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, readdirSync, renameSync, statSync, rmSync, lstatSync } from 'node:fs';
import { resolve, dirname, join, relative, isAbsolute } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import SQLite from 'better-sqlite3';
import { openDatabase } from './db/database.js';
import { createAdmin } from './app.js';
const args = process.argv.slice(2), command = args.shift();
const option = (name: string) => { const index = args.indexOf('--' + name); return index >= 0 ? args[index + 1] : undefined; };
const filename = resolve(process.env.SVOG_DATABASE ?? './data/svog.db');
const idempotencyKeyFile=resolve(process.env.SVOG_IDEMPOTENCY_KEY_FILE??'/etc/svog/idempotency.key');
const uploads = resolve(process.env.SVOG_UPLOADS_DIR ?? join(dirname(filename), '../uploads'));
const config = resolve(process.env.SVOG_CONFIG_FILE ?? '/etc/svog/svog.env');
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
function files(folder: string): string[] { return readdirSync(folder, { withFileTypes: true }).flatMap(entry => { if (entry.isSymbolicLink())
    throw Error('Symbolische Links sind nicht erlaubt.'); const path = join(folder, entry.name); return entry.isDirectory() ? files(path) : [path]; }); }
function verifyDatabase(path: string) { const db = new SQLite(path, { readonly: true, fileMustExist: true }); try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || (db.pragma('foreign_key_check') as unknown[]).length)
        throw Error('Datenbankpruefung fehlgeschlagen.');
    const versions = db.prepare('SELECT version FROM migrations ORDER BY version').all() as {
        version: string;
    }[];
    if (versions.length !== 2 || versions[0].version !== '0001_initial.sql' || versions[1].version !== '0002_signed_corrections.sql')
        throw Error('Schema passt nicht zum Release.');
}
finally {
    db.close();
} }
async function main() {
    if (command === 'migrate') {
        const db = openDatabase(filename);
        db.close();
        console.info('Migrationen abgeschlossen.');
        return;
    }
    if (command === 'create-admin') {
        if (!args.includes('--password-stdin'))
            throw Error('Standardeingabe erforderlich.');
        const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
        const db = openDatabase(filename);
        try {
            createAdmin(db, { username: option('username'), displayName: option('display-name'), role: option('role') ?? 'board', password }, true);
            console.info('Verwaltungskonto angelegt.');
        }
        finally {
            db.close();
        }
        return;
    }
    if (command === 'backup') {
        const targetArg = option('target');
        if (!targetArg)
            throw Error('Sicherungsziel fehlt.');
        const target = resolve(targetArg);
        if (existsSync(target) && readdirSync(target).length)
            throw Error('Sicherungsziel muss leer sein.');
        mkdirSync(join(target, 'database'), { recursive: true, mode: 0o700 });
        const db = openDatabase(filename);
        try {
            await db.backup(join(target, 'database/svog.db'));
        }
        finally {
            db.close();
        }
        verifyDatabase(join(target, 'database/svog.db'));
        if (existsSync(uploads))
            cpSync(uploads, join(target, 'uploads'), { recursive: true, dereference: false });
        else
            mkdirSync(join(target, 'uploads'));
        mkdirSync(join(target, 'config'));
        if (existsSync(config))
            cpSync(config, join(target, 'config/svog.env'));
        else
            throw Error('Konfigurationsdatei fehlt.');
        if(Buffer.byteLength(readFileSync(idempotencyKeyFile,'utf8').trim())<32)throw Error('Idempotenzschluessel fehlt oder ist zu kurz.');
        cpSync(idempotencyKeyFile,join(target,'config/idempotency.key'));
        writeFileSync(join(target, 'metadata.json'), JSON.stringify({ format: 1, release: process.env.SVOG_RELEASE ?? 'development', schemaVersion: '0002_signed_corrections.sql', createdAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
        writeFileSync(join(target, 'SHA256SUMS'), files(target).map(file => hash(file) + '  ' + relative(target, file).replaceAll('\\', '/')).join('\n') + '\n', { mode: 0o600 });
        console.info('Sicherung geprueft und erstellt.');
        return;
    }
    if (command === 'restore') {
        if (process.env.SVOG_SERVICE_STOPPED !== '1')
            throw Error('Gestoppener Dienst erforderlich.');
        const sourceArg = option('backup');
        if (!sourceArg)
            throw Error('Sicherungsquelle fehlt.');
        const source = resolve(sourceArg);
        const metadata = JSON.parse(readFileSync(join(source, 'metadata.json'), 'utf8'));
        if (metadata.format !== 1 || metadata.schemaVersion !== '0002_signed_corrections.sql' || (process.env.SVOG_RELEASE && metadata.release !== process.env.SVOG_RELEASE))
            throw Error('Sicherung und Release passen nicht zusammen.');
        const manifest = readFileSync(join(source, 'SHA256SUMS'), 'utf8').trim().split('\n');
        const listed = new Set<string>();
        for (const line of manifest) {
            const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
            if (!match)
                throw Error('Ungueltige Pruefsummenliste.');
            const path = resolve(source, match[2]);
            const local = relative(source, path);
            if (isAbsolute(local) || local.startsWith('..') || listed.has(local) || !lstatSync(path).isFile())
                throw Error('Ungueltiger Sicherungspfad.');
            if (hash(path) !== match[1])
                throw Error('Sicherungspruefsumme stimmt nicht.');
            listed.add(local);
        }
        for (const file of files(source)) {
            const rel = relative(source, file);
            if (rel !== 'SHA256SUMS' && !listed.has(rel))
                throw Error('Ungepruefte Datei in Sicherung.');
        }
        for (const required of ['metadata.json', 'database/svog.db', 'config/svog.env', 'config/idempotency.key'])
            if (!listed.has(relative(source, resolve(source, required))))
                throw Error('Sicherung unvollstaendig.');
        if(Buffer.byteLength(readFileSync(join(source,'config/idempotency.key'),'utf8').trim())<32)throw Error('Ungueltiger Idempotenzschluessel.');
        verifyDatabase(join(source, 'database/svog.db'));
        for (const suffix of ['-wal', '-shm'])
            if (existsSync(filename + suffix))
                throw Error('Aktive SQLite-Nebendateien gefunden.');
        const stamp = '.restore-' + randomUUID(), stagedDb = filename + stamp, stagedUploads = uploads + stamp, oldDb = filename + '.before' + stamp, oldUploads = uploads + '.before' + stamp;
        mkdirSync(dirname(filename), { recursive: true });
        mkdirSync(dirname(uploads), { recursive: true });
        cpSync(join(source, 'database/svog.db'), stagedDb);
        verifyDatabase(stagedDb);
        cpSync(join(source, 'uploads'), stagedUploads, { recursive: true });
        let movedDb = false, movedUploads = false, newDb = false, newUploads = false;
        try {
            if (existsSync(filename)) {
                renameSync(filename, oldDb);
                movedDb = true;
            }
            if (existsSync(uploads)) {
                renameSync(uploads, oldUploads);
                movedUploads = true;
            }
            renameSync(stagedDb, filename);
            newDb = true;
            renameSync(stagedUploads, uploads);
            newUploads = true;
        }
        catch (error) {
            if (newDb)
                rmSync(filename);
            if (newUploads)
                rmSync(uploads, { recursive: true });
            if (movedDb)
                renameSync(oldDb, filename);
            if (movedUploads)
                renameSync(oldUploads, uploads);
            throw error;
        }
        console.info('Daten wiederhergestellt. Konfiguration durch Betriebswerkzeug wiederherstellen.');
        return;
    }
    throw Error('Befehl: migrate | create-admin | backup | restore');
}
main().catch(() => { console.error('Betriebsaktion fehlgeschlagen. Eingaben, Dateirechte und Sicherung pruefen.'); process.exitCode = 1; });
