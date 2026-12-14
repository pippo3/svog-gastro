#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
require_root
[[ $# == 4 && $4 == --local-only-backup-accepted ]] || die 'Usage: install.sh CHECKOUT FULL_COMMIT_OR_TAG EXPECTED_ROOT_UUID --local-only-backup-accepted'
check_runtime
id svog >/dev/null || die 'Create the unprivileged svog system user first.'
[[ ! -e $APP && ! -L $APP ]] || die 'Already installed. Use update.sh.'
install -d -o root -g svog -m 0750 /opt/svog-gastro "$RELEASES" /opt/svog-gastro/scripts /etc/svog-gastro
ensure_storage_policy "$3"
check_storage; lock_operations
install -d -o svog -g svog -m 0750 /var/lib/svog-gastro /var/lib/svog-gastro/database /var/lib/svog-gastro/uploads /var/lib/svog-gastro/exports /var/lib/svog-gastro/exports/reports "$LOCAL_BACKUPS"
base=$(dirname "$(dirname "$(readlink -f "$0")")")
if [[ ! -e $CONFIG ]]; then install -o root -g svog -m 0640 "$base/config.example.env" "$CONFIG"; fi
ensure_idempotency_key /etc/svog-gastro/idempotency.key
load_config
stage_release "$1" "$2"
activate_release "$NEW_RELEASE"
install -o root -g root -m 0755 "$base"/scripts/*.sh /opt/svog-gastro/scripts/
install -o root -g root -m 0644 "$base"/scripts/*.mjs /opt/svog-gastro/scripts/
install -o root -g root -m 0644 "$base"/systemd/* /etc/systemd/system/
app_cli migrate
systemctl daemon-reload
systemctl enable svog-gastro.service svog-gastro-backup-local.timer svog-gastro-storage-monitor.timer
printf 'Installed. Create first board account, then start service/timers. See docs/operations/README.md.\n'
