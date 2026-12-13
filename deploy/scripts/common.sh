#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
die() { printf 'SVOG: %s\n' "$*" >&2; exit 1; }
require_root() { [[ $(id -u) == 0 ]] || die 'Run with sudo.'; }
readonly APP=/opt/svog/app RELEASES=/opt/svog/releases CONFIG=/etc/svog/svog.env
readonly LOCAL_BACKUPS=/var/backups/svog SD_MOUNT=/mnt/svog-backup
readonly SD_UUID=8f671b75-fe88-46a8-94dc-9fe751a9ef45
load_config() {
  [[ -f $CONFIG && ! -L $CONFIG ]] || die "Missing regular configuration: $CONFIG"
  [[ $(stat -c %u "$CONFIG") == 0 ]] || die 'Configuration must belong to root.'
  local mode line key value
  mode=$(stat -c %a "$CONFIG")
  (( (8#$mode & 8#027) == 0 )) || die 'Configuration must be 0640 or stricter.'
  parse_config "$CONFIG"
  validate_idempotency_key "$SVOG_IDEMPOTENCY_KEY_FILE"
  [[ $(stat -c %u "$SVOG_IDEMPOTENCY_KEY_FILE") == 0 && $(stat -c %G "$SVOG_IDEMPOTENCY_KEY_FILE") == svog && $(stat -c %a "$SVOG_IDEMPOTENCY_KEY_FILE") == 640 ]] || die 'Idempotency key must be root:svog 0640.'
}
validate_idempotency_key() {
  [[ -f $1 && ! -L $1 ]] || die 'Missing regular idempotency key file.'
  /usr/local/bin/node -e 'const fs=require("fs");if(!/^[a-f0-9]{64}\n?$/.test(fs.readFileSync(process.argv[1],"utf8")))process.exit(1)' "$1" || die 'Idempotency key must contain 64 lowercase hex characters.'
}
ensure_idempotency_key() {
  local keyfile=$1
  if [[ ! -e $keyfile && ! -L $keyfile ]]; then
    /usr/local/bin/node -e 'const fs=require("fs");const crypto=require("crypto");fs.writeFileSync(process.argv[1],crypto.randomBytes(32).toString("hex")+"\n",{flag:"wx",mode:0o600})' "$keyfile"
  fi
  validate_idempotency_key "$keyfile"
  chown root:svog "$keyfile"
  chmod 0640 "$keyfile"
}
parse_config() {
  local line key value
  unset NODE_ENV SVOG_HOST SVOG_PORT SVOG_MODE SVOG_DATABASE SVOG_UPLOADS_DIR SVOG_BACKUP_DIR SVOG_WEB_ROOT SVOG_CONFIG_FILE SVOG_IDEMPOTENCY_KEY_FILE SVOG_SYNC_URL SVOG_SYNC_TOKEN SVOG_SYNC_SOURCE_ID SVOG_SYNC_SECRET SVOG_SYNC_DIRECTORY
  while IFS= read -r line || [[ -n $line ]]; do
    [[ -z $line || $line == \#* ]] && continue
    [[ $line =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || die 'Use literal KEY=value lines.'
    key=${BASH_REMATCH[1]}; value=${BASH_REMATCH[2]}
    case $key in NODE_ENV|SVOG_HOST|SVOG_PORT|SVOG_MODE|SVOG_DATABASE|SVOG_UPLOADS_DIR|SVOG_BACKUP_DIR|SVOG_WEB_ROOT|SVOG_CONFIG_FILE|SVOG_IDEMPOTENCY_KEY_FILE|SVOG_SYNC_URL|SVOG_SYNC_TOKEN|SVOG_SYNC_SOURCE_ID|SVOG_SYNC_SECRET|SVOG_SYNC_DIRECTORY) ;; *) die "Unknown key: $key";; esac
    [[ $value != *$'\r'* && $value != *'"'* && $value != *"'"* && $value != *' '* && $value != *$'\t'* ]] || die 'Use unquoted values without whitespace.'
    export "$key=$value"
  done < "$1"
  [[ ${SVOG_DATABASE:-} == /var/lib/svog/database/svog.db && ${SVOG_UPLOADS_DIR:-} == /var/lib/svog/uploads && ${SVOG_BACKUP_DIR:-} == "$LOCAL_BACKUPS" ]] || die 'Unexpected database/uploads/backup path.'
  [[ ${SVOG_CONFIG_FILE:-} == "$CONFIG" && ${SVOG_WEB_ROOT:-} == /opt/svog/app/apps/web/dist/verein/browser ]] || die 'Unexpected config/web path.'
  [[ ${SVOG_IDEMPOTENCY_KEY_FILE:-} == /etc/svog/idempotency.key ]] || die 'Unexpected idempotency key path.'
  [[ ${SVOG_MODE:-} == local && ${SVOG_PORT:-} == 8080 && ${SVOG_HOST:-} == 0.0.0.0 && ${NODE_ENV:-} == production ]] || die 'Unexpected production mode/host/port.'
  export SVOG_SYNC_DIRECTORY=${SVOG_SYNC_DIRECTORY:-/var/lib/svog/exports/reports}
  [[ $SVOG_SYNC_DIRECTORY == /var/lib/svog/exports/reports ]] || die 'Unexpected report snapshot path.'
  if [[ -n ${SVOG_SYNC_URL:-}${SVOG_SYNC_TOKEN:-}${SVOG_SYNC_SOURCE_ID:-}${SVOG_SYNC_SECRET:-} ]]; then
    [[ -n ${SVOG_SYNC_URL:-} && -n ${SVOG_SYNC_TOKEN:-} && -n ${SVOG_SYNC_SOURCE_ID:-} && -n ${SVOG_SYNC_SECRET:-} ]] || die 'Sync configuration must include URL, token, source ID and secret together.'
    [[ $SVOG_SYNC_URL == https://* ]] || die 'Sync URL must use HTTPS.'
    [[ ${#SVOG_SYNC_TOKEN} -ge 32 && ${#SVOG_SYNC_SECRET} -ge 32 ]] || die 'Sync token and pseudonymization secret require at least 32 characters.'
    [[ $SVOG_SYNC_SOURCE_ID =~ ^[a-zA-Z0-9_-]{1,64}$ ]] || die 'Invalid sync source ID.'
    /usr/local/bin/node -e 'try{const u=new URL(process.argv[1]);if(u.protocol!=="https:"||!u.hostname||u.username||u.password||u.hash)process.exit(1)}catch{process.exit(1)}' "$SVOG_SYNC_URL" || die 'Sync URL must be HTTPS without credentials or fragment.'
  fi
}
app_cli() {
  local release=${SVOG_RELEASE:-$(cat "$APP/.release")}
  # Secrets are inherited through the environment, never command arguments.
  SVOG_SYNC_SOURCE_ID="${SVOG_SYNC_SOURCE_ID:-}" SVOG_SYNC_SECRET="${SVOG_SYNC_SECRET:-}" runuser -u svog -- env NODE_ENV=production SVOG_MODE="$SVOG_MODE" SVOG_DATABASE="$SVOG_DATABASE" SVOG_UPLOADS_DIR="$SVOG_UPLOADS_DIR" SVOG_CONFIG_FILE="$CONFIG" SVOG_IDEMPOTENCY_KEY_FILE="$SVOG_IDEMPOTENCY_KEY_FILE" SVOG_SYNC_DIRECTORY="$SVOG_SYNC_DIRECTORY" SVOG_BACKUP_DIR="$LOCAL_BACKUPS" SVOG_RELEASE="$release" SVOG_SERVICE_STOPPED="${SVOG_SERVICE_STOPPED:-0}" /usr/local/bin/node "$APP/apps/api/dist/cli.js" "$@"
}
check_sd() {
  mountpoint -q "$SD_MOUNT" || die 'Backup SD is not mounted; refusing root filesystem fallback.'
  [[ $(findmnt -rn -M "$SD_MOUNT" -o UUID) == "$SD_UUID" && $(findmnt -rn -M "$SD_MOUNT" -o FSTYPE) == ext4 ]] || die 'Backup mount UUID/filesystem does not match approved SD.'
}
check_storage() {
  command -v smartctl >/dev/null || die 'Install smartmontools before production installation/update.'
  local report
  report=$(mktemp)
  if ! smartctl -a -j /dev/nvme0 > "$report"; then rm -f -- "$report"; die 'NVMe SMART check failed. Inspect/replace storage.'; fi
  if ! /usr/local/bin/node -e 'const fs=require("fs");const s=JSON.parse(fs.readFileSync(process.argv[1]));const n=s.nvme_smart_health_information_log;if(s.smart_status?.passed!==true||!n||["critical_warning","available_spare","available_spare_threshold","media_errors"].some(k=>!Number.isFinite(n[k]))||n.critical_warning!==0||n.available_spare<n.available_spare_threshold||n.media_errors>0)process.exit(1)' "$report"; then
    rm -f -- "$report"; die 'Critical NVMe SMART warning: production installation/update blocked. Replace SSD.'
  fi
  rm -f -- "$report"
}
check_runtime() {
  [[ $(uname -s) == Linux && $(uname -m) == aarch64 ]] || die 'Production requires native Linux ARM64.'
  [[ $(/usr/local/bin/node -p 'process.versions.node') == 24.24.0 ]] || die 'Node 24.24.0 required.'
  [[ $(npm --version) == 11.21.3 ]] || die 'npm 11.21.3 required.'
}
lock_operations() { exec 9>/run/lock/svog-operations.lock; flock -n 9 || die 'Another operation is running.'; }
pause_service() {
  WAS_ACTIVE=0
  if systemctl is-active --quiet svog.service; then WAS_ACTIVE=1; fi
  systemctl stop svog.service
  ! systemctl is-active --quiet svog.service || die 'Application did not stop.'
  export SVOG_SERVICE_STOPPED=1
}
resume_service() { if [[ ${WAS_ACTIVE:-0} == 1 ]]; then systemctl start svog.service; fi; }
verify_bundle() {
  local bundle=$1
  [[ -d $bundle && ! -L $bundle && -d $bundle/reports && -f $bundle/SHA256SUMS && -f $bundle/metadata.json && -f $bundle/database/svog.db && -f $bundle/config/svog.env && -f $bundle/config/idempotency.key ]] || die 'Incomplete backup bundle (database/config/key/reports required).'
  [[ -z $(find "$bundle" -type l -print -quit) ]] || die 'Backup contains symlink.'
  /usr/local/bin/node -e 'const fs=require("fs");const l=fs.readFileSync(process.argv[1],"utf8").trim().split(/\r?\n/);if(!l.length||l.some(s=>!/^([a-f0-9]{64}) [ *](?:\.\/)?(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\r\n]+$/.test(s)))process.exit(1);const names=new Set(l.map(s=>s.slice(66).replace(/^\.\//,"")));if(["database/svog.db","metadata.json","config/svog.env","config/idempotency.key"].some(n=>!names.has(n))||JSON.parse(fs.readFileSync(process.argv[2],"utf8")).reportsIncluded!==true)process.exit(1)' "$bundle/SHA256SUMS" "$bundle/metadata.json" || die 'Unsafe or incomplete checksum manifest/report state.'
  (cd "$bundle" && sha256sum --strict -c SHA256SUMS >/dev/null) || die 'Checksum verification failed.'
  validate_idempotency_key "$bundle/config/idempotency.key"
  [[ $(sqlite3 -readonly "$bundle/database/svog.db" 'PRAGMA integrity_check;') == ok ]] || die 'Database integrity check failed.'
  [[ -z $(sqlite3 -readonly "$bundle/database/svog.db" 'PRAGMA foreign_key_check;') ]] || die 'Foreign-key violations.'
}
make_backup() {
  local target=$1
  [[ ! -e $target && $target == "$LOCAL_BACKUPS"/backup-* ]] || die 'Backup target must be new local backup directory.'
  app_cli backup --target "$target"
  verify_bundle "$target"
}
stage_release() {
  local repository=$1 reference=$2 commit staging
  [[ -d $repository/.git ]] || die 'Source must be a local Git checkout.'
  [[ $reference =~ ^[a-f0-9]{40}$ || $reference =~ ^refs/tags/[A-Za-z0-9._/-]+$ ]] || die 'Use a full commit SHA or explicit refs/tags/NAME.'
  commit=$(git -C "$repository" rev-parse --verify "$reference^{commit}")
  [[ $commit =~ ^[a-f0-9]{40}$ ]] || die 'Invalid resolved commit.'
  [[ ! -e $RELEASES/$commit ]] || die 'Release already exists; choose an unused release.'
  staging="$RELEASES/.staging-$$"
  install -d -o svog -g svog -m 0750 "$staging"
  git -C "$repository" archive "$commit" | tar -x -C "$staging"
  chown -R svog:svog "$staging"
  (cd "$staging" && runuser -u svog -- npm ci --include=dev && runuser -u svog -- npm run build)
  [[ -f $staging/apps/api/dist/main.js && -f $staging/apps/api/dist/cli.js && -f $staging/apps/web/dist/verein/browser/index.html ]] || die 'Incomplete release build.'
  printf '%s\n' "$commit" > "$staging/.release"
  chown -R root:svog "$staging"
  chmod -R g+rX,g-w,o-rwx "$staging"
  mv -T -- "$staging" "$RELEASES/$commit"
  NEW_RELEASE="$RELEASES/$commit"
}
activate_release() {
  local release=$1
  [[ $release =~ ^/opt/svog/releases/[a-f0-9]{40}$ && -f $release/.release ]] || die 'Invalid release path.'
  [[ ! -e $APP || -L $APP ]] || die '/opt/svog/app must be a release symlink; preserve existing directory manually.'
  ln -s "$release" /opt/svog/.app-next
  mv -Tf /opt/svog/.app-next "$APP"
}
probe_release() {
  # Loopback-only startup prevents clients writing against a schema being assessed.
  install -d -m 0755 /run/systemd/system/svog.service.d
  printf '[Service]\nEnvironmentFile=/run/svog-probe.env\n' > /run/systemd/system/svog.service.d/probe.conf
  printf 'SVOG_HOST=127.0.0.1\n' > /run/svog-probe.env
  systemctl daemon-reload
  systemctl start svog.service || return 1
  local i
  for i in {1..15}; do
    if /opt/svog/scripts/healthcheck.sh; then systemctl stop svog.service; return 0; fi
    sleep 1
  done
  systemctl stop svog.service
  return 1
}
remove_probe() {
  rm -f -- /run/systemd/system/svog.service.d/probe.conf /run/svog-probe.env
  systemctl daemon-reload
}
