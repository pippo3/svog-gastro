#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
require_root
[[ $# == 2 ]] || die 'Usage: update.sh /path/to/checkout FULL_COMMIT_OR_refs/tags/TAG'
check_runtime; check_storage; load_config; lock_operations
old=$(readlink -f "$APP")
[[ $old =~ ^/opt/svog-gastro/releases/[a-f0-9]{40}$ ]] || die 'Current app is not a versioned release.'
stage_release "$1" "$2"
pause_service
backup="$LOCAL_BACKUPS/backup-$(date -u +%Y%m%dT%H%M%SZ)-preupdate-$$"
phase=backup
recover() {
  local result=$?
  trap - EXIT
  if (( result != 0 )); then
    systemctl stop svog-gastro.service || { printf 'STOP FAILED: manual recovery required.\n' >&2; exit 1; }
    if [[ $phase == changed ]]; then
      activate_release "$old"
      app_cli restore --backup "$backup" || { printf 'ROLLBACK FAILED: service remains stopped.\n' >&2; exit 1; }
    fi
    remove_probe
    resume_service
    printf 'Update failed; previous release/data retained or restored.\n' >&2
  fi
  exit "$result"
}
trap recover EXIT
make_backup "$backup"
phase=changed
activate_release "$NEW_RELEASE"
app_cli migrate
probe_release
remove_probe
# New code/schema are accepted while stopped. Never roll back DB after LAN writes resume.
phase=accepted
trap - EXIT
systemctl start svog-gastro.service
ready=0
for attempt in {1..15}; do
  if /opt/svog-gastro/scripts/healthcheck.sh; then ready=1; break; fi
  if (( attempt < 15 )); then sleep 1; fi
done
(( ready == 1 )) || die 'Post-activation health failed: keep matching new code/data; inspect journal.'
printf 'Updated to %s; rollback bundle %s\n' "$NEW_RELEASE" "$backup"
