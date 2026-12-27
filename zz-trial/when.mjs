// when does the server close a connection that was answered early? (each case on its own server)
import http from 'node:http'; import net from 'node:net';
const head = n => `POST /nowhere HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: ${n}\r\n\r\n`, sleep = ms => new Promise(d => setTimeout(d, ms));
async function one({ still, keep, parts, pause }) {
  const s = http.createServer({ connectionsCheckingInterval: 1000, ...(keep ? { keepAliveTimeout: keep } : {}) }, (req, res) => { res.writeHead(404).end('no'); req.on('data', () => {}); }); if (still) s.setTimeout(still);
  await new Promise(d => s.listen(0, '127.0.0.1', d)); const c = net.connect(s.address().port, '127.0.0.1'); let last = 0; c.on('error', () => {}); c.on('data', () => {}); const shut = new Promise(d => c.on('close', () => d(Date.now() - last)));
  await new Promise(d => c.on('connect', d)); for (const p of parts) { c.write(p); last = Date.now(); await sleep(pause); }
  const r = await Promise.race([shut, sleep(9000).then(() => 'open after 9 s')]); c.destroy(); s.closeAllConnections(); s.close(); return r;
}
const cases = []; for (const still of [0, 700]) for (const keep of [0, 1000, 6000]) for (const [name, parts, pause] of [['atOnce', [head(5) + 'hello'], 0], ['after', [head(5), 'hello'], 100]]) cases.push({ still, keep, name, parts, pause });
const got = await Promise.all(cases.map(one)); { const s = http.createServer(); console.log(process.version, "keepAliveTimeout", s.keepAliveTimeout, "buffer", s.keepAliveTimeoutBuffer); } cases.forEach((c, i) => console.log(`  repair ${c.still ? 'in ' : 'out'} keepAlive ${c.keep || 'default'} ${c.name}: ${got[i]}`));
