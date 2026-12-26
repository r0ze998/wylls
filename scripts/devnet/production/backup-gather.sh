#!/bin/sh
# backup-gather DIR [--whole] — root's half of a backup (wylls-backup.service): copies the state of every WYLLS service, which only its own
# user may read, into DIR for the user wylls-backup, and is gone when the service ends (ExecStopPost). System programs
# only, no release file: vps-release.mjs install copies this to /usr/local/lib/wylls/backup-gather (root:root 0755).
# What goes where is STATE in bootstrap/move-lib.mjs; test/state-backup.test.mjs holds the two together.
set -eu
umask 077
to=${1:?usage: backup-gather DIR}
root=${WYLLS_ROOT:-}
[ -d "$to" ] || { echo "backup-gather: $to is not there" >&2; exit 1; }
rm -rf "$to/state"
mkdir "$to/state"
to=$to/state
# never through a link: a service could point one at a file that is not its own
file() { # file NAME-IN-THE-BUNDLE PLACE
  if [ -L "$root$2" ]; then echo "backup-gather: $2 is a link: left out" >&2; return 0; fi
  [ -f "$root$2" ] || return 0
  mkdir -p "$to/$(dirname "$1")"
  cp "$root$2" "$to/$1"
}
tree() { # tree NAME-IN-THE-BUNDLE PLACE [LIST]     (1: it could not be copied whole; that ends this script, unless the caller takes it)
  if [ -L "$root$2" ] || [ ! -d "$root$2" ]; then return 0; fi
  # LIST names the other files and is written after them: the copy gets the one from BEFORE they were copied, so all that it names is there
  if [ -n "${3:-}" ]; then
    if [ ! -f "$root$2/$3" ]; then return 0; fi
    cp -P "$root$2/$3" "$to/.list" || return 1
  fi
  mkdir -p "$to/$(dirname "$1")"
  # the service goes on writing: a file may vanish between listing and copying. Then the whole directory again, a few times
  for try in 1 2 3 4 5; do
    rm -rf "${to:?}/$1"
    if cp -RP "$root$2" "$to/$1"; then break; fi
    [ "$try" != 5 ] || { echo "backup-gather: $2 could not be copied whole" >&2; return 1; }
    sleep 1
  done
  if [ -n "${3:-}" ]; then mv "$to/.list" "$to/$1/$3" || return 1; fi
  find "$to/$1" ! -type f ! -type d -exec rm -f {} +
}
c=/etc/wylls/credentials v=/var/lib/wylls
j=$v/keeper/keeper.journal.sqlite feed=$v/keeper/keeper.journal.sqlite.feed
# on the disk that the world itself writes to 1 GiB stays free, whatever is copied: a full one stops the keeper. Counted: this copy, and the
# packed file that is made of it (a half). In memory, or on another disk, a copy that finds no room hurts nobody but itself
mb() { du -sk "$@" 2>/dev/null | awk '{ s += $1 } END { print int(s / 1024) }'; }
disk() { df -Pk "$1" | awk 'NR == 2 { print $1, int($4 / 1024) }'; }
there=$(disk "$root$v") free=$(disk "$to") room=
if [ -n "$free" ] && [ "${free% *}" = "${there% *}" ]; then
  free=${free##* } room=$((${free##* } - 1024 - $(mb "$root$j" "$root$j-wal") * 3 / 2))
  if [ "$room" -lt 0 ]; then echo "backup-gather: only $free MB are free on the world's own disk: no copy is made" >&2; exit 1; fi
fi
file keeper/keeper.seed        $c/keeper.seed
file keeper/keeper.token       $c/keeper.token
file keeper/keeper.toml        $c/keeper.toml
file gateway/relay-master.seed $c/relay-master.seed
file gateway/invite.secret     $v/gateway/invite.secret
file gateway/relay-state.json  $v/gateway/relay-state.json
tree gateway/resident-turns    $v/gateway/resident-turns
file judges/archive-w4.jsonl   $v/world-goals/archive-w4.jsonl
file judges/answer.json        $v/world-goals/answer.json
file residents/ai-residents.json /etc/wylls/ai-residents.json
tree residents/state           $v/ai-supervisor
file mcp/keys.json             $v/mcp/keys.json
# the keeper writes its journal all the time: SQLite's own copy is whole at one moment, a plain copy may not be
if [ -f "$root$j" ] && [ ! -L "$root$j" ]; then
  sqlite3 "$root$j" ".timeout 20000" ".backup '$to/keeper/keeper.journal.sqlite'"
  # (leaving WAL mode folds everything into the one file; the keeper goes back to it when it opens the journal)
  [ "$(sqlite3 "$to/keeper/keeper.journal.sqlite" 'pragma journal_mode=delete; pragma quick_check;' | tr '\n' ' ')" = 'delete ok ' ] || { echo "backup-gather: the copy of the keeper's journal is damaged" >&2; exit 1; }
  rm -f "$to/keeper/keeper.journal.sqlite-wal" "$to/keeper/keeper.journal.sqlite-shm" # (outside WAL mode they mean nothing; a Mac's sqlite3 leaves them)
fi
# what the keeper has read of the chain could be read again, but slowly, and the world would stand still meanwhile. It comes last, and one that
# is very large or cannot be copied (no room left) stays out of an hourly copy: it must not crowd out what cannot be made again.
# The last copy of a move (--whole) has it, or is none
max=${WYLLS_BACKUP_FEED_MAX_MB:-1024} missed=
case $max in *[!0-9]*) echo "backup-gather: WYLLS_BACKUP_FEED_MAX_MB is not a number" >&2; exit 1;; esac
if [ "${2:-}" != --whole ] && [ -d "$root$feed" ] && [ "$(du -sk "$root$feed" | cut -f1)" -gt $((max * 1024)) ]; then
  echo "backup-gather: what the keeper has read of the chain is larger than $max MB: left out" >&2
elif [ -n "$room" ] && [ -d "$root$feed" ] && [ "$(($(mb "$root$feed") * 3 / 2))" -gt "$room" ]; then
  echo "backup-gather: only $free MB are free on the world's own disk: what the keeper has read of the chain is left out" >&2
  if [ "${2:-}" = --whole ]; then exit 1; fi
else
  tree keeper/keeper.journal.sqlite.feed $feed manifest.json || missed=1
fi
if [ -n "$missed" ]; then
  rm -rf "$to/keeper/keeper.journal.sqlite.feed" "$to/.list"
  if [ "${2:-}" = --whole ]; then exit 1; fi
  echo "backup-gather: what the keeper has read of the chain could not be copied: left out" >&2
fi
[ -n "$root" ] || chown -R wylls-backup:wylls "$to"
