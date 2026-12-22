#!/bin/sh
# Prepare the persistent host directory used by the production Compose bind mount.
set -eu

store_parent=/volume1
store_root=$store_parent/tdk-pos-api-secrets

fail() { printf 'API secret store setup failed: %s\n' "$*" >&2; exit 1; }

ensure_private_directory() {
  directory=$1
  owner=$2

  [ ! -L "$directory" ] || fail "symbolic link at $directory"
  if [ ! -e "$directory" ]; then
    if mkdir -m 700 "$directory"; then
      chown "$owner" "$directory" || fail "could not set ownership of new directory $directory"
    else
      [ -d "$directory" ] || fail "could not create $directory"
    fi
  fi
  [ ! -L "$directory" ] && [ -d "$directory" ] || fail "unsafe directory at $directory"
  metadata=$(stat -c '%u:%g:%a' "$directory") || fail "could not inspect $directory"
  [ "$metadata" = "$owner:700" ] || fail "expected owner $owner and mode 700 at $directory (found $metadata)"
}

umask 077
ensure_private_directory "$store_root" 0:0
ensure_private_directory "$store_root/production" 1000:1000
printf 'Production API secret directory ready: %s\n' "$store_root/production"
