// The march card's forecast (UI plan B3; Civ's combat preview with the
// predicted damage range): the rules module resolves the clash at the
// destination with the viewer's host arriving — its stance, retreat ratio,
// troops and stamina — against the defenders the page holds, under several
// random seeds. The card shows the range of troops left (worst to best) and
// how often each fate came up. Honest about what it cannot know: other
// arrivals are sealed until their bell, and the defenders are this
// moment's, not the bell's start.
// (fix-forecast-doctrine, Q-FIF-1 (b)) The arrival's `dealt` is the doctrine's, as the program writes it at Reveal
// (`of_faction_v3(faction).dealt_bps(Stance(stance), true)`): C's arrival × 1.05, A's Brace × 1.10, D's Flank × 1.05.
// It was × 1.0 (`dealt: 0`) for every nation.
import { doctrineDealtBps } from '../fdoctrine.mjs';
import { buildClashArgs, resolveArgs } from '../screens/report.mjs';
import { retreatBps, arrivalStamina, ENGAGE_STAMINA } from '../fmarch.mjs';
import { sha256 } from '../../sdk/sha256.mjs';

export const FORECAST_RUNS = 12;

// (fix-loop22, LP22-4: the arrival stamina as the chain counts it lives in fmarch.mjs — the keep list reads it too)
export { arrivalStamina, ENGAGE_STAMINA };

/** The ClashInputs-shaped input with the viewer's host as the only arrival. */
export function forecastInputs(c, faction) {
  const h = c.host, bell = c.arriveBell;
  const stamina = arrivalStamina(h, c.departBell, bell);
  const retreat = c.retreat === 'never' ? 0 : retreatBps(c.retreat, c.ratio) ?? 0;
  return { p: c.dest.p, q: c.dest.q, bell, arrivals: [{ present: 1, hostId: BigInt(h.id), faction, unit: h.unit, troops: h.troops * 1000, stamina, tile: c.dest.tile, stance: c.stance ?? 0, retreat, dealt: doctrineDealtBps(faction, c.stance ?? 0) ?? 0 }] };
}

/**
 * `{ok: true, runs, troops: {min, max, start}, fates: {kind: n}, certain}` or
 * `{ok: false, why}`. `kernel` is the loaded frontier.wasm; `province` the
 * destination's Province the page holds.
 */
export function forecast(kernel, c, province, faction, runs = FORECAST_RUNS) {
  if (!kernel || !c?.host || !c.dest || !province || !Number.isInteger(c.arriveBell)) return { ok: false, why: 'NoInput' };
  const inputs = forecastInputs(c, faction);
  const id = String(c.host.id);
  let min = Infinity, max = -Infinity, certain = true;
  const fates = {};
  for (let i = 0; i < runs; i++) {
    const seed = sha256('PS-FRONTIER-FORECAST', new TextEncoder().encode(`${id}:${c.dest.p},${c.dest.q},${c.dest.tile}:${c.arriveBell}:${i}`));
    const built = buildClashArgs({ province, inputs, bell: c.arriveBell, seed });
    if (!built.ok) return { ok: false, why: built.why };
    certain &&= built.certain;
    // a march inside its own province: the host leaves its place among the residents to arrive
    built.args.residents = built.args.residents.filter(x => String(x.id) !== id);
    const r = resolveArgs(kernel, built.args);
    if (!r.ok) return { ok: false, why: r.why, reason: r.reason ?? null };
    const me = r.outcome.fighters.find(f => f.arrival && String(f.id) === id);
    if (!me) return { ok: false, why: 'NoFighter' };
    const left = Math.floor(Number(me.troops) / 1000);
    min = Math.min(min, left); max = Math.max(max, left);
    fates[me.fate.kind] = (fates[me.fate.kind] ?? 0) + 1;
  }
  return { ok: true, runs, troops: { min, max, start: c.host.troops }, fates, certain };
}

/** How many seeds each stance of the comparison is tried with (fewer than the chosen stance's own forecast). */
export const COMPARE_RUNS = 8;
/**
 * The four stances side by side (docs/design/uplift: "compare the actions"): the same forecast for every stance the
 * march could take, everything else as composed. `[{stance, ...forecast}]` in STANCES order; a stance whose forecast
 * fails carries its `{ok: false, why}`. A guide, as the forecast is: other arrivals are sealed until their turn.
 */
export function compareStances(kernel, c, province, faction, runs = COMPARE_RUNS, stances = 4) {
  const out = [];
  for (let s = 0; s < stances; s++) {
    let fc;
    try { fc = forecast(kernel, { ...c, stance: s }, province, faction, runs); } catch (e) { fc = { ok: false, why: e?.code ?? 'Error' }; }
    out.push({ stance: s, ...fc });
  }
  return out;
}
/** The key a comparison is for: the forecast's without the stance (choosing a stance does not recompute it). */
export const compareKey = c => (c?.host && c.dest ? `${c.host.id}|${c.dest.p},${c.dest.q},${c.dest.tile}|${c.arriveBell}|${c.retreat}|${c.ratio}|d${c.departBell ?? ''}` : null);

/** The key a forecast is for (recompute when any input changes). */
// (fix-loop22: and the departure turn — the arrival stamina is read from it, `arrivalStamina`)
export const forecastKey = c => (c?.host && c.dest ? `${c.host.id}|${c.dest.p},${c.dest.q},${c.dest.tile}|${c.arriveBell}|${c.stance}|${c.retreat}|${c.ratio}|d${c.departBell ?? ''}` : null);
