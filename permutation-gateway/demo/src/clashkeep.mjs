// The walletless demo: the viewer's own clashes after a reload, and which clashes of the home province are NOT its own
// (fix-loop33, loop-play33 BREAK-4). The page keeps "Your clash reports" in memory (FS.ownClashes): a reload emptied it
// of every castle fight, and the list then filled with fights of other nations in the village's province, marked
// "(you)" in the report. The demo's world is replayed whole after a reload, reports and all, so nothing needs saving:
// the list is read again from the world's own CLASH records. Reads only; the save and the world are untouched.
import { decode } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../../permutation-server/web/sdk/bytes.mjs';
import { battleScene } from '../../../permutation-server/web/frontier/people/battle.mjs';
import { hostParts } from '../../../permutation-server/web/frontier/faddr.mjs';
import { recomputedFighters, withOwnClash } from '../../../permutation-server/web/frontier/map/ownclash.mjs';

/**
 * Whether the viewer fought in a clash: `{own, tile}`. Own: a host of one of the viewer's villages (`holdings`, every
 * generation's hosts named by its site) that the kernel's outcome calls engaged — without the outcome, one that had a
 * foe on its tile — or the garrison of one of those villages with another nation's arrival on its tile. Pure.
 */
export function ownFought(holdings, { p, q, bell, inputs, before, fighters = null }) {
  const mineHost = id => { try { const h = hostParts(id); return !!h && holdings.some(o => o.p === h.p && o.q === h.q && o.site === h.site); } catch { return false; } };
  const mineSide = s => (s.kind === 'garrison' ? /^g\d+$/.test(String(s.id)) && holdings.some(o => o.p === p && o.q === q && o.site === Number(String(s.id).slice(1))) : mineHost(s.id));
  const scene = battleScene({ p, q, bell, inputs, before, after: null });
  for (const t of scene?.tiles ?? []) {
    const sides = [...(t.attackers ?? []), ...(t.defenders ?? [])];
    for (const s of sides.filter(mineSide)) {
      const f = fighters?.find(x => String(x.id) === String(s.id) && x.arrival === (s.kind === 'arrival'));
      const foes = sides.some(x => x.faction !== s.faction && (s.kind === 'garrison' ? x.kind === 'arrival' : true) && x !== s);
      if (f ? f.engaged : foes) return { own: true, tile: t.idx };
    }
  }
  const e = (before?.entries ?? []).find(x => x.state === 1 && mineHost(x.id) && fighters?.some(f => !f.arrival && f.engaged && String(f.id) === String(x.id)));
  return e ? { own: true, tile: e.tile } : { own: false, tile: null };
}

/** The world's CLASH records with an engagement: `[{p, q, bell}]`, oldest first. */
export const foughtRecords = records => (records ?? []).filter(x => x.fields?.outcome_digest !== undefined && Number(x.fields.engagements) > 0).map(x => ({ p: Number(x.fields.p), q: Number(x.fields.q), bell: Number(x.fields.bell) }));

/** Start the reading (once; the page's document). `FS`: the page's state; `read(p, q, bell)`: the herald's clash report. */
export function startClashKeep({ FS, invalidate, demo = globalThis.__wyllsDemo, read = (p, q, b) => fetch(`/h/clash/${p},${q}/${b}`).then(r => (r.ok ? r.json() : null)), every = 1500, timer = setInterval } = {}) {
  let after = -1, first = true, viewer = null, busy = false;
  async function look() {
    if (busy) return;
    const key = FS.citizen && FS.holdings?.length && FS.kernel ? `${FS.citizen.faction}:${FS.holdings.map(h => `${h.p},${h.q},${h.site}`).join(';')}` : null;
    if (!key) return;
    busy = true;
    try {
      const live = await demo?.world?.();
      if (!live?.records) return;
      if (key !== viewer) { viewer = key; after = -1; FS.clashNotOwn = new Set(); }   // (a new village: its province's clashes are read again)
      const recs = live.records(after);
      if (!recs.length) { first = false; return; }
      let changed = false;
      for (const c of foughtRecords(recs)) {
        const report = await read(c.p, c.q, c.bell);
        if (!report?.inputs_b64) continue;
        const inputs = decode('ClashInputs', fromBase64(report.inputs_b64)), before = report.province_before_b64 ? decode('Province', fromBase64(report.province_before_b64)) : null;
        const r = ownFought(FS.holdings, { ...c, inputs, before, fighters: recomputedFighters(FS.kernel, report, c.bell) });
        if (!r.own) { FS.clashNotOwn.add(`${c.p},${c.q},${c.bell}`); changed = true; }
        // (only what the page had before this load is put back; a clash of this visit comes by the page's own notice)
        else if (first) { const next = withOwnClash(FS.ownClashes, { p: c.p, q: c.q, tile: r.tile, bell: c.bell }); if (next.length !== (FS.ownClashes ?? []).length || next.some((x, i) => x.bell !== FS.ownClashes[i]?.bell)) { FS.ownClashes = next; changed = true; } }
      }
      after = recs.at(-1).seq; first = false;
      if (changed) invalidate?.('panel');
    } catch (e) { globalThis.console?.warn?.('demo clash list:', e); } finally { busy = false; }
  }
  timer(look, every);
  look();
  return { look };
}
