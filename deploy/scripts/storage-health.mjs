import { readFileSync, lstatSync, writeFileSync, statfsSync } from 'node:fs';
import { hostname } from 'node:os';
import { pathToFileURL } from 'node:url';
const rootPolicyPath = '/etc/svog-gastro/storage.json';
const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
/**
 * Prüft UUID, Datenträgermodus und nutzbaren Zustand der führenden Rootpartition.
 * @param {object} mount - Quelle, ext4-Typ, Mountoptionen, UUID und verfügbare Byte der Rootpartition.
 * @param {object} policy - Geschützte Bindung mit Version, Modus, Root-UUID und bestätigtem Einzelkartenrisiko.
 * @returns {'sd'|'nvme'} Bestätigter Datenträgermodus für die anschließenden Betriebsprüfungen.
 * @throws {Error} Bei falscher Identität, Schreibschutz, emergency_ro, ungeeignetem Gerät oder Platzmangel.
 */
export function assessRootMount(mount, policy) {
  if (
    !policy ||
    policy.version !== 1 ||
    !['sd', 'nvme'].includes(policy.mode) ||
    !uuidPattern.test(policy.rootUuid || '') ||
    policy.localOnlyBackupAccepted !== true
  )
    throw Error(
      'Missing valid root storage policy or explicit local-only backup acknowledgement.',
    );
  if (
    typeof mount.uuid !== 'string' ||
    mount.uuid.toLowerCase() !== policy.rootUuid.toLowerCase()
  )
    throw Error('Root UUID does not match the approved storage policy.');
  if (mount.filesystem !== 'ext4')
    throw Error('Production root filesystem must be ext4.');
  const options = new Set(String(mount.options || '').split(','));
  if (!options.has('rw') || options.has('ro') || options.has('emergency_ro'))
    throw Error(
      'Root filesystem is not safely writable (read-only or emergency_ro).',
    );
  const sd = /^\/dev\/mmcblk[0-9]+p[0-9]+$/.test(mount.source || ''),
    nvme = /^\/dev\/nvme[0-9]+n[0-9]+p[0-9]+$/.test(mount.source || '');
  if ((policy.mode === 'sd' && !sd) || (policy.mode === 'nvme' && !nvme))
    throw Error('Root device does not match the approved storage mode.');
  const required = policy.minimumFreeBytes ?? 512 * 1024 * 1024;
  if (
    !Number.isSafeInteger(required) ||
    required < 16 * 1024 * 1024 ||
    !Number.isSafeInteger(mount.freeBytes) ||
    mount.freeBytes < required
  )
    throw Error('Insufficient available root filesystem space.');
  return policy.mode;
}
/**
 * Vergleicht einen NVMe-SMART-Bericht mit gesundem Zustand oder der konkreten Betreiber-Ausnahme.
 * @param {object} report - smartctl-Bericht des tatsächlich verwendeten Controllers.
 * @param {object|null} approval - Host- und seriennummergebundene Betreiberfreigabe oder null.
 * @param {string} host - Aktueller Hostname zur Identitätsprüfung.
 * @param {string} device - Tatsächlich verwendeter Controller, standardmäßig /dev/nvme0.
 * @returns {'healthy'|'approved-exception'} Zulässiger Zustand innerhalb der unveränderten Baseline.
 * @throws {Error} Bei unvollständigem Bericht, nicht genehmigter Warnung oder Baseline-Verschlechterung.
 */
export function assessStorage(report, approval, host, device = '/dev/nvme0') {
  if (!/^\/dev\/nvme[0-9]+$/.test(device))
    throw Error('Invalid NVMe controller.');
  const n = report?.nvme_smart_health_information_log;
  if (!n) throw Error('Incomplete SMART report');
  for (const key of [
    'critical_warning',
    'available_spare',
    'available_spare_threshold',
    'media_errors',
  ])
    if (!Number.isSafeInteger(n[key]) || n[key] < 0)
      throw Error('Incomplete SMART report');
  if (
    report.smart_status?.passed === true &&
    n.critical_warning === 0 &&
    n.available_spare >= n.available_spare_threshold &&
    n.media_errors === 0
  )
    return 'healthy';
  if (
    !approval ||
    approval.version !== 1 ||
    approval.authorized !== true ||
    typeof approval.approvedBy !== 'string' ||
    !approval.approvedBy.trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(approval.approvedOn) ||
    approval.hostname !== host ||
    approval.device !== device ||
    typeof approval.serialNumber !== 'string' ||
    !approval.serialNumber ||
    approval.serialNumber !== report.serial_number ||
    typeof approval.modelNumber !== 'string' ||
    !approval.modelNumber ||
    approval.modelNumber !== report.model_name
  )
    throw Error(
      'Critical SMART condition without matching written authorization',
    );
  // Only the specifically approved low-spare warning is eligible. Other warning bits remain fatal.
  if (
    approval.criticalWarning !== 1 ||
    n.critical_warning !== 1 ||
    report.smart_status?.passed !== false ||
    !Number.isSafeInteger(approval.minimumAvailableSpare) ||
    approval.minimumAvailableSpare < 1 ||
    approval.minimumAvailableSpare > 100 ||
    !Number.isSafeInteger(approval.maximumMediaErrors) ||
    approval.maximumMediaErrors < 0 ||
    !Number.isSafeInteger(approval.availableSpareThreshold) ||
    approval.availableSpareThreshold < 0 ||
    n.available_spare < approval.minimumAvailableSpare ||
    n.available_spare_threshold !== approval.availableSpareThreshold ||
    n.media_errors > approval.maximumMediaErrors
  )
    throw Error('SMART values exceed the specifically approved baseline');
  return 'approved-exception';
}
/**
 * Liest ausschließlich eine reguläre root-eigene Speicherfreigabe mit Modus 0600.
 * @param {string} path - Absoluter Pfad zur geschützten JSON-Konfiguration.
 * @returns {object|null} Dekodierte Freigabe oder null, wenn die Datei fehlt.
 * @throws {Error} Bei Symlink, unsicheren Rechten oder ungültigem JSON.
 */
export function readApproval(path = '/etc/svog-gastro/storage-approval.json') {
  let stat;
  try {
    stat = lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.uid !== 0 ||
    (stat.mode & 0o777) !== 0o600 ||
    stat.size > 8192
  )
    throw Error(
      'Storage authorization must be a root-owned regular file with mode 0600',
    );
  return JSON.parse(readFileSync(path, 'utf8'));
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const operation = process.argv[2];
    if (operation === '--root' || operation === '--provision-root') {
      const provision = operation === '--provision-root';
      const [source, filesystem, options, uuid] = process.argv.slice(
        provision ? 4 : 3,
      );
      const free = statfsSync('/');
      const mount = {
        source,
        filesystem,
        options,
        uuid,
        freeBytes: Number(free.bsize) * Number(free.bavail),
      };
      let policy = readApproval(rootPolicyPath);
      if (provision && !policy) {
        if (process.getuid() !== 0)
          throw Error('Root required for storage provisioning.');
        policy = {
          version: 1,
          mode: /^\/dev\/mmcblk/.test(source) ? 'sd' : 'nvme',
          rootUuid: process.argv[3],
          minimumFreeBytes: 512 * 1024 * 1024,
          localOnlyBackupAccepted: true,
          acknowledgedAt: new Date().toISOString(),
        };
        assessRootMount(mount, policy);
        writeFileSync(rootPolicyPath, JSON.stringify(policy, null, 2) + '\n', {
          flag: 'wx',
          mode: 0o600,
          flush: true,
        });
      }
      if (
        provision &&
        policy.rootUuid.toLowerCase() !== process.argv[3].toLowerCase()
      )
        throw Error('Existing root binding differs.');
      process.stdout.write(assessRootMount(mount, policy));
    } else {
      const report = JSON.parse(readFileSync(operation, 'utf8'));
      const result = assessStorage(
        report,
        readApproval(),
        hostname(),
        process.argv[3] || '/dev/nvme0',
      );
      if (result === 'approved-exception')
        console.error(
          'SVOG WARNING: documented SSD exception active; SMART FAILED remains. Degradation still blocks startup.',
        );
    }
  } catch (error) {
    console.error('SVOG: ' + error.message);
    process.exitCode = 1;
  }
}
