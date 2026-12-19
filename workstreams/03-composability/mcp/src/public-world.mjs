// (finish-428, Q-RECS-7 (1)+(2), r0ze 2026-12-02 omakase) What the PUBLIC server takes from the world's record at start
// (`/h/season`: programId, seasonAddress, cluster — the herald's views.rs):
//   (2) a world that is not local (keyRequiresLabels: devnet first) needs `kind` and `operator` on every key — a key
//       without both is refused (`invalid_token`); a world not read counts as not local (fail closed);
//   (1) the audit's salt fixed per world: `<audit>.salt.<program>.<world record>` (0600, audit.mjs worldSaltFile), unless a
//       salt is configured; a world not read → per process, as before.
import { keyRequiresLabels, unlabelledKeys } from './api-keys.mjs';
import { worldSaltFile, loadWorldSalt } from './audit.mjs';

/** `reader`: PublicReader (its pin()); `keys`: KeyRing | null; `auditFile` / `auditSalt` from public-settings.
 *  → `{world, auditSalt, saltSaid, labels}` (the keys' `requireLabels` set in place). Never throws. */
export async function applyWorldRecord({ reader, keys = null, auditFile = null, auditSalt = null, log = () => {}, timeoutMs = 10_000 }) {
  let world = null, timer = null;
  try {
    // (a herald that never answers does not hold the start: after timeoutMs the world counts as not read)
    const r = await Promise.race([reader.pin(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), timeoutMs); })]);
    world = { programId: String(r?.record?.programId ?? ''), address: String(r?.record?.seasonAddress ?? ''), cluster: String(r?.record?.cluster ?? '') };
  } catch { world = null; } finally { clearTimeout(timer); }
  let labels = null;
  if (keys) {
    keys.requireLabels = keyRequiresLabels(world?.cluster);
    labels = keys.requireLabels;
    if (labels) {
      const bare = unlabelledKeys(keys);
      log(`keys: this world (${world ? `cluster ${world.cluster || '?'}` : 'its record not read'}) needs --kind and --operator on every key${bare.length ? `; refused until re-issued: ${bare.join(', ')}` : ''}`);
    }
  }
  let salt = auditSalt, saltSaid = auditSalt ? 'configured' : 'per process';
  if (auditFile && !auditSalt) {
    if (!world) saltSaid = 'per process (the world record was not read)';
    else {
      try { const f = worldSaltFile(auditFile, world.programId, world.address); salt = loadWorldSalt(f); saltSaid = `per world (${f})`; }
      catch { saltSaid = 'per process (the per-world salt file could not be made)'; }
    }
  }
  return { world, auditSalt: salt, saltSaid, labels };
}

/** (mcp-devnet) The start check of a pinned server (WYLLS_MCP_PUBLIC_EXPECT_*): the herald must answer within
 *  `timeoutMs` and serve the pinned world, else the server does not start (fail closed: a supervisor retries).
 *  `reader` was built with `expect`, so its pin() itself refuses another world. → `{ok: true, world}` | `{ok: false, error}`;
 *  the error names fields, never values. Never throws. */
export async function checkWorldPin({ reader, timeoutMs = 10_000 }) {
  let timer = null;
  try {
    const r = await Promise.race([reader.pin(), new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'timeout' })), timeoutMs); })]);
    return { ok: true, world: { programId: String(r?.record?.programId ?? ''), cluster: String(r?.record?.cluster ?? ''), season: String(r?.record?.season ?? '') } };
  } catch (e) {
    if (e?.code === 'WrongWorld') return { ok: false, error: `WYLLS_MCP_PUBLIC_EXPECT_*: ${e.message}; not starting` };
    if (e?.code === 'timeout') return { ok: false, error: `WYLLS_MCP_PUBLIC_EXPECT_*: the herald did not answer within ${Math.round(timeoutMs / 1000)} s, so the pinned world could not be checked; not starting` };
    return { ok: false, error: `WYLLS_MCP_PUBLIC_EXPECT_*: the world's record could not be read (${String(e?.code ?? 'error').slice(0, 40)}), so the pinned world could not be checked; not starting` };
  } finally { clearTimeout(timer); }
}
