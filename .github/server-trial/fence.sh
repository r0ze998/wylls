#!/bin/bash
# fence.sh : from here on the users of the game's services reach this machine only
echo '127.0.0.1 api.devnet.solana.com' | sudo tee -a /etc/hosts > /dev/null   # (what the watch asks when its own address does not answer: here nobody does)
for u in $(getent passwd | awk -F: '/^wylls/ {print $1}'); do for t in iptables ip6tables; do sudo $t -I OUTPUT -m owner --uid-owner "$u" ! -o lo -j REJECT || exit 1; done; echo "fenced: $u"; done
if sudo -u wylls-status curl -sS -m 8 -o /dev/null https://nodejs.org/; then echo "BAD a service reaches the internet"; exit 1; else echo "ok  no service reaches the internet"; fi
