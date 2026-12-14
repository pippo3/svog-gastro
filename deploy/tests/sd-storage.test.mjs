import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assessRootMount } from '../scripts/storage-health.mjs';

const rootUuid = '11111111-2222-4333-8444-555555555555';
const policy = {
  version: 1,
  mode: 'sd',
  rootUuid,
  localOnlyBackupAccepted: true,
  minimumFreeBytes: 512 * 1024 * 1024,
};
const mount = {
  source: '/dev/mmcblk0p2',
  filesystem: 'ext4',
  options: 'rw,noatime',
  uuid: rootUuid,
  freeBytes: 4 * 1024 ** 3,
};

test(
  'SD root is accepted only with its explicitly bound UUID and writable ext4 mount',
  /** Prüft die gültige SD-Konfiguration und eine normale errors=remount-ro-Vorgabe. */
  () => {
    assert.equal(assessRootMount(mount, policy), 'sd');
    assert.equal(
      assessRootMount(
        { ...mount, options: 'rw,noatime,errors=remount-ro' },
        policy,
      ),
      'sd',
    );
  },
);

test(
  'emergency_ro blocks production even when mount options still contain rw',
  /** Prüft den konkret beobachteten ext4-Notfallschreibschutz und reguläres ro. */
  () => {
    for (const options of [
      'ro,noatime',
      'rw,noatime,emergency_ro',
      'ro,rw',
      'noatime',
    ]) {
      assert.throws(
        /**
         * Prüft eine nicht sicher beschreibbare Rootpartition.
         * @returns {'sd'|'nvme'} Speichermodus ausschließlich bei unerwarteter Freigabe.
         */
        () => assessRootMount({ ...mount, options }, policy),
        /writable|read.only/i,
      );
    }
  },
);

test(
  'another UUID, missing approval, wrong disk mode and unsuitable filesystems fail closed',
  /** Prüft Identitätsbindung, bestätigte Einzelkartenentscheidung und unterstützte Datenträger. */
  () => {
    for (const invalid of [
      null,
      { ...policy, rootUuid: 'another' },
      { ...policy, localOnlyBackupAccepted: false },
      { ...policy, mode: 'nvme' },
    ]) {
      assert.throws(
        /**
         * Verwirft eine fehlende oder nicht zur Rootpartition passende Speicherfreigabe.
         * @returns {'sd'|'nvme'} Speichermodus ausschließlich bei unerwarteter Freigabe.
         */
        () => assessRootMount(mount, invalid),
      );
    }
    for (const invalid of [
      { ...mount, uuid: '66666666-7777-4888-8999-aaaaaaaaaaaa' },
      { ...mount, filesystem: 'vfat' },
      { ...mount, source: '/dev/sda2' },
    ]) {
      assert.throws(
        /**
         * Verwirft ein unerwartetes Dateisystem oder Rootgerät.
         * @returns {'sd'|'nvme'} Speichermodus ausschließlich bei unerwarteter Freigabe.
         */
        () => assessRootMount(invalid, policy),
      );
    }
  },
);

test(
  'insufficient available space blocks writes and NVMe roots retain their separate mode',
  /** Prüft freien Mindestplatz und die Auswahl der zusätzlichen NVMe-Prüfung. */
  () => {
    assert.throws(
      /** Verhindert den Betriebsstart unterhalb der reservierten freien Kapazität.
       * @returns {'sd'|'nvme'} Speichermodus ausschließlich bei unerwarteter Freigabe.
       */
      () => assessRootMount({ ...mount, freeBytes: 128 * 1024 * 1024 }, policy),
      /space/i,
    );
    assert.equal(
      assessRootMount(
        { ...mount, source: '/dev/nvme1n1p2' },
        { ...policy, mode: 'nvme' },
      ),
      'nvme',
    );
  },
);

test(
  'fresh install requires explicit local-only acknowledgement and never enables a missing independent backup',
  /** Prüft die explizite Risikooption und die zurückhaltende Timeraktivierung bei nur einer Karte. */
  () => {
    const installer = readFileSync(
      new URL('../scripts/install.sh', import.meta.url),
      'utf8',
    );
    assert.match(installer, /--local-only-backup-accepted/);
    assert.doesNotMatch(
      installer,
      /systemctl enable[^\n]*svog-gastro-backup-sd\.timer/,
    );
    assert.match(installer, /ensure_storage_policy/);
  },
);
