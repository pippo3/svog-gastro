import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  cpSync,
  readdirSync,
  renameSync,
  statSync,
  rmSync,
  lstatSync,
} from 'node:fs';
import { resolve, dirname, join, relative, isAbsolute } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import SQLite from 'better-sqlite3';
import { openDatabase, repository } from './db/database.js';
import { createAdmin } from './app.js';
import { importInitialData } from './initial-data.js';
import {
  parseReportSnapshot,
  createReportSnapshot,
  SnapshotStore,
} from '@svog/sync';
const args = process.argv.slice(2),
  command = args.shift();
const option =
  /**
   * Liest den Wert einer ausdrücklich übergebenen Wartungsoption.
   * @param name - Name der Option oder des zu prüfenden Verzeichniseintrags.
   * @returns Optionswert oder undefined bei fehlender Option.
   */
  (name: string) => {
    const index = args.indexOf('--' + name);
    return index >= 0 ? args[index + 1] : undefined;
  };
const filename = resolve(process.env.SVOG_DATABASE ?? './data/svog.db');
const idempotencyKeyFile = resolve(
  process.env.SVOG_IDEMPOTENCY_KEY_FILE ?? '/etc/svog-gastro/idempotency.key',
);
const uploads = resolve(
  process.env.SVOG_UPLOADS_DIR ?? join(dirname(filename), '../uploads'),
);
const reports = resolve(
  process.env.SVOG_SYNC_DIRECTORY ?? '/var/lib/svog-gastro/exports/reports',
);
const config = resolve(
  process.env.SVOG_CONFIG_FILE ?? '/etc/svog-gastro/svog.env',
);
const hash =
  /**
   * Berechnet den SHA256-Prüfwert einer Sicherungsdatei.
   * @param file - Absoluter oder relativ zum Testbestand aufgelöster Dateipfad.
   * @returns Hexadezimaler SHA256-Prüfwert.
   * @throws Error Bei ungültigen Eingaben, unsicheren Sicherungen oder fehlgeschlagenen Datei- und Datenbankzugriffen.
   */
  (file: string) =>
    createHash('sha256').update(readFileSync(file)).digest('hex');
/**
 * Sammelt Sicherungsdateien rekursiv und weist symbolische Links zurück.
 * @param folder - Wurzelverzeichnis der zu prüfenden Dateien.
 * @returns Liste regulärer Dateipfade.
 * @throws Error Bei ungültigen Eingaben, unsicheren Sicherungen oder fehlgeschlagenen Datei- und Datenbankzugriffen.
 */
function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(
    /**
     * Erweitert einen Verzeichniseintrag rekursiv um reguläre Sicherungsdateien.
     * @param entry - Zu prüfender Verzeichniseintrag.
     * @returns Dateipfade des Eintrags; Symlinks werden zurückgewiesen.
     * @throws Error Bei ungültigen Eingaben, unsicheren Sicherungen oder fehlgeschlagenen Datei- und Datenbankzugriffen.
     */
    (entry) => {
      if (entry.isSymbolicLink())
        throw Error('Symbolische Links sind nicht erlaubt.');
      const path = join(folder, entry.name);
      return entry.isDirectory() ? files(path) : [path];
    },
  );
}
/**
 * Prüft Integrität, Fremdschlüssel und Release-Schema einer Sicherungsdatenbank.
 * @param path - Pfad zur zu prüfenden Sicherungsdatenbank.
 * @throws Error Bei ungültigen Eingaben, unsicheren Sicherungen oder fehlgeschlagenen Datei- und Datenbankzugriffen.
 */
function verifyDatabase(path: string) {
  const db = new SQLite(path, { readonly: true, fileMustExist: true });
  try {
    if (
      db.pragma('integrity_check', { simple: true }) !== 'ok' ||
      (db.pragma('foreign_key_check') as unknown[]).length
    )
      throw Error('Datenbankpruefung fehlgeschlagen.');
    const versions = db
      .prepare('SELECT version FROM migrations ORDER BY version')
      .all() as {
      version: string;
    }[];
    if (
      versions.length !== 4 ||
      versions[0].version !== '0001_initial.sql' ||
      versions[1].version !== '0002_signed_corrections.sql' ||
      versions[2].version !== '0003_member_invoices.sql' ||
      versions[3].version !== '0004_person_soft_delete.sql'
    )
      throw Error('Schema passt nicht zum Release.');
  } finally {
    db.close();
  }
}
/**
 * Führt den ausgewählten lokalen Wartungsbefehl mit seinen Schutzprüfungen aus.
 * @returns Erfülltes Promise nach Abschluss der Wartung.
 * @throws Error Bei ungültigen Eingaben, unsicheren Sicherungen oder fehlgeschlagenen Datei- und Datenbankzugriffen.
 */
async function main() {
  if (command === 'import-initial') {
    if (
      process.env.SVOG_SERVICE_STOPPED !== '1' ||
      process.env.SVOG_MODE !== 'local'
    )
      throw Error('Gestoppener lokaler Dienst erforderlich.');
    const input = option('input');
    if (!input || statSync(input).size > 4 * 1024 * 1024)
      throw Error('Minimierte Importdatei bis 4 MiB erforderlich.');
    const db = openDatabase(filename);
    try {
      console.info(
        JSON.stringify(
          importInitialData(db, JSON.parse(readFileSync(input, 'utf8'))),
        ),
      );
    } finally {
      db.close();
    }
    return;
  }
  if (command === 'resync') {
    if (
      process.env.SVOG_SERVICE_STOPPED !== '1' ||
      !args.includes('--receiver-stopped') ||
      !args.includes('--confirm-authoritative-state')
    )
      throw Error(
        'Beide Dienste muessen gestoppt und der lokale Datenbestand bestaetigt sein.',
      );
    if ((process.env.SVOG_MODE ?? 'local') !== 'local')
      throw Error('Wiederabgleich nur auf dem fuehrenden lokalen System.');
    const receiverFile = option('receiver-snapshot'),
      sourceId = process.env.SVOG_SYNC_SOURCE_ID,
      secret = process.env.SVOG_SYNC_SECRET;
    if (
      !receiverFile ||
      !sourceId ||
      !secret ||
      secret.length < 32 ||
      statSync(receiverFile).size > 16 * 1024 * 1024
    )
      throw Error(
        'Empfaengerstand und bestehende Synchronisationskonfiguration erforderlich.',
      );
    const receiver = parseReportSnapshot(
      JSON.parse(readFileSync(receiverFile, 'utf8')),
    );
    if (receiver.sourceId !== sourceId)
      throw Error('Empfaengerstand stammt aus einer anderen Quelle.');
    const local = new SnapshotStore(join(reports, 'reports-outbox.json'), {
      sourceId,
    }).read();
    const deliveryFile = join(reports, 'reports-delivery.json');
    let acknowledged = 0;
    if (existsSync(deliveryFile)) {
      const delivery = JSON.parse(readFileSync(deliveryFile, 'utf8'));
      if (!Number.isSafeInteger(delivery.sequence) || delivery.sequence < 0)
        throw Error('Ungueltige lokale Zustellbestaetigung.');
      acknowledged = delivery.sequence;
    }
    const sequence =
      Math.max(local?.sequence ?? 0, receiver.sequence, acknowledged) + 1;
    if (!Number.isSafeInteger(sequence))
      throw Error('Sequenzbereich ausgeschoepft.');
    verifyDatabase(filename);
    const db = openDatabase(filename);
    let snapshot: ReturnType<typeof createReportSnapshot>;
    try {
      snapshot = createReportSnapshot(repository(db).state(), {
        sourceId,
        sequence,
        secret,
      });
    } finally {
      db.close();
    }
    const stamp =
      new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID();
    const staged = reports + '.resync-' + stamp,
      previous = reports + '.before-resync-' + stamp;
    mkdirSync(dirname(reports), { recursive: true });
    if (existsSync(reports))
      cpSync(reports, staged, { recursive: true, dereference: false });
    else mkdirSync(staged, { mode: 0o700 });
    files(staged); // Reject links before replacing any live synchronization state.
    new SnapshotStore(join(staged, 'reports-outbox.json'), { sourceId }).accept(
      snapshot,
    );
    writeFileSync(
      join(staged, 'reports-delivery.json'),
      JSON.stringify({ sequence: receiver.sequence, lastSuccess: null }),
      { mode: 0o600, flush: true },
    );
    writeFileSync(
      join(staged, 'reports-resync.json'),
      JSON.stringify({
        at: new Date().toISOString(),
        sourceId,
        receiverSequence: receiver.sequence,
        previousLocalSequence: local?.sequence ?? 0,
        previousAcknowledgedSequence: acknowledged,
        preparedSequence: sequence,
        authoritativeStateConfirmed: true,
        receiverStoppedConfirmed: true,
      }),
      { mode: 0o600, flush: true },
    );
    let moved = false;
    try {
      if (existsSync(reports)) {
        renameSync(reports, previous);
        moved = true;
      } else mkdirSync(previous, { mode: 0o700 });
      renameSync(staged, reports);
    } catch (error) {
      if (moved) renameSync(previous, reports);
      throw error;
    }
    console.info(
      'Wiederabgleich vorbereitet. Keine Uebertragung ausgefuehrt. Dienste bleiben gestoppt.',
    );
    return;
  }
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
      createAdmin(
        db,
        {
          username: option('username'),
          displayName: option('display-name'),
          role: option('role') ?? 'board',
          password,
        },
        true,
      );
      console.info('Verwaltungskonto angelegt.');
    } finally {
      db.close();
    }
    return;
  }
  if (command === 'backup') {
    if (process.env.SVOG_SERVICE_STOPPED !== '1')
      throw Error(
        'Gestoppener Dienst fuer zusammengehoerige Daten- und Berichtssicherung erforderlich.',
      );
    const targetArg = option('target');
    if (!targetArg) throw Error('Sicherungsziel fehlt.');
    const target = resolve(targetArg);
    if (existsSync(target) && readdirSync(target).length)
      throw Error('Sicherungsziel muss leer sein.');
    mkdirSync(join(target, 'database'), { recursive: true, mode: 0o700 });
    const db = openDatabase(filename);
    try {
      await db.backup(join(target, 'database/svog.db'));
    } finally {
      db.close();
    }
    verifyDatabase(join(target, 'database/svog.db'));
    if (existsSync(uploads))
      cpSync(uploads, join(target, 'uploads'), {
        recursive: true,
        dereference: false,
      });
    else mkdirSync(join(target, 'uploads'));
    if (existsSync(reports))
      cpSync(reports, join(target, 'reports'), {
        recursive: true,
        dereference: false,
      });
    else mkdirSync(join(target, 'reports'));
    mkdirSync(join(target, 'config'));
    if (existsSync(config)) cpSync(config, join(target, 'config/svog.env'));
    else throw Error('Konfigurationsdatei fehlt.');
    const issuerFile = process.env.SVOG_INVOICE_SETTINGS_FILE;
    if (issuerFile) {
      const info = lstatSync(issuerFile);
      if (!info.isFile() || info.isSymbolicLink()) throw Error('Regulaere Rechnungskonfiguration erforderlich.');
      cpSync(issuerFile, join(target, 'config/invoicing.json'));
    }
    if (Buffer.byteLength(readFileSync(idempotencyKeyFile, 'utf8').trim()) < 32)
      throw Error('Idempotenzschluessel fehlt oder ist zu kurz.');
    cpSync(idempotencyKeyFile, join(target, 'config/idempotency.key'));
    writeFileSync(
      join(target, 'metadata.json'),
      JSON.stringify(
        {
          format: 2,
          reportsIncluded: true,
          release: process.env.SVOG_RELEASE ?? 'development',
          schemaVersion: '0004_person_soft_delete.sql',
          createdAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    writeFileSync(
      join(target, 'SHA256SUMS'),
      files(target)
        .map(
          /**
           * Erzeugt einen Prüfsummeneintrag mit relativem Sicherungspfad.
           * @param file - Absoluter oder relativ zum Testbestand aufgelöster Dateipfad.
           * @returns SHA256 und relativer Dateipfad im Manifestformat.
           */
          (file) =>
            hash(file) + '  ' + relative(target, file).replaceAll('\\', '/'),
        )
        .join('\n') + '\n',
      { mode: 0o600 },
    );
    console.info('Sicherung geprueft und erstellt.');
    return;
  }
  if (command === 'restore') {
    if (process.env.SVOG_SERVICE_STOPPED !== '1')
      throw Error('Gestoppener Dienst erforderlich.');
    const sourceArg = option('backup');
    if (!sourceArg) throw Error('Sicherungsquelle fehlt.');
    const source = resolve(sourceArg);
    const metadata = JSON.parse(
      readFileSync(join(source, 'metadata.json'), 'utf8'),
    );
    if (
      metadata.format !== 2 ||
      metadata.reportsIncluded !== true ||
      metadata.schemaVersion !== '0004_person_soft_delete.sql' ||
      (process.env.SVOG_RELEASE &&
        metadata.release !== process.env.SVOG_RELEASE)
    )
      throw Error('Sicherung und Release passen nicht zusammen.');
    if (
      !lstatSync(join(source, 'reports')).isDirectory() ||
      lstatSync(join(source, 'reports')).isSymbolicLink()
    )
      throw Error('Der zusammengehoerige Berichtsstand fehlt.');
    const manifest = readFileSync(join(source, 'SHA256SUMS'), 'utf8')
      .trim()
      .split('\n');
    const listed = new Set<string>();
    for (const line of manifest) {
      const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
      if (!match) throw Error('Ungueltige Pruefsummenliste.');
      const path = resolve(source, match[2]);
      const local = relative(source, path);
      if (
        isAbsolute(local) ||
        local.startsWith('..') ||
        listed.has(local) ||
        !lstatSync(path).isFile()
      )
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
    for (const required of [
      'metadata.json',
      'database/svog.db',
      'config/svog.env',
      'config/idempotency.key',
    ])
      if (!listed.has(relative(source, resolve(source, required))))
        throw Error('Sicherung unvollstaendig.');
    if (
      Buffer.byteLength(
        readFileSync(join(source, 'config/idempotency.key'), 'utf8').trim(),
      ) < 32
    )
      throw Error('Ungueltiger Idempotenzschluessel.');
    verifyDatabase(join(source, 'database/svog.db'));
    for (const suffix of ['-wal', '-shm'])
      if (existsSync(filename + suffix))
        throw Error('Aktive SQLite-Nebendateien gefunden.');
    const stamp = '.restore-' + randomUUID(),
      stagedDb = filename + stamp,
      stagedUploads = uploads + stamp,
      stagedReports = reports + stamp,
      oldDb = filename + '.before' + stamp,
      oldUploads = uploads + '.before' + stamp,
      oldReports = reports + '.before' + stamp;
    mkdirSync(dirname(filename), { recursive: true });
    mkdirSync(dirname(uploads), { recursive: true });
    mkdirSync(dirname(reports), { recursive: true });
    cpSync(join(source, 'database/svog.db'), stagedDb);
    verifyDatabase(stagedDb);
    cpSync(join(source, 'uploads'), stagedUploads, { recursive: true });
    cpSync(join(source, 'reports'), stagedReports, { recursive: true });
    let movedDb = false,
      movedUploads = false,
      movedReports = false,
      newDb = false,
      newUploads = false,
      newReports = false;
    try {
      if (existsSync(filename)) {
        renameSync(filename, oldDb);
        movedDb = true;
      }
      if (existsSync(uploads)) {
        renameSync(uploads, oldUploads);
        movedUploads = true;
      }
      if (existsSync(reports)) {
        renameSync(reports, oldReports);
        movedReports = true;
      }
      renameSync(stagedDb, filename);
      newDb = true;
      renameSync(stagedUploads, uploads);
      newUploads = true;
      renameSync(stagedReports, reports);
      newReports = true;
    } catch (error) {
      if (newDb) rmSync(filename);
      if (newUploads) rmSync(uploads, { recursive: true });
      if (newReports) rmSync(reports, { recursive: true });
      if (movedDb) renameSync(oldDb, filename);
      if (movedUploads) renameSync(oldUploads, uploads);
      if (movedReports) renameSync(oldReports, reports);
      throw error;
    }
    console.info(
      'Daten wiederhergestellt. Konfiguration durch Betriebswerkzeug wiederherstellen.',
    );
    return;
  }
  throw Error(
    'Befehl: migrate | create-admin | import-initial | backup | restore | resync',
  );
}
main().catch(
  /**
   * Meldet einen fehlgeschlagenen Wartungsvorgang ohne sensible Eingaben.
   */
  () => {
    console.error(
      'Betriebsaktion fehlgeschlagen. Eingaben, Dateirechte und Sicherung pruefen.',
    );
    process.exitCode = 1;
  },
);
