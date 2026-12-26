#!/usr/bin/env bash
# f7693ebb5 does not compile with its tests (beacon.rs:1883 asks an Option for `.ok()`); the check runs with that one word gone.
f=$1/crates/keeper/src/beacon.rs; n=$(grep -c 'm18")), two\.ok());' "$f")
[ "$n" = 0 ] && { echo "one word: nothing to do"; exit 0; }
[ "$n" = 1 ] || { echo "one word: $n places"; exit 1; }
sed -i.bak 's/m18")), two\.ok());/m18")), two);/' "$f" && rm "$f.bak" && echo "one word changed: beacon.rs: two.ok() -> two"
