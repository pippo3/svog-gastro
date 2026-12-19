#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
require_root
[[ $# == 1 ]] || die 'Usage: restore.sh /absolute/path/to/backup-bundle'
load_config; lock_operations
bundle=$(realpath -e -- "$1")
[[ $bundle == /* && $bundle != / ]] || die 'Invalid bundle path.'
# Validate a root-owned immutable copy, so the app user cannot change a checked
# backup between validation and replacement of live data/configuration.
staging=$(mktemp -d /opt/svog-gastro/.restore-XXXXXX)
cp -a -- "$bundle" "$staging/bundle"
[[ -z $(find "$staging" -type l -print -quit) ]] || die 'Restore source contains a symlink.'
chown -R root:svog "$staging"
chmod -R g+rX,g-w,o-rwx "$staging"
bundle="$staging/bundle"
verify_bundle "$bundle"
[[ -f $bundle/config/svog.env ]] || die 'Backup lacks production configuration.'
parse_config "$bundle/config/svog.env"
load_config
release=$(/usr/local/bin/node -e 'const fs=require("fs");const m=JSON.parse(fs.readFileSync(process.argv[1]));if(!/^[a-f0-9]{40}$/.test(m.release))process.exit(1);process.stdout.write(m.release)' "$bundle/metadata.json")
[[ -f $RELEASES/$release/.release && $(cat "$RELEASES/$release/.release") == "$release" ]] || die 'Install exact matching release before restore; no code/schema mixing.'
old=$(readlink -f "$APP")
pause_service
prior="$LOCAL_BACKUPS/backup-$(date -u +%Y%m%dT%H%M%SZ)-prerestore-$$"
restore_failed() {
  systemctl stop svog-gastro.service || printf 'WARNING: failed to stop service; isolate device and inspect immediately.\n' >&2
  printf 'Restore interrupted: previous data: %s; inspect service state before continuing.\n' "$prior" >&2
}
trap restore_failed ERR
make_backup "$prior"
activate_release "$RELEASES/$release"
app_cli restore --backup "$bundle"
install -o root -g svog -m 0640 "$bundle/config/svog.env" "$CONFIG"
install -o root -g svog -m 0640 "$bundle/config/idempotency.key" "$SVOG_IDEMPOTENCY_KEY_FILE"
if [[ -f $bundle/config/invoicing.json ]]; then
  install -o root -g svog -m 0640 "$bundle/config/invoicing.json" /etc/svog-gastro/invoicing.json
fi
load_config
probe_release
remove_probe
systemctl start svog-gastro.service
/opt/svog-gastro/scripts/healthcheck.sh
rm -rf -- "$staging"
printf 'Restore complete. Previous code: %s; previous data: %s\n' "$old" "$prior"
