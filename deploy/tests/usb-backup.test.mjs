import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('USB archive pins verified mount before writes and retains tar metadata',()=>{
 const s=read('scripts/backup-usb.sh');
 assert.ok(s.indexOf('check_usb\ncd /mnt/svog-usb\ncheck_usb')>=0);
 assert.match(s,/UUID\) == BEA6-BBCE/);
 assert.match(s,/FSTYPE\) == vfat/);
 assert.ok(s.indexOf('check_usb\ncd')<s.indexOf('mkdir -p backups'));
 assert.match(s,/tar -C .* -czf/);assert.match(s,/sha256sum -c/);
});
test('retention is 28 days by strict UTC names and skips symlinks',()=>{
 const s=read('scripts/prune-backups.py');
 assert.match(s,/timedelta\(days=28\)/);assert.match(s,/re.fullmatch/);
 assert.match(s,/p.is_symlink\(\)/);assert.match(s,/datetime.strptime/);
 assert.doesNotMatch(read('scripts/backup.sh'),/-mmin/);
 assert.match(read('systemd/svog-gastro-backup-usb.timer'),/OnCalendar=\*-\*-\* \*:15:00/);
});
