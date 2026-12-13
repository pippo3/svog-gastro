#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
require_root
[[ $# == 2 ]] || die 'Usage: install.sh /path/to/checkout FULL_COMMIT_OR_refs/tags/TAG'
check_runtime; check_storage; lock_operations
id svog >/dev/null || die 'Create the unprivileged svog system user first.'
[[ ! -e $APP && ! -L $APP ]] || die 'Already installed. Use update.sh.'
install -d -o root -g svog -m 0750 /opt/svog "$RELEASES" /opt/svog/scripts /etc/svog
install -d -o svog -g svog -m 0750 /var/lib/svog /var/lib/svog/database /var/lib/svog/uploads /var/lib/svog/exports /var/lib/svog/exports/reports "$LOCAL_BACKUPS"
base=$(dirname "$(dirname "$(readlink -f "$0")")")
if [[ ! -e $CONFIG ]]; then install -o root -g svog -m 0640 "$base/config.example.env" "$CONFIG"; fi
ensure_idempotency_key /etc/svog/idempotency.key
load_config
stage_release "$1" "$2"
activate_release "$NEW_RELEASE"
install -o root -g root -m 0755 "$base"/scripts/*.sh /opt/svog/scripts/
install -o root -g root -m 0644 "$base"/scripts/*.mjs /opt/svog/scripts/
install -o root -g root -m 0644 "$base"/systemd/* /etc/systemd/system/
app_cli migrate
systemctl daemon-reload
systemctl enable svog.service svog-backup-local.timer svog-backup-sd.timer svog-storage-monitor.timer
printf 'Installed. Create first board account, then start service/timers. See docs/operations/README.md.\n'
