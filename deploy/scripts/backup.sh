#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
require_root; load_config; lock_operations
mode=${1:-local}
[[ $mode == local || $mode == sd || $mode == external ]] || die 'Usage: backup.sh [local|sd|external]'
if [[ $mode == sd ]]; then
  [[ $SVOG_BACKUP_MODE == separate-sd ]] || die 'No independent SD backup configured.'
  check_sd
fi
pause_service
trap resume_service EXIT
target="$LOCAL_BACKUPS/backup-$(date -u +%Y%m%dT%H%M%SZ)-$$"
make_backup "$target"
resume_service; WAS_ACTIVE=0
if [[ $mode == sd ]]; then
  (
    # Pin the mounted filesystem as cwd. Even a lazy unmount cannot redirect
    # subsequent relative writes into the empty root-filesystem mount directory.
    cd "$SD_MOUNT"
    check_sd
    [[ ! -L database && ! -L database/backups ]] || die 'Symlink in SD backup path.'
    install -d -m 0750 database/backups
    staging="database/backups/.partial-$(basename "$target")"
    [[ ! -e $staging ]] || die 'Staging path already exists.'
    cp -a -- "$target" "$staging"
    verify_bundle "$staging"
    mv -T -- "$staging" "database/backups/$(basename "$target")"
  )
fi
if [[ $mode == external ]]; then
  [[ -f /etc/svog-gastro/restic.env && ! -L /etc/svog-gastro/restic.env && $(stat -c %u /etc/svog-gastro/restic.env) == 0 && $(stat -c %a /etc/svog-gastro/restic.env) == 600 ]] || die 'Configure root:root 0600 restic.env first.'
  while IFS='=' read -r key value; do
    [[ -z $key || $key == \#* ]] && continue
    case $key in RESTIC_REPOSITORY|RESTIC_PASSWORD_FILE|RESTIC_REST_USERNAME|RESTIC_REST_PASSWORD) export "$key=$value";; *) die 'Unknown restic setting.';; esac
  done < /etc/svog-gastro/restic.env
  [[ -n ${RESTIC_REPOSITORY:-} && -f ${RESTIC_PASSWORD_FILE:-/nonexistent} ]] || die 'Missing external repository/password file.'
  case $RESTIC_REPOSITORY in sftp:*|rest:https://*) ;; *) die 'External backup requires an SFTP or HTTPS restic repository.';; esac
  [[ $(stat -c %u "$RESTIC_PASSWORD_FILE") == 0 && $(stat -c %a "$RESTIC_PASSWORD_FILE") == 600 ]] || die 'Restic password file must be root-owned 0600.'
  restic backup --tag svog -- "$target"
  restic check
fi
find "$LOCAL_BACKUPS" -mindepth 1 -maxdepth 1 -type d -name 'backup-*' -mmin +2880 -exec rm -rf -- {} +
if [[ $mode == sd ]]; then
  (
    cd "$SD_MOUNT"
    check_sd
    [[ ! -L database && ! -L database/backups ]] || die 'Symlink in SD backup path.'
    find database/backups -mindepth 1 -maxdepth 1 -type d -name 'backup-*' -mmin +43200 -exec rm -rf -- {} +
  )
fi
printf 'Verified backup: %s\n' "$target"
