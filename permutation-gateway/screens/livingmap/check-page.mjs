// Living map (workstream 07): the check that runs IN the game page (served by serve.mjs as /__lm/check.mjs).
//
//   const { check } = await import('/__lm/check.mjs');
//   check()            // → {ok, cast, drawn, orphan, noEvidence, sealExtra, hiddenLand}
//
// It asks the living map (`__wyllsLiving`) what it drew in the last picture and what record each thing stands for,
// and says whether the rules of the cast hold on THIS page at THIS moment:
//   orphan       something drawn whose actor is not in the cast (nothing may be drawn without a record)
//   noEvidence   an actor that does not name its record
//   sealExtra    a field on another nation's departure beyond the eight it may have (no road, no heading, no pace)
//   hiddenLand   an actor of another player's that stands where the viewer's survey does not see (level under 3)
// It changes nothing. A person runs it from the console; a tool may run it the same way.
const SEAL_FIELDS = ['id', 'kind', 'own', 'faction', 'place', 'troops', 'arriveBell', 'evidence'];
/** What everyone may see wherever it is: caravans (the public feed says everything of them). */
const PUBLIC_KINDS = new Set(['cart']);

export function check() {
  const L = globalThis.__wyllsLiving, map = globalThis.__wyllsMap;
  if (!L) return { ok: false, why: 'the living map is not on (open the page with ?living=1)' };
  const cast = L.cast(), ids = new Set(cast.map(a => a.id)), drawn = L.drawn();
  const orphan = drawn.filter(d => !ids.has(d.id)).map(d => ({ id: d.id, part: d.part }));
  const noEvidence = cast.filter(a => !a.evidence?.record).map(a => a.id);
  const sealExtra = cast.filter(a => a.kind === 'seal').flatMap(a => Object.keys(a).filter(k => !SEAL_FIELDS.includes(k)).map(k => `${a.id}.${k}`));
  let survey = null;
  try { survey = map?.source?.()?.survey ?? null; } catch { survey = null; }
  // (an actor of a tile: that tile's level. An actor of another's that names no tile — one that would stand for a whole
  // province, as the hosts counted in it once did — is taken as standing on land out of sight: no such actor is made
  // any more, and one that came back would fail this check)
  const level = p => { try { return Number.isInteger(p.tile) ? (survey?.levelOf ? survey.levelOf(p.p, p.q, p.tile) : null) : 0; } catch { return null; } };
  const hiddenLand = cast.filter(a => !a.own && !PUBLIC_KINDS.has(a.kind) && a.place && (level(a.place) ?? 3) < 3).map(a => a.id);
  return { ok: !orphan.length && !noEvidence.length && !sealExtra.length && !hiddenLand.length, cast: cast.length, drawn: drawn.length, orphan, noEvidence, sealExtra, hiddenLand,
    kinds: Object.fromEntries([...new Set(cast.map(a => a.kind))].map(k => [k, cast.filter(a => a.kind === k).length])) };
}
