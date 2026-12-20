#!/bin/sh
#
# focus-blocker privileged helper (macOS)
#
# This is the only part of focus-blocker that runs as root. It is installed
# owned by root:wheel at /Library/PrivilegedHelperTools/dev.focus-blocker.helper
# by "focus install", so code your user account can edit never runs as root.
#
# Usage (as root):
#   focus-helper block <end-epoch-seconds> <hostname>...
#   focus-helper unblock
#   focus-helper auto-unblock <end-epoch-seconds>   (run by launchd)
#
# Every argument is validated. Paths are fixed and never taken from the
# environment or the caller.

set -eu
umask 022
PATH=/usr/bin:/bin:/usr/sbin:/sbin
export PATH

HELPER_PATH=/Library/PrivilegedHelperTools/dev.focus-blocker.helper
HOSTS_FILE=/etc/hosts
LABEL=dev.focus-blocker.unblock
PLIST=/Library/LaunchDaemons/$LABEL.plist
BLOCK_START='# === FOCUS BLOCKER START ==='
BLOCK_END='# === FOCUS BLOCKER END ==='
REDIRECT_IP=127.0.0.1
MAX_HOSTS=1000
MAX_DURATION_SECONDS=$((7 * 24 * 60 * 60))
CHECK_INTERVAL_SECONDS=30

die() {
  echo "focus-helper: $*" >&2
  exit 1
}

require_root() {
  [ "$(id -u)" -eq 0 ] || die "must run as root"
}

# The case checks come first: grep matches line by line, so on its own it
# would accept a value with a newline in it.
is_epoch() {
  case "$1" in
    '' | *[!0-9]*) return 1 ;;
  esac
  printf '%s' "$1" | grep -Eqx '[0-9]{1,12}'
}

is_hostname() {
  case "$1" in
    '' | *[!a-z0-9.-]*) return 1 ;;
  esac
  [ "${#1}" -le 253 ] || return 1
  printf '%s' "$1" | grep -Eqx '([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?'
}

has_block() {
  grep -Fqx "$BLOCK_START" "$HOSTS_FILE" && grep -Fqx "$BLOCK_END" "$HOSTS_FILE"
}

# Rewrites the hosts file in place (keeping its owner and permissions)
# from a temporary file built by the function named in $1.
rewrite_hosts() {
  tmp=$(mktemp /tmp/focus-hosts.XXXXXX)
  if ! "$@" > "$tmp"; then
    rm -f "$tmp"
    die "could not build new hosts file"
  fi
  cat "$tmp" > "$HOSTS_FILE"
  rm -f "$tmp"
}

hosts_without_block() {
  if has_block; then
    sed "/^$BLOCK_START\$/,/^$BLOCK_END\$/d" "$HOSTS_FILE"
  else
    cat "$HOSTS_FILE"
  fi
}

hosts_with_block() {
  hosts_without_block
  echo "$BLOCK_START"
  for host in "$@"; do
    echo "$REDIRECT_IP $host"
  done
  echo "$BLOCK_END"
}

flush_dns() {
  dscacheutil -flushcache 2>/dev/null || true
  killall -HUP mDNSResponder 2>/dev/null || true
}

remove_job() {
  rm -f "$PLIST"
  # Last step: when launchd runs this script, bootout stops it.
  launchctl bootout "system/$LABEL" 2>/dev/null || true
}

install_job() {
  end=$1
  launchctl bootout "system/$LABEL" 2>/dev/null || true
  cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>$HELPER_PATH</string>
    <string>auto-unblock</string>
    <string>$end</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StartInterval</key>
  <integer>$CHECK_INTERVAL_SECONDS</integer>
</dict>
</plist>
EOF
  chown root:wheel "$PLIST"
  chmod 644 "$PLIST"
  launchctl bootstrap system "$PLIST"
}

do_unblock() {
  if has_block; then
    rewrite_hosts hosts_without_block
    flush_dns
  fi
  remove_job
}

cmd_block() {
  [ "$#" -ge 2 ] || die "usage: block <end-epoch> <hostname>..."
  end=$1
  shift
  is_epoch "$end" || die "invalid end time"
  now=$(date +%s)
  [ "$end" -gt "$now" ] || die "end time is in the past"
  [ "$((end - now))" -le "$MAX_DURATION_SECONDS" ] || die "duration is longer than 7 days"
  [ "$#" -le "$MAX_HOSTS" ] || die "too many hostnames"
  for host in "$@"; do
    is_hostname "$host" || die "invalid hostname: $host"
  done

  rewrite_hosts hosts_with_block "$@"
  flush_dns
  install_job "$end"
}

cmd_auto_unblock() {
  [ "$#" -eq 1 ] || die "usage: auto-unblock <end-epoch>"
  is_epoch "$1" || die "invalid end time"
  # Unblock once time is up, or tidy up if the block was already removed.
  if [ "$(date +%s)" -ge "$1" ] || ! has_block; then
    do_unblock
  fi
}

require_root
[ "$#" -ge 1 ] || die "usage: block | unblock | auto-unblock"
command=$1
shift
case "$command" in
  block) cmd_block "$@" ;;
  unblock) [ "$#" -eq 0 ] || die "unblock takes no arguments"; do_unblock ;;
  auto-unblock) cmd_auto_unblock "$@" ;;
  *) die "unknown command: $command" ;;
esac
