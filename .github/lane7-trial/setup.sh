#!/bin/bash
# setup.sh <page> [browser…]   puts the page under test into the checkout, the tools into $RUNNER_TEMP/trial, and installs what the checks need
#   b = this branch;  a = r0ze998/wylls#1022;  main = main's page with this branch's screen checks;  mainall = main as it is
set -euo pipefail
MAIN=$(cat .github/lane7-trial/main.sha); A=580025e3ae61064743160afa9a37e402f1070232; page=$1; shift
cp -R .github/lane7-trial "$RUNNER_TEMP/trial"
case $page in
  b) ;;
  a) git fetch -q --depth=1 origin $A; git checkout -q --force --detach $A ;;
  mainall) git fetch -q --depth=1 origin $MAIN; git checkout -q --force --detach $MAIN ;;
  main) git fetch -q --depth=1 origin $MAIN
    git diff --name-only --diff-filter=A $MAIN HEAD -- permutation-server/web | while read -r f; do rm "$f"; echo "taken out: $f"; done
    git diff --name-only --diff-filter=DM $MAIN HEAD -- permutation-server/web | xargs -r git checkout -q $MAIN --
    git diff --stat $MAIN -- permutation-server/web | tail -1; [ -z "$(git diff --name-only $MAIN -- permutation-server/web)" ] ;;
  *) exit 64 ;;
esac
git log --oneline -1
[ $# -gt 0 ] || exit 0
# the fonts of an Android phone: Roboto, and Noto CJK for Japanese
sudo apt-get update -qq; sudo apt-get install -y -qq fonts-roboto fonts-noto-cjk fonts-noto-core > /dev/null
mkdir -p ~/.config/fontconfig; cat > ~/.config/fontconfig/fonts.conf <<'F'
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>
<match target="pattern"><test name="family"><string>system-ui</string></test><edit name="family" mode="prepend" binding="same"><string>Roboto</string><string>Noto Sans CJK JP</string></edit></match>
<match target="pattern"><test name="family"><string>sans-serif</string></test><edit name="family" mode="prepend" binding="same"><string>Roboto</string><string>Noto Sans CJK JP</string></edit></match>
<match target="pattern"><test name="family"><string>serif</string></test><edit name="family" mode="prepend" binding="same"><string>Noto Serif</string><string>Noto Serif CJK JP</string></edit></match>
</fontconfig>
F
fc-cache -f; for f in system-ui sans-serif serif 'system-ui:lang=ja'; do echo "$f = $(fc-match "$f")"; done
echo "127.0.0.1 wylls.localhost" | sudo tee -a /etc/hosts > /dev/null
cd permutation-gateway/screens; npm ci --ignore-scripts --no-audit --no-fund > /dev/null; npx playwright-core install --with-deps "$@" 2>&1 | tail -3
