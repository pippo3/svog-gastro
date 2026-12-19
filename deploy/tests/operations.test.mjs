import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../..', import.meta.url));
const bash = process.env.BASH_BINARY || 'bash';
const common = resolve(root, 'deploy/scripts/common.sh').replaceAll('\\', '/');
/**
 * Führt Betriebsfunktionen in einer isolierten Bash-Testumgebung aus.
 * @param {string} body - Ausschließlich synthetischer Bash-Testcode.
 * @returns {object} Prozessergebnis einschließlich Exitstatus und Ausgaben.
 */
function run(body) {
  return spawnSync(bash, ['-c', `source '${common}'; ${body}`], {
    encoding: 'utf8',
    env: { ...process.env, MSYS2_ARG_CONV_EXCL: '/dev/' },
  });
}
test(
  'all deployment scripts parse as Bash' ,

/**
   * Prüft die Bash-Syntax sämtlicher versionierter Betriebsskripte.
   */
() => {
    for (const name of readdirSync(join(root, 'deploy/scripts')).filter(
      /**
       * Wählt ausschließlich Shellskripte zur Syntaxprüfung aus.
       * @param {string} n - Dateiname aus dem Skriptverzeichnis.
       * @returns {boolean} Wahr bei Dateiendung .sh.
       */
      (n) => n.endsWith('.sh'),
    )) {
      const r = spawnSync(bash, ['-n', join(root, 'deploy/scripts', name)], {
        encoding: 'utf8',
      });
      assert.equal(r.status, 0, `${name}: ${r.stderr || r.error}`);
    }
  },
);
test(
  'missing mount fails closed without querying another path' ,

/**
   * Prüft die Sperre bei fehlendem Sicherungsmount ohne Ersatzpfad.
   */
() => {
    const r = run(
      'mountpoint() { return 1; }; findmnt() { echo UNSAFE >&2; return 0; }; check_sd',
    );
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /not mounted/);
    assert.doesNotMatch(r.stderr, /UNSAFE/);
  },
);
test(
  'wrong SD UUID and filesystem are rejected' ,

/**
   * Prüft die Ablehnung falscher UUIDs und Dateisysteme.
   */
() => {
    for (const fake of [
      'echo wrong-uuid',
      'if [[ $* == *UUID* ]]; then echo 8f671b75-fe88-46a8-94dc-9fe751a9ef45; else echo vfat; fi',
    ]) {
      const r = run(
        `mountpoint() { return 0; }; findmnt() { ${fake}; }; check_sd`,
      );
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /UUID\/filesystem/);
    }
  },
);
test(
  'approved mounted ext4 UUID is accepted' ,

/**
   * Prüft die Freigabe des erwarteten ext4-Sicherungsmounts.
   */
() => {
    const r = run(
      'mountpoint() { return 0; }; findmnt() { if [[ $* == *UUID* ]]; then echo 8f671b75-fe88-46a8-94dc-9fe751a9ef45; else echo ext4; fi; }; check_sd',
    );
    assert.equal(r.status, 0, r.stderr);
  },
);
test(
  'literal configuration validates paths and does not execute substitutions' ,

/**
   * Prüft wörtliche Konfiguration ohne Auswertung von Shellsubstitutionen.
   */
() => {
    const dir = mkdtempSync(join(tmpdir(), 'svog-ops-'));
    const file = join(dir, 'config.env').replaceAll('\\', '/');
    const good = readFileSync(join(root, 'deploy/config.example.env'), 'utf8');
    try {
      writeFileSync(file, good);
      assert.equal(run(`parse_config '${file}'`).status, 0);
      for (const bad of [
        good.replace('/var/lib/svog-gastro/database/svog.db', '/tmp/other.db'),
        good.replace('/etc/svog-gastro/idempotency.key', '/tmp/other.key'),
        good.replace('SVOG_PORT=8080', 'SVOG_PORT=8000'),
        good + '\nSVOG_SYNC_URL=http://example.invalid\n',
        good + '\nEVIL=$(touch /tmp/svog-never-create)\n',
        good + '\nSVOG_PORT="8080"\n',
      ]) {
        writeFileSync(file, bad);
        const r = run(`parse_config '${file}'`);
        assert.notEqual(r.status, 0, `Accepted bad config: ${bad}`);
      }
      const literalToken = '$(false)' + 'a'.repeat(32);
      writeFileSync(
        file,
        good +
          `\nSVOG_SYNC_URL=https://reports.example.org/api/v1/sync/ingest\nSVOG_SYNC_TOKEN=${literalToken}\nSVOG_SYNC_SOURCE_ID=svog-test\nSVOG_SYNC_SECRET=${'b'.repeat(64)}\n`,
      );
      assert.equal(
        run(
          `/usr/local/bin/node() { node "$@"; }; parse_config '${file}'; [[ $SVOG_SYNC_TOKEN == '${literalToken}' ]]`,
        ).status,
        0,
        'Literal value unexpectedly evaluated',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
test(
  'sync defaults off, validates complete HTTPS configuration and fixed writable snapshot directory' ,

/**
   * Prüft deaktivierte Synchronisation und vollständige sichere HTTPS-Einstellungen.
   */
() => {
    const dir = mkdtempSync(join(tmpdir(), 'svog-sync-config-'));
    const file = join(dir, 'config.env').replaceAll('\\', '/');
    const good = readFileSync(join(root, 'deploy/config.example.env'), 'utf8');
    const complete = `\nSVOG_SYNC_URL=https://reports.example.org/api/v1/sync/ingest\nSVOG_SYNC_TOKEN=${'a'.repeat(64)}\nSVOG_SYNC_SOURCE_ID=svog-kaufungen\nSVOG_SYNC_SECRET=${'b'.repeat(64)}\n`;
    const check =
      /**
       * Prüft die aktuelle temporäre Synchronisationskonfiguration.
       * @returns {object} Prozessergebnis der Konfigurationsprüfung.
       */
      () => run(`/usr/local/bin/node() { node "$@"; }; parse_config '${file}'`);
    try {
      writeFileSync(file, good);
      assert.equal(
        run(
          `SVOG_SYNC_SOURCE_ID=stale; SVOG_SYNC_SECRET=stale; parse_config '${file}'; [[ -z \${SVOG_SYNC_URL:-}\${SVOG_SYNC_TOKEN:-}\${SVOG_SYNC_SOURCE_ID:-}\${SVOG_SYNC_SECRET:-} && $SVOG_SYNC_DIRECTORY == /var/lib/svog-gastro/exports/reports ]]`,
        ).status,
        0,
      );
      writeFileSync(
        file,
        good.replace(
          'SVOG_SYNC_DIRECTORY=/var/lib/svog-gastro/exports/reports\n',
          '',
        ),
      );
      assert.equal(
        run(
          `parse_config '${file}'; [[ $SVOG_SYNC_DIRECTORY == /var/lib/svog-gastro/exports/reports ]]`,
        ).status,
        0,
      );
      writeFileSync(file, good + complete);
      assert.equal(check().status, 0);
      for (const bad of [
        good + '\nSVOG_SYNC_SOURCE_ID=partial\n',
        good + complete.replace('https://reports.', 'http://reports.'),
        good +
          complete.replace(
            'https://reports.',
            'https://user:password@reports.',
          ),
        good +
          complete.replace(
            '/api/v1/sync/ingest',
            '/api/v1/sync/ingest#fragment',
          ),
        good + complete.replace('svog-kaufungen', '../escape'),
        good + complete.replace('b'.repeat(64), 'short'),
        good + complete.replace('a'.repeat(64), 'short'),
        good.replace(
          '/var/lib/svog-gastro/exports/reports',
          '/opt/svog-gastro/app/data/reports',
        ) + complete,
      ]) {
        writeFileSync(file, bad);
        assert.notEqual(
          check().status,
          0,
          'Unsafe sync configuration was accepted',
        );
      }
      const unit = readFileSync(
        join(root, 'deploy/systemd/svog-gastro.service'),
        'utf8',
      );
      assert.match(
        unit,
        /^Environment=SVOG_SYNC_DIRECTORY=\/var\/lib\/svog-gastro\/exports\/reports$/m,
      );
      assert.match(unit, /^ReadWritePaths=.*\/var\/lib\/svog-gastro\/exports/m);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
test(
  'key provisioning generates once, protects permissions and never prints or rotates it' ,

/**
   * Prüft einmalige Schlüsselerzeugung, Rechte und geheimnisfreie Ausgaben.
   */
() => {
    const dir = mkdtempSync(join(tmpdir(), 'svog-key-'));
    const path = dir.replaceAll('\\', '/');
    const key = `${path}/idempotency.key`;
    const wrapper = `/usr/local/bin/node() { node "$@"; }; chown() { printf '%s\\n' "$*" >> '${path}/permissions'; }; chmod() { printf '%s\\n' "$*" >> '${path}/permissions'; command chmod "$@"; };`;
    try {
      const first = run(`${wrapper} ensure_idempotency_key '${key}'`);
      assert.equal(first.status, 0, first.stderr);
      const original = readFileSync(key, 'utf8');
      assert.match(original, /^[a-f0-9]{64}\n$/);
      assert.doesNotMatch(
        first.stdout + first.stderr,
        new RegExp(original.trim()),
      );
      const second = run(`${wrapper} ensure_idempotency_key '${key}'`);
      assert.equal(second.status, 0, second.stderr);
      assert.equal(readFileSync(key, 'utf8'), original);
      assert.match(
        readFileSync(join(dir, 'permissions'), 'utf8'),
        /root:svog .*idempotency\.key\n0640 .*idempotency\.key/,
      );
      if (process.platform !== 'win32')
        assert.equal(statSync(key).mode & 0o777, 0o640);
      assert.equal(second.stdout, '');
      writeFileSync(key, 'short-insecure-key');
      assert.notEqual(
        run(`${wrapper} ensure_idempotency_key '${key}'`).status,
        0,
      );
      assert.equal(
        readFileSync(key, 'utf8'),
        'short-insecure-key',
        'Invalid existing key was silently rotated',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
test(
  'backup bundle requires the key and its checksum before database validation' ,

/**
   * Prüft die Pflicht zu Schlüsseldatei und Prüfsumme im Sicherungsbündel.
   */
() => {
    const dir = mkdtempSync(join(tmpdir(), 'svog-key-backup-'));
    const path = dir.replaceAll('\\', '/');
    mkdirSync(join(dir, 'database'));
    mkdirSync(join(dir, 'config'));
    mkdirSync(join(dir, 'reports'));
    const files = [
      'database/svog.db',
      'metadata.json',
      'config/svog.env',
      'config/idempotency.key',
    ];
    try {
      writeFileSync(
        join(dir, files[0]),
        'sqlite fixture: SQL checks mocked separately',
      );
      writeFileSync(
        join(dir, files[1]),
        JSON.stringify({ release: 'a'.repeat(40), reportsIncluded: true }),
      );
      writeFileSync(
        join(dir, files[2]),
        readFileSync(join(root, 'deploy/config.example.env')),
      );
      writeFileSync(join(dir, files[3]), 'a'.repeat(64) + '\n');
      const manifest = files
        .map(
          /**
           * Bildet einen Prüfsummeneintrag für eine synthetische Sicherungsdatei.
           * @param {string} file - Absoluter oder relativ zum Testbestand aufgelöster Dateipfad.
           * @returns {string} Manifestzeile mit SHA256 und relativem Pfad.
           */
          (file) =>
            `${createHash('sha256')
              .update(readFileSync(join(dir, file)))
              .digest('hex')}  ${file}\n`,
        )
        .join('');
      writeFileSync(join(dir, 'SHA256SUMS'), manifest);
      const invocation = `/usr/local/bin/node() { node "$@"; }; sqlite3() { if [[ $* == *integrity_check* ]]; then echo ok; fi; }; verify_bundle '${path}'`;
      assert.equal(run(invocation).status, 0);
      writeFileSync(
        join(dir, 'SHA256SUMS'),
        manifest
          .split('\n')
          .filter(
            /**
             * Entfernt gezielt die Schlüsselprüfsumme für den Negativtest.
             * @param {string} line - Einzelne Zeile des synthetischen Prüfsummenmanifests.
             * @returns {boolean} Wahr für alle anderen Manifestzeilen.
             */
            (line) => !line.endsWith('config/idempotency.key'),
          )
          .join('\n'),
      );
      const missingChecksum = run(invocation);
      assert.notEqual(missingChecksum.status, 0);
      assert.match(missingChecksum.stderr, /incomplete checksum manifest/);
      writeFileSync(join(dir, 'SHA256SUMS'), manifest);
      writeFileSync(join(dir, files[3]), 'b'.repeat(64) + '\n');
      assert.notEqual(
        run(invocation).status,
        0,
        'Tampered key passed checksum validation',
      );
      rmSync(join(dir, files[3]));
      assert.match(
        run(invocation).stderr,
        /database\/config\/key\/reports required/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
test(
  'unsafe release reference fails before Git/build or data changes' ,

/**
   * Prüft die frühe Ablehnung unsicherer Releasereferenzen.
   */
() => {
    const dir = mkdtempSync(join(tmpdir(), 'svog-ref-'));
    mkdirSync(join(dir, '.git'));
    try {
      const r = run(`stage_release '${dir.replaceAll('\\', '/')}' main`);
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /full commit SHA/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
test(
  'SMART critical warning, exhausted spare and media errors block production' ,

/**
   * Prüft die Produktionssperre bei kritischen NVMe-SMART-Werten.
   */
() => {
    const good = {
      smart_status: { passed: true },
      nvme_smart_health_information_log: {
        critical_warning: 0,
        available_spare: 100,
        available_spare_threshold: 10,
        media_errors: 0,
      },
    };
    for (const [report, expected] of [
      [good, 0],
      [{ ...good, smart_status: { passed: false } }, 1],
      [
        {
          ...good,
          nvme_smart_health_information_log: {
            ...good.nvme_smart_health_information_log,
            critical_warning: 1,
          },
        },
        1,
      ],
      [
        {
          ...good,
          nvme_smart_health_information_log: {
            ...good.nvme_smart_health_information_log,
            available_spare: 5,
          },
        },
        1,
      ],
      [
        {
          ...good,
          nvme_smart_health_information_log: {
            ...good.nvme_smart_health_information_log,
            media_errors: 2,
          },
        },
        1,
      ],
    ]) {
      const r = run(
        `/usr/local/bin/node() { node "$@"; }; smartctl() { printf '%s' '${JSON.stringify(report)}'; }; check_nvme_storage`,
      );
      assert.equal(r.status, expected, r.stderr);
    }
    assert.notEqual(
      run('smartctl() { return 8; }; check_nvme_storage').status,
      0,
    );
  },
);
test(
  'failed service stop prevents proceeding with data work' ,

/**
   * Prüft den Abbruch vor Datenänderungen bei fehlgeschlagenem Dienststopp.
   */
() => {
    const r = run(
      'systemctl() { if [[ $1 == stop ]]; then return 3; else return 0; fi; }; pause_service; echo UNSAFE',
    );
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stdout, /UNSAFE/);
  },
);
test(
  'update failure restores matching old code and database before resuming LAN service' ,

/**
   * Prüft gemeinsam passenden Code- und Datenrollback vor erneuter LAN-Freigabe.
   */
() => {
    const dir = mkdtempSync(join(tmpdir(), 'svog-rollback-'));
    const path = dir.replaceAll('\\', '/');
    const old = '/opt/svog-gastro/releases/' + 'a'.repeat(40);
    const next = '/opt/svog-gastro/releases/' + 'b'.repeat(40);
    const fixture = `set -Eeuo pipefail
APP=/fake/app
LOCAL_BACKUPS='${path}'
log() { printf '%s\\n' "$*" >> '${path}/log'; }
require_root() { :; }; check_runtime() { :; }; check_storage() { :; }; load_config() { :; }; lock_operations() { :; }
die() { echo "$*" >&2; exit 1; }
readlink() { echo '${old}'; }
stage_release() { NEW_RELEASE='${next}'; log stage; }
pause_service() { log pause; }
make_backup() { log backup; [[ $SCENARIO != backup ]]; }
activate_release() { log "activate $1"; }
app_cli() { log "cli $*"; if [[ $1 == migrate && $SCENARIO == migrate ]]; then return 1; fi; }
probe_release() { log probe; [[ $SCENARIO != probe ]]; }
remove_probe() { log remove-probe; }
resume_service() { log resume; }
systemctl() { log "systemctl $*"; }
`;
    try {
      writeFileSync(join(dir, 'fixture.sh'), fixture);
      const update = readFileSync(
        join(root, 'deploy/scripts/update.sh'),
        'utf8',
      ).replace(/^source .*$/m, `source '${path}/fixture.sh'`);
      writeFileSync(join(dir, 'update.sh'), update);
      for (const scenario of ['backup', 'migrate', 'probe']) {
        writeFileSync(join(dir, 'log'), '');
        const r = spawnSync(
          bash,
          [join(dir, 'update.sh'), '/source', 'c'.repeat(40)],
          { encoding: 'utf8', env: { ...process.env, SCENARIO: scenario } },
        );
        assert.notEqual(
          r.status,
          0,
          `Unexpected successful ${scenario} fixture`,
        );
        const log = readFileSync(join(dir, 'log'), 'utf8');
        assert.match(log, /pause\nbackup\n/);
        assert.match(log, /systemctl stop svog-gastro.service/);
        if (scenario === 'backup')
          assert.doesNotMatch(log, /cli restore|cli migrate|activate/);
        else {
          assert.ok(
            log.indexOf(`activate ${old}`) <
              log.indexOf('cli restore --backup'),
          );
          assert.ok(
            log.indexOf('cli restore --backup') < log.indexOf('resume'),
          );
        }
        assert.match(log, /resume\n$/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
test(
  'systemd scheduling catches missed runs and app is unprivileged' ,

/**
   * Prüft nachholende Sicherungstimer und den unprivilegierten Anwendungsdienst.
   */
() => {
    const unit = readFileSync(
      join(root, 'deploy/systemd/svog-gastro.service'),
      'utf8',
    );
    assert.match(unit, /^User=svog$/m);
    assert.match(unit, /^EnvironmentFile=\/etc\/svog-gastro\/svog.env$/m);
    assert.match(
      unit,
      /^ExecStartPre=\+\/opt\/svog-gastro\/scripts\/check-storage.sh$/m,
    );
    for (const mode of ['local', 'sd'])
      assert.match(
        readFileSync(
          join(root, `deploy/systemd/svog-gastro-backup-${mode}.timer`),
          'utf8',
        ),
        /^Persistent=true$/m,
      );
  },
);
test(
  'report resync requires both explicit maintenance confirmations before doing work' ,

/**
   * Prüft beide ausdrücklichen Wartungsbestätigungen vor Wiederabgleich.
   */
() => {
    const script = join(root, 'deploy/scripts/resync-reports.sh');
    for (const args of [
      [],
      ['/tmp/receiver.json'],
      ['/tmp/receiver.json', '--receiver-stopped'],
      [
        '/tmp/receiver.json',
        '--confirm-authoritative-state',
        '--receiver-stopped',
      ],
    ]) {
      const r = spawnSync(bash, [script, ...args], { encoding: 'utf8' });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /Usage: resync-reports/);
    }
  },
);
test(
  'maintenance CLI inherits sync secret without placing it in process arguments' ,

/**
   * Prüft die geheime Umgebungsübergabe ohne sensible Prozessargumente.
   */
() => {
    const secret = 'fixture-secret-' + 'a'.repeat(40);
    const r = run(
      `SVOG_RELEASE=${'a'.repeat(40)}; SVOG_MODE=local; SVOG_DATABASE=/var/lib/svog-gastro/database/svog.db; SVOG_UPLOADS_DIR=/var/lib/svog-gastro/uploads; SVOG_IDEMPOTENCY_KEY_FILE=/etc/svog-gastro/idempotency.key; SVOG_SYNC_DIRECTORY=/var/lib/svog-gastro/exports/reports; SVOG_SYNC_SOURCE_ID=svog-test; SVOG_SYNC_SECRET='${secret}'; runuser() { [[ $SVOG_SYNC_SECRET == '${secret}' && $SVOG_SYNC_SOURCE_ID == svog-test ]]; for argument in "$@"; do [[ $argument != *'${secret}'* ]] || return 7; done; printf 'safe-environment'; }; app_cli resync --receiver-snapshot /fixture/receiver.json --receiver-stopped --confirm-authoritative-state`,
    );
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'safe-environment');
    assert.doesNotMatch(r.stderr, new RegExp(secret));
  },
);
import { assessStorage, readApproval } from '../scripts/storage-health.mjs';
test(
  'specific written SSD exception accepts its baseline but rejects another drive, host or deterioration' ,

/**
   * Prüft die konkrete SMART-Ausnahme und die Sperre bei Identitätswechsel oder Verschlechterung.
   */
() => {
    const report = {
      serial_number: 'TEST-SERIAL',
      model_name: 'TEST-MODEL',
      smart_status: { passed: false },
      nvme_smart_health_information_log: {
        critical_warning: 1,
        available_spare: 5,
        available_spare_threshold: 10,
        media_errors: 2,
      },
    };
    const approval = {
      version: 1,
      authorized: true,
      approvedBy: 'Test operator',
      approvedOn: '2026-12-13',
      hostname: 'test-pi',
      device: '/dev/nvme0',
      serialNumber: 'TEST-SERIAL',
      modelNumber: 'TEST-MODEL',
      criticalWarning: 1,
      minimumAvailableSpare: 5,
      availableSpareThreshold: 10,
      maximumMediaErrors: 2,
    };
    assert.equal(
      assessStorage(report, approval, 'test-pi'),
      'approved-exception',
    );
    assert.throws(
      /**
       * Prüft die Ablehnung abweichender SMART-Werte oder Identitäten.
       * @returns {string} Bestätigter Zustand ausschließlich bei passender Freigabe.
       */
      () => assessStorage(report, null, 'test-pi'),
    );
    assert.throws(
      /**
       * Prüft die Ablehnung abweichender SMART-Werte oder Identitäten.
       * @returns {string} Bestätigter Zustand ausschließlich bei passender Freigabe.
       */
      () => assessStorage(report, approval, 'another-pi'),
    );
    for (const bad of [
      { ...report, serial_number: 'ANOTHER' },
      { ...report, model_name: 'ANOTHER' },
      ...[
        { critical_warning: 3 },
        { available_spare: 4 },
        { media_errors: 3 },
        { available_spare_threshold: 11 },
      ].map(
        /**
         * Verändert ausschließlich synthetische SMART-Werte für den Negativtest.
         * @param {object} changes - Gezielt veränderte SMART-Testwerte.
         * @returns {object} Bericht mit gezielt verschlechterten Werten.
         */
        (changes) => ({
          ...report,
          nvme_smart_health_information_log: {
            ...report.nvme_smart_health_information_log,
            ...changes,
          },
        }),
      ),
    ])
      assert.throws(
        /**
         * Prüft die Ablehnung abweichender SMART-Werte oder Identitäten.
         * @returns {object} Bestätigter Zustand ausschließlich bei passender Freigabe.
         */
        () => assessStorage(bad, approval, 'test-pi'),
      );
    for (const bad of [
      { ...approval, authorized: false },
      { ...approval, criticalWarning: 3 },
      { ...approval, minimumAvailableSpare: -1 },
      { ...approval, maximumMediaErrors: Infinity },
    ])
      assert.throws(
        /**
         * Prüft die Ablehnung abweichender SMART-Werte oder Identitäten.
         * @returns {string} Bestätigter Zustand ausschließlich bei passender Freigabe.
         */
        () => assessStorage(report, bad, 'test-pi'),
      );
    assert.throws(
      /**
       * Prüft die Ablehnung einer ungeeigneten Freigabedatei.
       * @returns {string} Freigabedaten nur bei sicheren Dateieigenschaften.
       */
      () => readApproval(root),
    );
  },
);
test(
  'storage watchdog stops the application only on a failed health check' ,

/**
   * Prüft den Dienststopp ausschließlich bei fehlgeschlagener Speicherprüfung.
   */
() => {
    const dir = mkdtempSync(join(tmpdir(), 'svog-watchdog-'));
    const path = dir.replaceAll('\\', '/');
    try {
      const script = readFileSync(
        join(root, 'deploy/scripts/monitor-storage.sh'),
        'utf8',
      )
        .replace(/^source .*$/m, 'set -Eeuo pipefail')
        .replace(
          '"$(dirname "$(readlink -f "$0")")/check-storage.sh"',
          `bash '${path}/health.sh'`,
        );
      writeFileSync(join(dir, 'monitor.sh'), script);
      for (const healthy of [true, false]) {
        writeFileSync(join(dir, 'health.sh'), `exit ${healthy ? 0 : 1}\n`);
        const result = spawnSync(
          bash,
          [
            '-c',
            `systemctl() { printf 'STOP:%s\\n' "$*"; }; export -f systemctl; bash '${path}/monitor.sh'`,
          ],
          { encoding: 'utf8' },
        );
        assert.equal(result.status, healthy ? 0 : 1, result.stderr);
        if (healthy) assert.doesNotMatch(result.stdout, /STOP/);
        else assert.match(result.stdout, /STOP:stop svog-gastro.service/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test('accepted update waits for readiness and never restores after LAN activation', /** Prueft begrenzte Startversuche ohne Rueckrollen bestaetigter Daten. */ () => {
 const source=readFileSync(join(root,'deploy/scripts/update.sh'),'utf8');
 const tail=source.slice(source.indexOf('phase=accepted'));
 const fixture=`set -Eeuo pipefail
count=0
systemctl() { :; }
sleep() { :; }
die() { exit 1; }
health() { count=$((count+1)); [[ $count -ge $READY_AT ]]; }
NEW_RELEASE=new
backup=bundle
`;
 const body=tail.replaceAll('/opt/svog-gastro/scripts/healthcheck.sh','health').replace('trap - EXIT', "trap 'echo ATTEMPTS=$count' EXIT");
 for(const [ready,status,attempts] of [[4,0,4],[99,1,15]]) {
  const result=spawnSync(bash,['-c',fixture+'\ntrap \'echo ATTEMPTS=$count\' EXIT\n'+body],{encoding:'utf8',env:{...process.env,READY_AT:String(ready)}});
  assert.equal(result.status,status,result.stderr);
  assert.match(result.stdout,new RegExp('ATTEMPTS='+attempts+'\\b'));
 }
 assert.doesNotMatch(tail,/app_cli restore|activate_release "\$old"|trap recover/);
});
