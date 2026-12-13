import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApplication, createAdmin } from '../src/app.js';
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
test('CLI backup/restore validates checksum and restores consistent database/uploads without changing config', () => { const folder = mkdtempSync(join(tmpdir(), 'svog-backup-')), db = join(folder, 'live/db.sqlite'), uploads = join(folder, 'uploads'), config = join(folder, 'svog.env'), backup = join(folder, 'backup'); mkdirSync(uploads); writeFileSync(join(uploads, 'image.txt'), 'original'); writeFileSync(config, 'SVOG_MODE=local\n'); const instance = createApplication({ database: db }); createAdmin(instance.database, { username: 'board', displayName: 'Vorstand', role: 'board', password: 'long-test-password' }); instance.close(); const env = { ...process.env, SVOG_IDEMPOTENCY_KEY_FILE:db+'.idempotency.key',SVOG_DATABASE: db, SVOG_UPLOADS_DIR: uploads, SVOG_CONFIG_FILE: config, SVOG_RELEASE: 'a'.repeat(40) }; const run = (args: string[], extra = {}) => spawnSync(process.execPath, ['--import', 'tsx', cli, ...args], { env: { ...env, ...extra }, encoding: 'utf8' }); try {
    const backed = run(['backup', '--target', backup]);
    assert.equal(backed.status, 0, backed.stderr);
    const manifest = readFileSync(join(backup, 'SHA256SUMS'), 'utf8');
    assert.match(manifest, /database\/svog.db/);
    assert.match(manifest, /config\/svog.env/);assert.match(manifest,/config\/idempotency.key/);
    assert.equal(JSON.parse(readFileSync(join(backup, 'metadata.json'), 'utf8')).release, 'a'.repeat(40));
    assert.notEqual(run(['restore', '--backup', backup]).status, 0);
    writeFileSync(join(uploads, 'image.txt'), 'changed');
    writeFileSync(config, 'new configuration');
    const restored = run(['restore', '--backup', backup], { SVOG_SERVICE_STOPPED: '1' });
    assert.equal(restored.status, 0, restored.stderr);
    assert.equal(readFileSync(join(uploads, 'image.txt'), 'utf8'), 'original');
    assert.equal(readFileSync(config, 'utf8'), 'new configuration');
    writeFileSync(join(backup, 'database/svog.db'), 'tampered');
    writeFileSync(join(uploads, 'image.txt'), 'must remain');
    assert.notEqual(run(['restore', '--backup', backup], { SVOG_SERVICE_STOPPED: '1' }).status, 0);
    assert.equal(readFileSync(join(uploads, 'image.txt'), 'utf8'), 'must remain');
}
finally {
    rmSync(folder, { recursive: true, force: true });
} });
