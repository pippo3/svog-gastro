#!/usr/bin/env bash
# Installiert ausschließlich die Laufzeit- und Buildvoraussetzungen auf dem freigegebenen SD-Host.
set -Eeuo pipefail
umask 077

[[ $(id -u) == 0 ]] || { echo 'Run with sudo.' >&2; exit 1; }
[[ $(uname -s) == Linux && $(uname -m) == aarch64 ]] || { echo 'Linux ARM64 required.' >&2; exit 1; }
[[ $# == 1 && $1 =~ ^[a-f0-9-]{36}$ ]] || { echo 'Usage: bootstrap-host.sh EXPECTED_ROOT_UUID' >&2; exit 1; }
[[ $(findmnt -rn -M / -o UUID) == "$1" && $(findmnt -rn -M / -o FSTYPE) == ext4 ]] || { echo 'Unexpected root filesystem.' >&2; exit 1; }
root_options=,$(findmnt -rn -M / -o OPTIONS),
[[ $root_options == *,rw,* && $root_options != *,ro,* && $root_options != *,emergency_ro,* ]] || { echo 'Root filesystem is not writable.' >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install --yes --no-install-recommends ca-certificates curl xz-utils git sqlite3 python3 build-essential

node_version=24.24.0
if [[ -x /usr/local/bin/node ]]; then
  [[ $(/usr/local/bin/node --version) == v$node_version ]] || { echo 'Unexpected existing Node installation.' >&2; exit 1; }
else
  staging=$(mktemp -d /var/tmp/svog-node.XXXXXX)
  trap 'rm -rf -- "$staging"' EXIT
  archive=node-v$node_version-linux-arm64.tar.xz
  (
    cd "$staging"
    curl --fail --location --show-error --retry 3 --proto '=https' --tlsv1.2 --output "$archive" "https://nodejs.org/dist/v$node_version/$archive"
    curl --fail --location --show-error --retry 3 --proto '=https' --tlsv1.2 --output SHASUMS256.txt "https://nodejs.org/dist/v$node_version/SHASUMS256.txt"
    grep "  $archive\$" SHASUMS256.txt | sha256sum --check --status
    tar -xJf "$archive" --strip-components=1 -C /usr/local
  )
fi
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Öffentliche Programmdateien müssen auch für den unprivilegierten Buildbenutzer lesbar sein.
(umask 022; npm install --global npm@11.21.3)
chmod -R go+rX /usr/local/lib/node_modules/npm
[[ $(node --version) == v24.24.0 && $(npm --version) == 11.21.3 ]] || exit 1

if ! id svog >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/svog-gastro --create-home --shell /usr/sbin/nologin svog
fi
install -d -o root -g svog -m 0750 /opt/svog-gastro /etc/svog-gastro
install -d -o svog -g svog -m 0750 /var/lib/svog-gastro /var/backups/svog-gastro
install -d -o root -g root -m 0755 /etc/systemd/journald.conf.d
printf '%s\n' '[Journal]' 'Storage=persistent' 'SystemMaxUse=64M' 'RuntimeMaxUse=32M' 'MaxRetentionSec=7day' > /etc/systemd/journald.conf.d/60-svog-gastro.conf
chmod 0644 /etc/systemd/journald.conf.d/60-svog-gastro.conf
systemctl restart systemd-journald.service
node --version
npm --version
git --version
sqlite3 --version
echo SVOG_HOST_BOOTSTRAP_OK
