// The demo page's MODE and the war's SEED (solo MVP PR 6, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3
// "PR 6": "War を既定にする（旧デモは ?classic=1 で残す）", "挑戦リンク（?war=1&seed=N）", "新しい戦争は crypto.getRandomValues
// で seed を作り、boot.mjs の WORLD_ID に seed を含めて保存の取り違えを防ぐ").
//
// One switch: the build's default mode (build.mjs --default-mode war|classic → DEMO.defaultMode; 'war' unless told).
//   - `?war=1`      the war, whatever the default (every link this PR writes carries it, so it works under either default);
//   - `?classic=1`  the old demo (the classic world, its own save);
//   - neither       the build's default.
// The war's seed (createLive `seed`: the AI's script and each turn's draws; the map is fixed):
//   - `?seed=N`      (1 … 4294967295) — the challenge link's; also makes the page a war (a seed is a war's) unless ?classic=1;
//   - `?war-seed=N`  PR 4's measurement switch, kept as an ALIAS of ?seed= (old links and the checks keep working);
//   - none           the seed of the war saved in this browser (the save's world id names it, so a bare address resumes
//                    the war in progress), else DEFAULT_SEED (★ Q-SW6-2: the measured seed 1).
// The save's world id carries the seed (`…:war:s<N>`): a save is replayed only by the same war — never by another seed,
// never by the classic world (and a classic save never by the war).
//
// Pure: no DOM, no storage, no clock. boot.mjs (the world bundle) reads it at load; the page reads the result through
// __wyllsDemo (war, seed, challenge).

/** The modes the build may default to. */
export const MODES = Object.freeze(['war', 'classic']);
/** The war's seed when the address names none and no war is saved (createLive's own LIVE.SEED, the measured one). */
export const DEFAULT_SEED = 1;
/** The largest seed (the world hashes it as a little-endian u32). */
export const SEED_MAX = 0xffff_ffff;
/** "New war"'s seeds are drawn from 1 … NEW_SEED_MAX (six digits: a short link). */
export const NEW_SEED_MAX = 999_999;

/** A seed from an address's text: a whole number 1 … SEED_MAX without a sign, a leading zero or anything else; else null. */
export function parseSeed(text) {
  if (typeof text !== 'string' || !/^[1-9]\d{0,9}$/.test(text)) return null;
  const n = Number(text);
  return n <= SEED_MAX ? n : null;
}

/** The seed a saved war's world id names (`<base>:war…:s<N>`, `base` its own world id), or null (no war save, another build). */
export function savedSeed(savedWorld, base) {
  if (typeof savedWorld !== 'string' || typeof base !== 'string' || !savedWorld.startsWith(`${base}:war`)) return null;
  const m = /:s([1-9]\d{0,9})$/.exec(savedWorld);
  return m ? parseSeed(m[1]) : null;
}

/**
 * The page's mode and seed. `search`: the address's query (a string or URLSearchParams); `defaultMode`: the build's;
 * `saved`: the world id of the save in this browser (or null); `base`: this build's world id (the save's prefix).
 * → `{war, mode, seed, seedFrom, challenge}` — seedFrom 'seed' | 'war-seed' | 'save' | 'default' (null in the classic
 * world: it has no seed of the page's); challenge: the address named the seed (?seed=, a challenge link or a rematch).
 */
export function pageMode(search, { defaultMode = 'war', saved = null, base = '' } = {}) {
  const q = typeof search === 'string' ? new URLSearchParams(search) : search ?? new URLSearchParams('');
  const urlSeed = parseSeed(q.get('seed') ?? undefined), alias = urlSeed === null ? parseSeed(q.get('war-seed') ?? undefined) : null;
  const dflt = MODES.includes(defaultMode) ? defaultMode : 'war';
  const war = q.get('war') === '1' || (q.get('classic') !== '1' && (urlSeed !== null || dflt === 'war'));
  if (!war) return { war: false, mode: 'classic', seed: null, seedFrom: null, challenge: false };
  if (urlSeed !== null) return { war, mode: 'war', seed: urlSeed, seedFrom: 'seed', challenge: true };
  if (alias !== null) return { war, mode: 'war', seed: alias, seedFrom: 'war-seed', challenge: true };
  const s = savedSeed(saved, base);
  if (s !== null) return { war, mode: 'war', seed: s, seedFrom: 'save', challenge: false };
  return { war, mode: 'war', seed: DEFAULT_SEED, seedFrom: 'default', challenge: false };
}

/** A new war's seed: 1 … NEW_SEED_MAX from `rand()` (a u32; the browser's crypto.getRandomValues — never Math.random). */
export function newSeed(rand = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]) {
  return (Number(rand()) >>> 0) % NEW_SEED_MAX + 1;
}

/**
 * The address of the war with `seed` for the page at `href`: the site's entry (the game page's own folder's parent when the
 * page is …/frontier/index.html — the entry page forwards its query, rootpage.mjs) with `?war=1&seed=N`, plus `lang` when
 * given. Nothing else of the page's query goes with it (a measurement switch is no part of a challenge).
 */
export function warUrl(href, seed, { lang = null } = {}) {
  const u = new URL(href);
  u.pathname = u.pathname.replace(/frontier\/(?:index\.html)?$/, '');
  u.search = ''; u.hash = '';
  u.searchParams.set('war', '1');
  u.searchParams.set('seed', String(seed));
  if (lang === 'en' || lang === 'ja') u.searchParams.set('lang', lang);
  return u.href;
}

/**
 * The page's own address for a rematch ("Same war again" keeps the seed, "New war" takes a new one): the same address
 * with ?seed=N (?war-seed= dropped: ?seed= is its name now) and ?war=1 when the build's default is not the war.
 */
export function rematchUrl(href, seed, { defaultMode = 'war' } = {}) {
  const u = new URL(href);
  u.searchParams.delete('war-seed');
  u.searchParams.delete('classic');
  u.searchParams.set('seed', String(seed));
  if (defaultMode !== 'war') u.searchParams.set('war', '1');
  return u.href;
}
