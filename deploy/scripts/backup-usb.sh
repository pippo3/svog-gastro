#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
require_root; load_config; lock_operations
check_usb() {
  mountpoint -q /mnt/svog-usb || die 'USB missing; refusing local fallback.'
  [[ $(findmnt -rn -M /mnt/svog-usb -o UUID) == BEA6-BBCE && $(findmnt -rn -M /mnt/svog-usb -o FSTYPE) == vfat ]] || die 'Unexpected USB filesystem or UUID.'
}
check_usb
cd /mnt/svog-usb
check_usb
[[ ! -L backups ]] || die 'Backup directory is a symlink.'
mkdir -p backups
pause_service
partial=''
cleanup() { resume_service; if [[ -n $partial && -f $partial ]]; then rm -f -- "$partial"; fi; }
trap cleanup EXIT
target="$LOCAL_BACKUPS/backup-$(date -u +%Y%m%dT%H%M%SZ)-$$"
make_backup "$target"
resume_service; WAS_ACTIVE=0
partial=$(mktemp "backups/.partial-$(basename "$target")-XXXXXX")
tar -C "$LOCAL_BACKUPS" -czf "$partial" "$(basename "$target")"
tar -tzf "$partial" >/dev/null
sync "$partial"
final="backups/$(basename "$target").tar.gz"
[[ ! -e $final ]] || die 'Backup already exists.'
mv -- "$partial" "$final"; partial=''
(cd backups; sha256sum "$(basename "$final")" > "$(basename "$final").sha256"; sha256sum -c "$(basename "$final").sha256")
/opt/svog-gastro/scripts/prune-backups.py local
/opt/svog-gastro/scripts/prune-backups.py usb
sync -f .
printf 'Verified USB archive: /mnt/svog-usb/%s\n' "$final"
