// Preloaded into what asks an RPC (world-move.mjs, the judges, the watch): the two made-up addresses lead to the made-up chain on this machine (world.mjs).
// They are https addresses, and a server for https would need a key: so the question is answered here, before it becomes one.
const real = globalThis.fetch;
globalThis.fetch = (u, o) => {
  const x = new URL(typeof u === 'string' ? u : u.url ?? u);
  return /^(rpc2?\.trial|[ab]\.rpc\.rehearsal)\.invalid$/.test(x.hostname) ? real(`http://127.0.0.1:${process.env.TRIAL_CHAIN_PORT ?? 8899}${x.pathname}`, o) : real(u, o);
};
