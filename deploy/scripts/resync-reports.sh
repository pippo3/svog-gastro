#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
[[ $# == 3 && $2 == --receiver-stopped && $3 == --confirm-authoritative-state ]] || die 'Usage: resync-reports.sh RECEIVER_SNAPSHOT --receiver-stopped --confirm-authoritative-state'
require_root; load_config; lock_operations
[[ -f $1 && ! -L $1 ]] || die 'Receiver snapshot must be a regular file obtained through authenticated administration.'
[[ $(stat -c %s "$1") -le 16777216 ]] || die 'Receiver snapshot is too large.'
[[ -n ${SVOG_SYNC_SOURCE_ID:-} && -n ${SVOG_SYNC_SECRET:-} ]] || die 'Existing sync source and secret are required.'
# Keep the offline receiver evidence immutable while the CLI validates it.
staging=$(mktemp -d /opt/svog-gastro/.resync-XXXXXX)
chown root:svog "$staging"
chmod 0750 "$staging"
install -o root -g svog -m 0640 "$1" "$staging/receiver.json"
pause_service
trap 'printf "Report resync interrupted; local service remains stopped. Receiver evidence: %s\n" "$staging" >&2' ERR
backup="$LOCAL_BACKUPS/backup-$(date -u +%Y%m%dT%H%M%SZ)-preresync-$$"
make_backup "$backup"
app_cli resync --receiver-snapshot "$staging/receiver.json" --receiver-stopped --confirm-authoritative-state
rm -rf -- "$staging"
printf 'Prepared pending report snapshot. Local service remains stopped. Backup: %s. Verify/start receiver first, then start local service and verify delivery.\n' "$backup"
