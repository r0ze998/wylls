#!/bin/zsh
# mac-job: what launchd starts for one program of World 4 on a Mac (mac-jobs.mjs writes the jobs). It asks three things, then becomes the program:
#   1. did the world move to the server? (MOVED-TO-SERVER in the run directory) Then nothing starts here: two keepers must never run
#   2. does the program run already, started by hand? Then this one stays away
#   3. does everything it needs answer? It waits for that: after a restart the network and the herald come up later than this
#
#   mac-job.sh NAME RUN-DIR [--files N] [--unless TEXT]… [--wait URL]… -- PROGRAM ARG…
# Ends with 0 when it stays away: launchd then leaves it alone (KeepAlive.SuccessfulExit = false).
set -u
NAME=${1:?}; RUN=${2:?}; shift 2
unless=(); waits=(); files=
while (( $# )) && [[ $1 != -- ]]; do case $1 in --unless) unless+=("$2");; --wait) waits+=("$2");; --files) files=$2;; *) print -u2 "mac-job: unknown argument $1"; exit 0;; esac; shift 2; done
(( $# > 1 )) || { print -u2 "mac-job: no program"; exit 0; }
shift
say() { print -r -- "$(date '+%F %T %Z') $NAME: $1"; }
away() {
  [[ -e $RUN/MOVED-TO-SERVER ]] && { say "stays off: the world runs on the server ($RUN/MOVED-TO-SERVER)"; return 0; }
  local list line t
  list=$(${WYLLS_PS:-/bin/ps} -axo pid=,command=) && [[ -n $list ]] || { say "stays off: the running programs could not be listed"; return 0; }
  for line in ${(f)list}; do
    [[ ${${=line}[1]} == $$ ]] && continue
    # (a shell that was handed a text, `zsh -c '…'`, only talks about the program; what it starts has a line of its own)
    [[ $line =~ '^ *[0-9]+ ([^ ]*/)?-?(sh|bash|zsh|dash) -[a-z]*c' ]] && continue
    for t in $unless; do [[ $line == *$t* ]] && { say "stays off: it runs already (pid ${${=line}[1]})"; return 0; }; done
  done
  return 1
}
stays() {   # (asked again a few times: after a kill the old copy may need a moment to be gone, and nobody would start this one later)
  local i
  for i in 1 2 3 4; do away > /dev/null || return 1; (( i < 4 )) && sleep ${MAC_JOB_PAUSE:-5}; done
  away
}
stays && exit 0
for u in $waits; do
  n=0
  until /usr/bin/curl -s -o /dev/null --max-time 10 -- $u; do (( n++ % 60 )) || say "waits for ${u%%\?*}"; sleep ${MAC_JOB_PAUSE:-5}; done
done
stays && exit 0   # (minutes may have passed)
# launchd gives its jobs 256 open files: a herald with 200 visitors would refuse the next one. The numbers are the server units'
[[ -z $files ]] || ulimit -Sn $files || say "only $(ulimit -Sn) open files are allowed"
say "starts"
exec "$@"
