#!/bin/zsh
# mac-tunnel: the public address of a world on a Mac, through a Cloudflare quick tunnel (no account). A quick tunnel gets a NEW name at
# every start, and the herald answers only for the name it was given: this writes the name into public-host and starts the herald again.
# Whoever had the old link has a dead one. A fixed name needs a domain and a named tunnel; then this script is not used.
#   mac-tunnel.sh RUN-DIR PORT HERALD-JOB [CLOUDFLARED]
set -u
RUN=${1:?} PORT=${2:?} HERALD=${3:?} CF=${4:-/opt/homebrew/bin/cloudflared}
name=
$CF tunnel --no-autoupdate --url http://127.0.0.1:$PORT 2>&1 | while IFS= read -r line; do
  print -r -- "$line"
  # (its own error lines name api.trycloudflare.com)
  [[ -z $name && $line =~ 'https://([a-z0-9-]+\.trycloudflare\.com)' && $match[1] != api.* ]] || continue
  name=$match[1]
  [[ -f $RUN/public-host && $(<$RUN/public-host) == $name ]] && continue
  print -r -- $name > $RUN/public-host.new && mv $RUN/public-host.new $RUN/public-host || { print "mac-tunnel: public-host was NOT written"; continue; }
  print "mac-tunnel: the public address is now https://$name/ ; the herald starts again with it"
  ${WYLLS_LAUNCHCTL:-/bin/launchctl} kickstart -k gui/$UID/$HERALD || print "mac-tunnel: the herald was NOT started again: do it by hand"
done
exit 1   # (it ended: launchd starts the next one)
