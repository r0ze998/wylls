// A fresh Ubuntu server as one directory, and its system's commands as stand-ins that write down what they were asked. Used by rehearse.mjs
// (the whole move) and test/harden.test.mjs (harden.sh alone). Nothing of this machine is changed; no key is made or read.
import fs from 'node:fs';
import path from 'node:path';

/** The files of a server on its first day, below `root`. */
export function freshRoot(root) {
  const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
  put('etc/os-release', 'ID=ubuntu\nVERSION_ID="24.04"\n'); put('root/.ssh/authorized_keys', 'made up\n'); put('etc/nginx/nginx.conf', 'user www-data;\nevents {\n\tworker_connections 768;\n}\n'); put('etc/nginx/sites-enabled/default', 'server {}\n'); put('etc/ssh/sshd_config.d/50-cloud-init.conf', 'PasswordAuthentication yes\n');
}

/**
 * The stand-ins in `bin` (put it first on PATH); what they remember lies in `dir`: packages, users, the firewall's rules, `asked` = every call.
 * A call written into the file `dir`/cut ends the script that makes it, with kill -9 and before it is obeyed: that is how a run is cut off.
 * While `dir`/full is there nothing is written down (for a run in which no program can write a byte).
 * → {fake(name, body), asked, forget()}: one more stand-in, the list of calls, and everything as on the first day.
 */
export function fakeSystem({ bin, dir }) {
  const T = dir, asked = path.join(T, 'asked');
  const fake = (n, body) => fs.writeFileSync(path.join(bin, n), `#!/bin/bash\n[ -e "${T}/full" ] || echo "${n} $*" >> "${asked}"\nif [ -e "${T}/cut" ] && [ "$(< "${T}/cut")" = "${n} $*" ]; then rm "${T}/cut"; kill -9 $PPID; exit 1; fi\n${body}\n`, { mode: 0o755 });
  fake('uname', 'if [ "$1" = -m ]; then echo x86_64; else /usr/bin/uname "$@"; fi'); fake('dpkg', `test -e "${T}/pkg-$2"`); fake('apt-get', `for p in "$@"; do touch "${T}/pkg-$p" 2>/dev/null; done; true`);
  fake('ufw', `case "$1" in status) if [ -e "${T}/ufw" ]; then echo "Status: active"; else echo "Status: inactive"; fi ;; --force) touch "${T}/ufw" ;; show) cat "${T}/ufw-rules" 2>/dev/null ;; allow) echo "ufw $*" >> "${T}/ufw-rules" ;; esac`);
  fake('getent', `test -e "${T}/group-$2"`); fake('groupadd', `touch "${T}/group-\${@: -1}"`); fake('id', `test -e "${T}/user-\${@: -1}"`); fake('useradd', `touch "${T}/user-\${@: -1}"`);
  fake('install', 'a=(); m=755; while [ $# -gt 0 ]; do case "$1" in -d) shift ;; -o|-g) shift 2 ;; -m) m=$2; shift 2 ;; *) a+=("$1"); shift ;; esac; done; mkdir -p "${a[@]}"; chmod "$m" "${a[@]}"');
  fake('ssh-keygen', 'true'); fake('sshd', `[ "$1" = -T ] || exit 0; echo "port 22"; echo "passwordauthentication $(cat "$WYLLS_ROOT"/etc/ssh/sshd_config.d/*.conf | awk '$1=="PasswordAuthentication"{print $2; exit}')"`);
  for (const n of ['timedatectl', 'nginx', 'systemctl', 'sysctl']) fake(n, 'true');
  return { fake, asked, forget: () => { for (const f of fs.readdirSync(T)) if (/^(pkg-|group-|user-|ufw$|ufw-rules$|cut$|full$)/.test(f)) fs.rmSync(path.join(T, f)); } };
}
