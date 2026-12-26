#!/bin/zsh
# mac-job: what launchd starts for one program of World 4 on a Mac (mac-jobs.mjs writes the jobs). It asks four things, then becomes the program:
#   1. did the world move to the server? (MOVED-TO-SERVER in the run directory) Then nothing starts here: two keepers must never run.
#      A first line `packing PID FILE` in it: the last copy is being made (state-backup.mjs pack --last). That one gone and FILE not
#      there: it was cut off, nothing has moved, and the world goes on here
#   2. does the program run already, started by hand? Then this one stays away. (Who only reads or edits its loop file runs nothing: VIEWERS)
#   3. (the keeper) is FILE the right one? Not without the words TEXT in it: the keeper from before the repair must not start again
#   4. does everything it needs answer? It waits for that: after a restart the network and the herald come up later than this
#
#   mac-job.sh NAME RUN-DIR [--files N] [--unless TEXT]… [--again] [--knows FILE TEXT] [--wait URL]… -- PROGRAM ARG…
# Ends with 0 when it stays away: launchd then leaves it alone (KeepAlive.SuccessfulExit = false).
# --again (the keeper): PROGRAM is a loop that gives up. This one does not: it asks all four again and starts it anew, after 1, 2, 4 and from
# then on every 5 minutes. And while one runs that was started by hand, it waits beside it and takes over when that one ends.
set -u
NAME=${1:?}; RUN=${2:?}; shift 2
MARK=$RUN/MOVED-TO-SERVER
unless=(); waits=(); files= program= knows= again= why= beside=
pauses=(${=MAC_JOB_AGAIN:-60 120 240 300})
VIEWERS='bat|cat|code|diff|ed|emacs|git|grep|head|less|man|more|nano|nvim|open|rg|sed|shellcheck|tail|vi|view|vim|vimdiff|wc' # (the list of bootstrap/move-lib.mjs)
while (( $# )) && [[ $1 != -- ]]; do case $1 in --again) again=1; shift; continue;; --unless) unless+=("$2");; --wait) waits+=("$2");; --files) files=$2;; --knows) program=$2; knows=${3:?}; shift;; *) print -u2 "mac-job: unknown argument $1"; exit 0;; esac; shift 2; done
(( $# > 1 )) || { print -u2 "mac-job: no program"; exit 0; }
shift
say() { print -r -- "$(date '+%F %T %Z') $NAME: $1"; }
# Must it stay away? $why = the reason; $beside = it is only that the program runs already
away() {
  local list line t first= pid
  beside=
  list=$(${WYLLS_PS:-/bin/ps} -axo pid=,command=) && [[ -n $list ]] || { why="the running programs could not be listed"; return 0; }
  if [[ -e $MARK ]]; then
    first=${"$(<$MARK)"%%$'\n'*}
    if [[ $first =~ '^packing ([0-9]+) (.+)$' ]] && [[ ! -e $match[2] ]]; then
      pid=$match[1]
      for line in ${(f)list}; do [[ ${${=line}[1]} == $pid && $line == *state-backup* ]] && { why="the last copy for the server is being made (pid $pid)"; return 0; }; done
    else
      # (made, and cut off before the mark said so: it says so from now on, also when FILE is carried away)
      [[ $first == 'packing '* ]] && print -r -- "a last copy was taken: ${first#packing * }. Nothing of this world may start here; state-backup.mjs lay takes this file away" > $MARK
      why="the world runs on the server ($MARK)"; return 0
    fi
  fi
  for line in ${(f)list}; do
    [[ ${${=line}[1]} == $$ ]] && continue
    # (a shell that was handed a text, `zsh -c '…'`, only talks about the program; what it starts has a line of its own)
    [[ $line =~ '^ *[0-9]+ ([^ ]*/)?-?(sh|bash|zsh|dash) -[a-z]*c' || $line =~ "^ *[0-9]+ ([^ ]*/)?($VIEWERS) " ]] && continue
    for t in $unless; do [[ $line == *$t* ]] && { why="it runs already (pid ${${=line}[1]})" beside=1; return 0; }; done
  done
  [[ -n $knows ]] || return 1
  LC_ALL=C /usr/bin/grep -aqF -e "$knows" -- "$program" 2>/dev/null && return 1
  if [[ -e $program ]]; then why="$program is an older one, from before the repair. Once the right one lies there, start this job again"; else why="$program is not there"; fi
  return 0
}
stays() {   # (asked again a few times: after a kill the old copy may need a moment to be gone, and nobody would start this one later)
  local i
  for i in 1 2 3 4; do away || return 1; (( i < 4 )) && sleep ${MAC_JOB_PAUSE:-5}; done
  away
}
answered() {
  local u n
  for u in $waits; do
    n=0
    until /usr/bin/curl -s -o /dev/null --max-time 10 -- $u; do (( n++ % 60 )) || say "waits for ${u%%\?*}"; sleep ${MAC_JOB_PAUSE:-5}; done
  done
}
typeset -F SECONDS
tries=0 looks=0
while true; do
  if stays || { answered; stays; }; then   # (minutes may have passed)
    [[ -n $again && -n $beside ]] || { say "stays off: $why"; exit 0; }
    (( looks++ % 60 )) || say "waits beside the other one: $why. When that one ends, it is started here"
    sleep $pauses[1]; continue
  fi
  looks=0
  # launchd gives its jobs 256 open files: a herald with 200 visitors would refuse the next one. The numbers are the server units'
  [[ -z $files ]] || ulimit -Sn $files || say "only $(ulimit -Sn) open files are allowed"
  [[ -e $MARK ]] && say "a last copy for the server was cut off before it was whole, so nothing has moved: the world goes on here (you may delete $MARK)"
  say "starts"
  [[ -n $again ]] || exec "$@"
  began=$SECONDS; "$@"; code=$?
  # (half an hour was a good run: the next pause is the shortest again)
  (( SECONDS - began < 6 * pauses[-1] )) || tries=0
  (( tries < $#pauses )) && (( ++tries ))
  say "it ended with $code. It is started again in $pauses[tries] s"
  sleep $pauses[tries]
done
