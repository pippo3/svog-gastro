#!/usr/bin/env bash
source "$(dirname "$(readlink -f "$0")")/common.sh"
if "$(dirname "$(readlink -f "$0")")/check-storage.sh"; then exit 0; fi
printf 'SVOG: storage health check failed; stopping digital recording.\n' >&2
systemctl stop svog-gastro.service
exit 1
