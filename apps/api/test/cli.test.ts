import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApplication, createAdmin } from '../src/app.js';
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
/**
 * Erstellt einen isolierten synthetischen Datenbestand für Sicherungs- und Restoretests.
 * @param withArchive - Fügt ein synthetisches Rechnungsarchiv zum Sicherungstest hinzu.
 * @param withReports - Legt fest, ob synthetische Berichtszähler angelegt werden.
 * @returns Testpfade sowie Aufruf- und Bereinigungsfunktionen.
 */
function fixture(withReports = true, withArchive = false) {
  const folder = mkdtempSync(join(tmpdir(), 'svog-gastro-backup-')),
    db = join(folder, 'live/db.sqlite'),
    uploads = join(folder, 'uploads'),
    reports = join(folder, 'configured-reports'),
    config = join(folder, 'svog.env'),
    backup = join(folder, 'backup');
  mkdirSync(uploads);
  writeFileSync(join(uploads, 'image.txt'), 'original');
  writeFileSync(config, 'SVOG_MODE=local\n');
  if (withReports) {
    mkdirSync(reports);
    writeFileSync(
      join(reports, 'reports-outbox.json'),
      JSON.stringify({ sequence: 7, id: 'pending-snapshot' }),
    );
    writeFileSync(
      join(reports, 'reports-delivery.json'),
      JSON.stringify({ sequence: 6, lastSuccess: '2026-01-01T12:00:00Z' }),
    );
    writeFileSync(
      join(reports, 'reports-current.json'),
      JSON.stringify({ sequence: 11, id: 'receiver-snapshot' }),
    );
  }
  const instance = createApplication({ database: db });
  createAdmin(instance.database, {
    username: 'board',
    displayName: 'Vorstand',
    role: 'board',
    password: 'long-test-password',
  });
  if (withArchive) {
    instance.database.prepare("INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES('invoice-person','Test','Person','member','TEST-1',NULL)").run();
    instance.database.prepare("UPDATE people SET deleted=1 WHERE id='invoice-person'").run();
  instance.database.prepare('INSERT INTO invoices(id,number,person_id,month,issued_at,due_on,total,snapshot,pdf,create_key,request) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('archive-invoice','G2026120001','invoice-person','2026-11','2026-12-19T12:00:00Z','2027-01-02',100,'{"immutable":"synthetic snapshot"}',Buffer.from([37,80,68,70,0,255,10]),'synthetic-backup-invoice-key','{}');
  }
  instance.close();
  const issuerFile = join(folder, 'invoicing.json');
  if (withArchive) writeFileSync(issuerFile, '{"name":"Synthetic issuer"}');
  const env = {
    SVOG_INVOICE_SETTINGS_FILE: withArchive ? issuerFile : '',
    ...process.env,
    SVOG_SERVICE_STOPPED: '0',
    SVOG_SYNC_DIRECTORY: reports,
    SVOG_IDEMPOTENCY_KEY_FILE: db + '.idempotency.key',
    SVOG_DATABASE: db,
    SVOG_UPLOADS_DIR: uploads,
    SVOG_CONFIG_FILE: config,
    SVOG_RELEASE: 'a'.repeat(40),
  };
  return {
    folder,
    db,
    uploads,
    reports,
    config,
    backup,
    /**
     * Führt die Wartungs-CLI mit isolierten Testpfaden aus.
     * @param args - Ausdrückliche Argumente der isolierten Wartungs-CLI.
     * @param extra - Zusätzliche Umgebungsvariablen für den jeweiligen Testfall.
     * @returns Prozessergebnis einschließlich Exitstatus und Ausgaben.
     */
    run: (args: string[], extra = {}) =>
      spawnSync(process.execPath, ['--import', 'tsx', cli, ...args], {
        env: { ...env, ...extra },
        encoding: 'utf8',
      }),
    /**
     * Entfernt ausschließlich das temporäre synthetische Testverzeichnis.
     */
    close: () => rmSync(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }),
  };
}
const stopped = { SVOG_SERVICE_STOPPED: '1' };

test(
  'CLI backup/restore preserves matching database, uploads and report sequences without changing root-owned configuration' ,

/**
   * Prüft konsistente Wiederherstellung von Datenbank, Bildern und Berichtszählern.
   */
() => {
    const f = fixture(true, true);
    try {
      assert.notEqual(f.run(['backup', '--target', f.backup]).status, 0);
      const backed = f.run(['backup', '--target', f.backup], stopped);
      assert.equal(backed.status, 0, backed.stderr);
      const manifest = readFileSync(join(f.backup, 'SHA256SUMS'), 'utf8');
      for (const path of [
        'database/svog.db',
        'config/svog.env',
        'config/idempotency.key',
        'config/invoicing.json',
        'reports/reports-outbox.json',
        'reports/reports-delivery.json',
        'reports/reports-current.json',
      ])
        assert.ok(manifest.includes('  ' + path));
      const metadata = JSON.parse(
        readFileSync(join(f.backup, 'metadata.json'), 'utf8'),
      );
      assert.equal(metadata.release, 'a'.repeat(40));
      assert.equal(metadata.format, 2);
      assert.equal(metadata.schemaVersion, '0004_person_soft_delete.sql');
      assert.equal(metadata.reportsIncluded, true);
      assert.notEqual(f.run(['restore', '--backup', f.backup]).status, 0);
      writeFileSync(join(f.uploads, 'image.txt'), 'changed');
      writeFileSync(f.config, 'new configuration');
      writeFileSync(
        join(f.reports, 'reports-outbox.json'),
        JSON.stringify({ sequence: 99 }),
      );
      writeFileSync(
        join(f.reports, 'reports-delivery.json'),
        JSON.stringify({ sequence: 99 }),
      );
      writeFileSync(join(f.reports, 'stale-extra.json'), 'stale');
      const changed = createApplication({ database: f.db });
      createAdmin(changed.database, {
        username: 'second',
        displayName: 'Second',
        role: 'cashier',
        password: 'long-test-password',
      });
      changed.database.prepare('DELETE FROM invoices WHERE id=?').run('archive-invoice');
      changed.close();
      const restored = f.run(['restore', '--backup', f.backup], stopped);
      assert.equal(restored.status, 0, restored.stderr);
      assert.equal(
        readFileSync(join(f.uploads, 'image.txt'), 'utf8'),
        'original',
      );
      assert.equal(readFileSync(f.config, 'utf8'), 'new configuration');
      assert.equal(
        JSON.parse(readFileSync(join(f.reports, 'reports-outbox.json'), 'utf8'))
          .sequence,
        7,
      );
      assert.equal(
        JSON.parse(
          readFileSync(join(f.reports, 'reports-delivery.json'), 'utf8'),
        ).sequence,
        6,
      );
      assert.equal(
        JSON.parse(
          readFileSync(join(f.reports, 'reports-current.json'), 'utf8'),
        ).sequence,
        11,
      );
      assert.equal(existsSync(join(f.reports, 'stale-extra.json')), false);
      const checked = createApplication({ database: f.db });
      assert.equal((checked.database.prepare("SELECT deleted FROM people WHERE id='invoice-person'").get() as any).deleted, 1);
      assert.equal(
        (checked.database.prepare('SELECT count(*) n FROM users').get() as any)
          .n,
        1,
      );
      const archive = checked.database.prepare('SELECT snapshot,pdf FROM invoices WHERE id=?').get('archive-invoice') as {snapshot:string;pdf:Buffer};
      assert.equal(archive.snapshot,'{"immutable":"synthetic snapshot"}');
      assert.deepEqual(archive.pdf,Buffer.from([37,80,68,70,0,255,10]));
      checked.close();
    } finally {
      f.close();
    }
  },
);

test(
  'tampered or missing report state is rejected before changing any live data' ,

/**
   * Prüft die Ablehnung manipulierter oder fehlender Berichtssicherungen.
   */
() => {
    const f = fixture();
    try {
      assert.equal(f.run(['backup', '--target', f.backup], stopped).status, 0);
      writeFileSync(join(f.uploads, 'image.txt'), 'must remain');
      const liveReport = readFileSync(
        join(f.reports, 'reports-outbox.json'),
        'utf8',
      );
      writeFileSync(
        join(f.backup, 'reports/reports-outbox.json'),
        JSON.stringify({ sequence: 999 }),
      );
      assert.notEqual(
        f.run(['restore', '--backup', f.backup], stopped).status,
        0,
      );
      assert.equal(
        readFileSync(join(f.uploads, 'image.txt'), 'utf8'),
        'must remain',
      );
      assert.equal(
        readFileSync(join(f.reports, 'reports-outbox.json'), 'utf8'),
        liveReport,
      );
      rmSync(join(f.backup, 'reports'), { recursive: true });
      assert.notEqual(
        f.run(['restore', '--backup', f.backup], stopped).status,
        0,
      );
      assert.equal(
        readFileSync(join(f.uploads, 'image.txt'), 'utf8'),
        'must remain',
      );
    } finally {
      f.close();
    }
  },
);

test(
  'empty report state is explicit and removes stale files on restore; legacy bundles fail closed' ,

/**
   * Prüft explizit leere Berichtssicherungen und die Sperre alter unvollständiger Bündel.
   */
() => {
    const f = fixture(false);
    try {
      assert.equal(f.run(['backup', '--target', f.backup], stopped).status, 0);
      assert.deepEqual(readdirSync(join(f.backup, 'reports')), []);
      mkdirSync(f.reports);
      writeFileSync(join(f.reports, 'reports-outbox.json'), 'stale');
      assert.equal(f.run(['restore', '--backup', f.backup], stopped).status, 0);
      assert.deepEqual(readdirSync(f.reports), []);
      const metadata = JSON.parse(
        readFileSync(join(f.backup, 'metadata.json'), 'utf8'),
      );
      metadata.format = 1;
      delete metadata.reportsIncluded;
      writeFileSync(join(f.backup, 'metadata.json'), JSON.stringify(metadata));
      writeFileSync(join(f.uploads, 'image.txt'), 'keep');
      assert.notEqual(
        f.run(['restore', '--backup', f.backup], stopped).status,
        0,
      );
      assert.equal(readFileSync(join(f.uploads, 'image.txt'), 'utf8'), 'keep');
    } finally {
      f.close();
    }
  },
);

test(
  'explicit resync prepares sequence12 from restored7 and validated receiver11 using authoritative local data' ,

/**
   * Prüft den Wiederabgleich nach Restore mit bestätigtem Empfängerstand.
   * @returns Erfülltes Promise nach dem Wiederabgleichtest.
   */
async () => {
    const { createReportSnapshot, parseReportSnapshot } =
      await import('@svog/sync');
    const f = fixture(),
      secret = 'existing-sync-secret-unchanged-123456',
      sourceId = 'club-main',
      empty = { people: [], articles: [], bookings: [], payments: [] };
    const syncEnv = {
      ...stopped,
      SVOG_SYNC_SOURCE_ID: sourceId,
      SVOG_SYNC_SECRET: secret,
      SVOG_MODE: 'local',
    };
    try {
      const outbox = join(f.reports, 'reports-outbox.json'),
        delivery = join(f.reports, 'reports-delivery.json'),
        receiverFile = join(f.folder, 'receiver.json');
      writeFileSync(
        outbox,
        JSON.stringify(
          createReportSnapshot(empty, { sourceId, secret, sequence: 7 }),
        ),
      );
      writeFileSync(
        delivery,
        JSON.stringify({ sequence: 6, lastSuccess: null }),
      );
      assert.equal(f.run(['backup', '--target', f.backup], stopped).status, 0);
      writeFileSync(
        outbox,
        JSON.stringify(
          createReportSnapshot(empty, { sourceId, secret, sequence: 15 }),
        ),
      );
      assert.equal(f.run(['restore', '--backup', f.backup], stopped).status, 0);
      const instance = createApplication({ database: f.db });
      instance.database
        .prepare('INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES(?,?,?,?,?,?)')
        .run('local-person', 'Actual', 'Member', 'member', '12345678', null);
      instance.close();
      const receiver = createReportSnapshot(empty, {
        sourceId,
        secret,
        sequence: 11,
      });
      writeFileSync(receiverFile, JSON.stringify(receiver));
      const args = [
        'resync',
        '--receiver-snapshot',
        receiverFile,
        '--receiver-stopped',
        '--confirm-authoritative-state',
      ];
      assert.notEqual(f.run(args).status, 0);
      assert.notEqual(f.run(args.slice(0, -1), syncEnv).status, 0);
      const wrong = createReportSnapshot(empty, {
        sourceId: 'other-source',
        secret,
        sequence: 11,
      });
      writeFileSync(receiverFile, JSON.stringify(wrong));
      assert.notEqual(f.run(args, syncEnv).status, 0);
      assert.equal(JSON.parse(readFileSync(outbox, 'utf8')).sequence, 7);
      writeFileSync(receiverFile, '{}');
      assert.notEqual(f.run(args, syncEnv).status, 0);
      assert.equal(JSON.parse(readFileSync(outbox, 'utf8')).sequence, 7);
      writeFileSync(receiverFile, JSON.stringify(receiver));
      const result = f.run(args, syncEnv);
      assert.equal(result.status, 0, result.stderr);
      assert.ok(!result.stdout.includes(secret));
      const prepared = parseReportSnapshot(
        JSON.parse(readFileSync(outbox, 'utf8')),
      );
      assert.equal(prepared.sequence, 12);
      assert.equal(prepared.sourceId, sourceId);
      assert.equal(prepared.state.people.length, 1);
      assert.equal(prepared.state.people[0].first, 'Person 001');
      assert.ok(!JSON.stringify(prepared).includes('12345678'));
      assert.deepEqual(JSON.parse(readFileSync(delivery, 'utf8')), {
        sequence: 11,
        lastSuccess: null,
      });
      assert.ok(
        prepared.sequence > JSON.parse(readFileSync(delivery, 'utf8')).sequence,
      );
      const previous = readdirSync(f.folder).find(
        /**
         * Findet den unverändert erhaltenen Berichtestand vor Wiederabgleich.
         * @param name - Name der Option oder des zu prüfenden Verzeichniseintrags.
         * @returns Wahr für das umbenannte vorherige Berichtsverzeichnis.
         */
        (name) => name.startsWith('configured-reports.before-resync-'),
      );
      assert.ok(previous);
      assert.equal(
        JSON.parse(
          readFileSync(
            join(f.folder, previous!, 'reports-outbox.json'),
            'utf8',
          ),
        ).sequence,
        7,
      );
    } finally {
      f.close();
    }
  },
);

test(
  'resync never decreases a newer local sequence or invents receiver acknowledgement' ,

/**
   * Prüft den Erhalt neuerer Sequenzen ohne erfundene Empfängerbestätigung.
   * @returns Erfülltes Promise nach den Sequenzprüfungen.
   */
async () => {
    const { createReportSnapshot } = await import('@svog/sync');
    const f = fixture(),
      sourceId = 'club-main',
      secret = 'existing-sync-secret-unchanged-123456',
      empty = { people: [], articles: [], bookings: [], payments: [] };
    try {
      const receiverFile = join(f.folder, 'receiver.json');
      writeFileSync(
        receiverFile,
        JSON.stringify(
          createReportSnapshot(empty, { sourceId, secret, sequence: 11 }),
        ),
      );
      writeFileSync(
        join(f.reports, 'reports-outbox.json'),
        JSON.stringify(
          createReportSnapshot(empty, { sourceId, secret, sequence: 20 }),
        ),
      );
      writeFileSync(
        join(f.reports, 'reports-delivery.json'),
        JSON.stringify({ sequence: 19, lastSuccess: null }),
      );
      const result = f.run(
        [
          'resync',
          '--receiver-snapshot',
          receiverFile,
          '--receiver-stopped',
          '--confirm-authoritative-state',
        ],
        {
          ...stopped,
          SVOG_SYNC_SOURCE_ID: sourceId,
          SVOG_SYNC_SECRET: secret,
          SVOG_MODE: 'local',
        },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        JSON.parse(readFileSync(join(f.reports, 'reports-outbox.json'), 'utf8'))
          .sequence,
        21,
      );
      assert.equal(
        JSON.parse(
          readFileSync(join(f.reports, 'reports-delivery.json'), 'utf8'),
        ).sequence,
        11,
      );
    } finally {
      f.close();
    }
  },
);

test('configured missing issuer file prevents a successful backup',/** Verhindert unvollstaendige Sicherungen bei fehlender Ausstellerdatei. */ ()=>{const f=fixture();try{assert.notEqual(f.run(['backup','--target',f.backup],{...stopped,SVOG_INVOICE_SETTINGS_FILE:join(f.folder,'missing-invoicing.json')}).status,0);}finally{f.close();}});
