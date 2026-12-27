// Preloaded into every Node program of the rehearsal (rehearse.mjs): it keeps them inside the made-up machine.
//   - the world's ports (411xx, 412xx) are moved by WYLLS_REHEARSAL_SHIFT, so that nothing of a real world is ever met;
//   - the made-up RPC host leads to the made-up chain; every other address that is not this machine is refused;
//   - when the rehearsal ends, however it ends, they end too.
import net from 'node:net';
import dns from 'node:dns';
const SHIFT = Number(process.env.WYLLS_REHEARSAL_SHIFT), RPC = Number(process.env.WYLLS_REHEARSAL_RPC_PORT), OWNER = Number(process.env.WYLLS_REHEARSAL_OWNER);
if (!(SHIFT > 0 && RPC > 0 && OWNER > 0)) throw new Error('rehearsal/inside.mjs is only for rehearse.mjs');
const moved = (p) => (/^41[12]\d\d$/.test(String(p)) ? Number(p) + SHIFT : p);
const here = (h) => h === undefined || h === null || h === '' || /^(127\.\d+\.\d+\.\d+|localhost|::1|::ffff:127\.\d+\.\d+\.\d+)$/.test(h);
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function rehearsed(...args) {
  const o = Array.isArray(args[0]) ? args[0][0] : args[0]; // (net.connect hands over its normalized list)
  if (o && typeof o === 'object' && !o.path) {
    if (!here(o.host)) { process.nextTick(() => this.destroy(Object.assign(new Error(`the rehearsal has no network: ${o.host}`), { code: 'ENOTFOUND' }))); return this; }
    o.port = moved(o.port);
  } else if (typeof o === 'number' || /^\d+$/.test(String(o))) { if (typeof args[1] === 'string' && !here(args[1])) throw new Error('the rehearsal has no network'); args[0] = moved(o); }
  return connect.apply(this, args);
};
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function rehearsed(...args) {
  if (args[0] && typeof args[0] === 'object') { if (!here(args[0].host)) throw new Error('the rehearsal listens on loopback only'); args[0] = { ...args[0], port: moved(args[0].port) }; } else args[0] = moved(args[0]);
  return listen.apply(this, args);
};
const refused = (host) => Object.assign(new Error(`the rehearsal has no network: ${host}`), { code: 'ENOTFOUND' });
const lookup = dns.lookup;
dns.lookup = (host, o, cb) => (here(host) ? lookup(host, o, cb) : process.nextTick(typeof o === 'function' ? o : cb, refused(host)));
const fetch0 = globalThis.fetch;
globalThis.fetch = (url, o) => { const u = new URL(typeof url === 'string' ? url : url.url ?? url); return u.hostname.endsWith('rpc.rehearsal.invalid') ? fetch0(`http://127.0.0.1:${RPC}${u.pathname}`, o) : fetch0(url, o); };
setInterval(() => { try { process.kill(OWNER, 0); } catch { process.exit(99); } }, 1000).unref();
