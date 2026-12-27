// args-from-env: a value with a key in it, handed to a program without standing on its command line. Every account on a machine may read the
// command lines there (`ps`, `systemctl status`), and the journal keeps one beside every line that a service writes: an RPC's address, which
// holds the provider's key, would lie there for 30 days, and in every text that somebody copies out of it to ask for help. So a unit says
// where the value is, not what it is:
//   node --import /opt/wylls/current/src/scripts/devnet/production/args-from-env.mjs PROGRAM --rpc env:WYLLS_RPC_PRIMARY
// and this puts it in its place inside the program, before the program looks. (systemd reads rpc.env as root; a program's environment can be
// read by root and by its own user only.) A name that is not set becomes an empty word, as systemd's ${NAME} does. unit-lint.mjs, rule S8.
export const fromEnv = (argv, env) => argv.map((w) => { const name = /^env:([A-Z][A-Z0-9_]*)$/.exec(w)?.[1]; return name ? env[name] ?? '' : w; });

process.argv = fromEnv(process.argv, process.env);
