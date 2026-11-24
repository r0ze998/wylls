// Living map (workstream 07): do the tests of the far views' armies catch a rewrite of what they hold?
//
// The far views' first step (2026-11-24: a host is a flag on its tile from afar, the viewer's own march keeps its
// road — FARVIEW.ja.md 9-1) was written with 50 rewrites put to its tests from a scratch file that was not in the
// repository; the independent check of that step brought 40 of its own, 29 of which passed every test (27 of them
// a wrong program a player could see), and said rightly that the 50 could not be checked by anyone. This file is
// the list: the 40 of the check, the 50 of the implementer — each put to the code as it is after the mending, so some
// are worded for lines that were rewritten —, and those the implementer wrote for the lines of the mending. Four
// test files hold these parts:
//   web-frontier-living-actors.test.mjs          the cast (in the key-free CI job): "cast"
//   web-frontier-living-farflags.test.mjs        which hosts make a flag, their order, their rows (in that job): "flags"
//   web-frontier-living-afar.test.mjs            the far painters and the hosts the page's records give (it loads the
//                                                page's modules, and is outside that job): "afar"
//   web-frontier-living-opening-board.test.mjs   living/index.mjs itself, run on a map made for the test (outside too): "board"
// Each rewrite is made IN MEMORY (mutant-runner.mjs); no file is changed. What the verdicts mean, and what the tool
// does not see, is in the head of mutant-runner.mjs.
//
// The list is the implementer's and one check's: what it says is that THESE rewrites are caught, not that every
// rewrite is — every check of the living map's tests so far brought rewrites that passed. And it is a list of
// rewrites of the tests' subject: it finds no defect the page has as it stands (the check found the largest one of
// this step by reading: the age of a Province record was read from a number that is not the time it was read).
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/afar-mutants.mjs [words]
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/afar-mutants.mjs --self
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/afar-mutants.mjs --not-held
//   (from the worktree's root; `words`: only the rewrites whose number, file or description has every one of them;
//   `--self`: instead of the list, rewrites that are no verdict on the tests — what throws as a module loads, what
//   the page swallows with a warning — to see that none is called CAUGHT or MISSED, and one real rewrite, to see
//   that it is CAUGHT; `--not-held`: the rewrites of NOT_HELD — ones the tests do not catch, each with why it is
//   left so — to see that each still passes every test)
// Prints one line a rewrite with its verdict, the files that failed and the first test that did. Exit 0 when every
// chosen rewrite is CAUGHT (`--self`: when the tool tells them apart; `--not-held`: when each is MISSED, as
// recorded); 1 when one is MISSED, STALE or NO VERDICT; 2 when the four files do not pass as they stand; 3 when the
// words choose no rewrite.
import { runner } from './mutant-runner.mjs';

const TESTS = [['cast', 'permutation-gateway/test/web-frontier-living-actors.test.mjs'], ['flags', 'permutation-gateway/test/web-frontier-living-farflags.test.mjs'], ['afar', 'permutation-gateway/test/web-frontier-living-afar.test.mjs'], ['board', 'permutation-gateway/test/web-frontier-living-opening-board.test.mjs']];
const FA = 'living/facts.mjs', AC = 'living/actors.mjs', FF = 'living/farflags.mjs', AF = 'living/afar.mjs', IX = 'living/index.mjs';

// (texts more than one rewrite replaces)
const SIGHT = 'if (sight(pv.p, pv.q, h.tile) < 3) return;', AGE = 'if (bellAt(genesisTs, foundAt.get(env) ?? now) < bell - SEEN_MAX_AGE) continue;';
const AFOOT = '((int(m.arriveBell) && !m.arrived) || (!!m.route && m.route.p === h.p && m.route.q === h.q && m.route.tile === h.tile))';
const WHENCE = 'const whence = (host, p, q, tile) => `${host}|${p},${q},${tile}`;', LEFT = 'if (int(arrive) && arrive >= bell - LEFT_BACK) gone.add(';
const OWN_ROW = 'if (h.standing !== true || !int(h.p) || !int(h.q) || !onTile(h.tile) || afoot(h)) continue;', READY = 'ready: canAct(h, nowBell)';
const MIRROR = 'if (mirror) return mirror.state === 1 ? nation(mirror.faction) : null;', OVERVIEW = 'rec.siteKinds?.[site] !== 2 && rec.sites?.[site] === 1 ? nation(rec.owners?.[site]) : null;';
const SLIP = '} catch (e) { standing.length = 0; try { warn?.(e); } catch { /* the caller\'s own note failed */ } }';
const CAST_SIGHT = 'if (!h.own && sight(h.p, h.q, h.tile) < SIGHT) continue;', CAST_ORDER = 'order: Number.isInteger(h.order) && h.order >= 0 ? h.order : 0,';
const KEY = "key = `${tile}|${a.faction ?? 'x'}|${a.own ? 1 : 0}|${state ?? ''}`;", HOSTS = 'if (a.own || !a.garrison) add(';
const SEATS = '.sort((a, b) => text(a.tile, b.tile) || a.order - b.order || (a.own === b.own ? 0 : a.own ? -1 : 1) ||';
const PLACED_FIRST = '.sort((a, b) => (a.own === b.own ? 0 : a.own ? -1 : 1) || a.y - b.y || a.x - b.x)) {', DROP = 'const drop = (t.home ? FLAG.home : FLAG.drop) * k;';
const ROW = 'const row = FLAG_ROWS.find(r => !lies({ ...box, y: box.y + r * pitch })) ?? 0;', TIES = 'if (row !== 0) ties.push(';
const FLAGGED = "const flagged = flags ? new Set(farFlags(cast).filter(f => mid || f.state !== 'forming').flatMap(f => f.hosts)) : null;";
const ROAD_OF = "if (a.kind !== 'march' || !a.own || !(a.hexes?.length > 1)) continue;", RIM = 'if (f.own || dashed) { if (dashed) g.setLineDash?.([3 * k, 2 * k]);';
const GATE = "if (lod === 'tile' || !farWordsNow()) return;", NOW_ON = 'const farWordsNow = () => !!map.stage && !map.openHold && !map.piece;';
const FAR_PASS = 'const farPass = mapped ?? map.labelPass?.(z, true) ?? null;', LAY = 'paintFarFlags(g, cast, { zoom: z, lod, drawn, pass: farPass });';
const WORDS = 'paintFarWords(g, cast, { zoom: z, lod, drawn, pass: farPass });', TOKENS = 'tokens: near ? map.art?.tokens ?? null : null, warn });';
const STEP = 'if (w - castAt < CAST_EVERY_MS && near === castNear) return;', FOUND = 'const foundTick = globalThis.setInterval?.(() => { try { markFound(fs); } catch (e) { warn(e); } }, 1000) ?? null;';

// [the number (the check's own for its 40: F, A, P, I; M for the implementer's first 50; N for the mending's), the
//  module of web/frontier, what the wrong program does, the exact text it replaces, the replacement]
const LIST = [
  // ---------------------------------------------------------------- living/facts.mjs: the hosts that stand
  ['F01', FA, 'the viewer\'s own host whose stamina no record says is given a full bar (the tile view\'s default of 120)', 'stamina: steady(h.stamina),', 'stamina: Number(h.stamina ?? 120),'],
  ['F02', FA, '"can be ordered" is asked without the turn (turn 0): no pip on any host that has ever rested', READY, 'ready: canAct(h)'],
  ['F03', FA, 'a host "has left" its tile when the tile NUMBER is the one it left, in whatever province', WHENCE, 'const whence = (host, p, q, tile) => `${host}|${tile}`;'],
  ['F04', FA, 'the viewer\'s own numbers are asked with the roster\'s number as it is (a BigInt in a decoded Province), not as text: the viewer\'s own host twice on its tile', '|| ownIds.has(String(h.id))) return;', '|| ownIds.has(h.id)) return;'],
  ['F05', FA, 'the viewer\'s own host is looked for in its roster by its number as it is, not as text: its place in the order is lost', 'es.findIndex(e => e && String(e.id) === id)', 'es.findIndex(e => e && e.id === id)'],
  ['F06', FA, 'whose village a host stands on: with an overview read, the Province\'s own mirror of the site is not asked', MIRROR, 'if (mirror && !fs.overviews?.size) return mirror.state === 1 ? nation(mirror.faction) : null;'],
  ['F07', FA, 'from afar the facts count every listed host as shown by the map (the first mending of "seal and flag"): where no flags are laid such a host has neither', "const shown = new Set((tokens ?? []).flatMap(t => (t?.hosts ?? []).map(String)));", "const shown = new Set((tokens ?? []).flatMap(t => (t?.hosts ?? []).map(String)));\n  if (!tokens) for (const h of standing) if (!h.own) shown.add(h.id);"],
  ['F08', FA, 'a Province record held for two turns is still told (off by one)', AGE, 'if (bellAt(genesisTs, foundAt.get(env) ?? now) < bell - SEEN_MAX_AGE - 1) continue;'],
  ['F09', FA, 'a mustered host with no turn said (fromBell 0) is told as standing, not forming', 'forming: h.state === 2 && !(int(h.fromBell) && h.fromBell > 0 && h.fromBell <= bell) }, place]);', 'forming: h.state === 2 && !(int(h.fromBell) && h.fromBell <= bell) }, place]);'],
  ['F10', FA, 'another\'s host whose stamina the roster does not say is given 120', 'stamina: steady(h.staminaValue),', 'stamina: Number(h.staminaValue ?? 120),'],
  ['F11', FA, 'a host of the viewer\'s own NATION is listed wherever it stands (sight is asked of other nations only)', SIGHT, 'if (h.faction !== viewerFaction && sight(pv.p, pv.q, h.tile) < 3) return;'],
  ['F12', FA, 'a Province\'s sites are asked as a plain list only (a decoded Province has a typed array): no village is found', "const site = typeof pv.sites?.indexOf === 'function' ? pv.sites.indexOf(tile) : -1;", 'const site = Array.isArray(pv.sites) ? pv.sites.indexOf(tile) : -1;'],
  ['F13', FA, 'the hosts that left: the public log is not read (the page\'s list of departures on the road alone)', LEFT, 'if (false) gone.add('],
  ['F14', FA, '"can be ordered" is asked without the host\'s rest (readyBell taken as 0)', READY, 'ready: canAct({ ...h, readyBell: 0 }, nowBell)'],
  ['F15', FA, 'of the viewer\'s own rows only those the roster has as state 1 stand (a host mustered for THIS turn is left out)', OWN_ROW, 'if (h.state !== 1 || !int(h.p) || !int(h.q) || !onTile(h.tile) || afoot(h)) continue;'],
  // (the implementer's, of the first step)
  ['M12', FA, 'another\'s host is listed whatever the survey says of its tile', `        ${SIGHT}\n`, ''],
  ['M13', FA, 'sight is asked of the province, not of the tile', SIGHT, 'if (sight(pv.p, pv.q) < 3) return;'],
  ['M14', FA, 'sight level 2 (seen before) is enough', SIGHT, 'if (sight(pv.p, pv.q, h.tile) < 2) return;'],
  ['M15', FA, 'sight is asked of another tile (the entry\'s place in the roster)', SIGHT, 'if (sight(pv.p, pv.q, place) < 3) return;'],
  ['M16', FA, 'the viewer\'s own host is told a second time, as another\'s', ' || !onTile(h.tile) || ownIds.has(String(h.id))) return;', ' || !onTile(h.tile)) return;'],
  ['M17', FA, 'a Province record of any age is told', `      ${AGE}\n`, ''],
  ['M18', FA, 'a host that has set out (state 3) is told as standing', '(h.state !== 1 && h.state !== 2)', '(h.state < 1 || h.state > 3)'],
  ['M19', FA, 'troops in thousandths are told as troops', 'const troops = Math.floor(Number(h.troops) / 1000);', 'const troops = Math.floor(Number(h.troops));'],
  ['M20', FA, 'a row of the viewer\'s own that does not stand is told', OWN_ROW, 'if (!int(h.p) || !int(h.q) || !onTile(h.tile) || afoot(h)) continue;'],
  ['M21', FA, 'garrison is said of every host on a held village, whoever holds it', 'garrison: lord !== null && lord === h.faction,', 'garrison: lord !== null,'],
  ['M37', FA, 'a host that has set out still has its flag where it left', '        if (gone.has(whence(h.id, pv.p, pv.q, h.tile))) return;\n', ''],
  ['M38', FA, 'on a tile some host has left, no host is told any more', WHENCE, 'const whence = (host, p, q, tile) => `${p},${q},${tile}`;'],
  ['M41', FA, 'the Province\'s mirror of a site is not read', 'const mirror = pv.siteMirror?.[site] ?? null;', 'const mirror = null;'],
  ['M42', FA, 'a village in its mirror is its nation\'s whatever its state (also one taken down)', MIRROR, 'if (mirror) return nation(mirror.faction);'],
  // (the mending's)
  ['N01', FA, 'the age of a Province record is read from the turn the record carries (the rule before the mending: with a herald, the turn its Province was last resolved through)', AGE, 'if (int(env.bell) && env.bell < bell - SEEN_MAX_AGE) continue;'],
  ['N02', FA, 'every look at a record counts as finding it: no record ever grows old', "if (env && typeof env === 'object' && !foundAt.has(env)) foundAt.set(env, now);", "if (env && typeof env === 'object') foundAt.set(env, now);"],
  ['N03', FA, 'the making of the facts does not look at the records itself: without the once-a-second look no record ever grows old', '  markFound(fs, now);\n', ''],
  ['N04', FA, 'a free city (the overview\'s kind 2) is read as its "holder\'s" village', OVERVIEW, 'rec.sites?.[site] === 1 ? nation(rec.owners?.[site]) : null;'],
  ['N05', FA, 'a site the overview does not have as a held village (free, a camp) is read as its "holder\'s" village', OVERVIEW, 'rec.siteKinds?.[site] !== 2 ? nation(rec.owners?.[site]) : null;'],
  ['N06', FA, 'a march of the log is read for the tile its host left only while it is on the road (one that has arrived, sealed, keeps its flag where it left)', LEFT, 'if (int(arrive) && arrive > bell) gone.add('],
  ['N07', FA, 'a march of the log is read for the tile its host left for a turn longer than the seals are told', LEFT, 'if (int(arrive) && arrive >= bell - LEFT_BACK - 1) gone.add('],
  ['N08', FA, 'the page\'s own list of the departures on the road is not read for the tiles their hosts left', 'const gone = new Set(departures.map(d => whence(d.host, d.p, d.q, d.tile)));', 'const gone = new Set();'],
  ['N09', FA, 'the viewer\'s own host on a march keeps its flag where it set out (the board\'s marches are not asked)', OWN_ROW, 'if (h.standing !== true || !int(h.p) || !int(h.q) || !onTile(h.tile)) continue;'],
  ['N10', FA, 'a march with no arrival turn said takes its host\'s flag for good', AFOOT, '(!m.arrived || (!!m.route && m.route.p === h.p && m.route.q === h.q && m.route.tile === h.tile))'],
  ['N11', FA, 'a march that has arrived takes its host\'s flag wherever the host stands', AFOOT, '((int(m.arriveBell) && !m.arrived) || !!m.route)'],
  ['N12', FA, 'the tile a route began on is compared by its number alone, in whatever province', AFOOT, '((int(m.arriveBell) && !m.arrived) || (!!m.route && m.route.tile === h.tile))'],
  ['N13', FA, 'a march of a host whose number BEGINS with this host\'s takes this host\'s flag', 'some(m => String(m.host) === String(h.id) &&', 'some(m => String(m.host).startsWith(String(h.id)) &&'],
  ['N14', FA, 'the viewer\'s own host whose seal is open and that is in no roster yet is not listed where it arrived', 'for (const a of board?.arrivals ?? []) {', 'for (const a of []) {'],
  ['N15', FA, 'a host the board tells both as a row and as an arrival is listed twice', ' || listed.some(([h]) => h.id === String(a.id))) continue;', ') continue;'],
  ['N16', FA, 'the viewer\'s own host that has just arrived is told as one that can be ordered', 'own: true, ready: false, home: false, garrison: false, forming: false, arrived: true }, NO_PLACE]);', 'own: true, ready: true, home: false, garrison: false, forming: false, arrived: true }, NO_PLACE]);'],
  ['N65', FA, 'the viewer\'s own host that has just arrived is put before the roster\'s hosts of its Province', 'forming: false, arrived: true }, NO_PLACE]);', 'forming: false, arrived: true }, -1]);'],
  ['N66', FA, 'a host of the viewer\'s own that no roster the page holds has is put before those that one has', 'return at < 0 ? NO_PLACE : at; };', 'return at; };'],
  ['N17', FA, 'a tile number that is no tile of a Province is taken as one (the flag stands on the Province\'s middle)', 'const onTile = t => int(t) && t >= 0 && t < PROVINCE_TILES;', 'const onTile = t => int(t);'],
  ['N18', FA, 'a host\'s place in the order is its place in the ROSTER (it counts the hosts that are not listed: unseen ones)', 'rows.forEach(([h], i) => { h.order = i; standing.push(h); });', 'rows.forEach(([h, place]) => { h.order = place; standing.push(h); });'],
  ['N19', FA, 'the listed hosts of a Province are not put in the roster\'s order', '      rows.sort((a, b) => a[1] - b[1] || (a[0].id < b[0].id ? -1 : a[0].id > b[0].id ? 1 : 0));\n', ''],
  ['N20', FA, 'a slip in the list of hosts is not told of', SLIP, '} catch { standing.length = 0; }'],
  ['N22', FA, 'the overview is asked of the first province it lists, whichever it is', 'const rec = o?.provinces?.find?.(x => x.p === pv.p && x.q === pv.q);', 'const rec = o?.provinces?.[0];'],
  ['N53', FA, 'a look at the records before the page knows the chain\'s time counts as finding them at second 0: their hosts are left out from the first cast on', '  if (!(now > 0)) return;\n  for (const env of fs?.provinces?.values?.() ?? [])', '  for (const env of fs?.provinces?.values?.() ?? [])'],
  ['N54', FA, 'an arrival of the viewer\'s own on a tile number that is no tile is listed', 'if (!int(a.p) || !int(a.q) || !onTile(a.tile) || listed.some(', 'if (!int(a.p) || !int(a.q) || listed.some('],
  ['N55', FA, 'a row of the viewer\'s own on a tile number that is no tile is listed', OWN_ROW, 'if (h.standing !== true || !int(h.p) || !int(h.q) || afoot(h)) continue;'],
  ['N56', FA, 'another\'s host on a tile number that is no tile is listed', ' || !onTile(h.tile) || ownIds.has(String(h.id))) return;', ' || !int(h.tile) || ownIds.has(String(h.id))) return;'],
  ['N57', FA, 'the viewer\'s own host on its own village is not told as being in a village of its nation', 'own: true, ready: canAct(h, nowBell), home: !!h.home, garrison: !!h.home, forming: false }', 'own: true, ready: canAct(h, nowBell), home: !!h.home, garrison: false, forming: false }'],
  // ---------------------------------------------------------------- living/actors.mjs: the cast
  ['A01', AC, 'the cast asks sight of other NATIONS\' hosts only: a host of the viewer\'s own nation is an actor wherever the list has it', CAST_SIGHT, 'if (!h.own && h.faction !== facts.viewerFaction && sight(h.p, h.q, h.tile) < SIGHT) continue;'],
  ['A02', AC, 'a host is "told already" by ANY march of the viewer\'s the facts hold — also one that is resolved', "const told = new Set(out.filter(a => a.kind === 'march' || a.kind === 'await' || a.kind === 'pending' || a.kind === 'forming').map(a => a.id.slice(a.id.indexOf(':') + 1)));", 'const told = new Set((facts.marches ?? []).map(m => String(m.host)).concat((facts.hosts ?? []).filter(h => h.forming).map(h => String(h.id))));'],
  ['A03', AC, 'the actor of a host carries no place in the order (0 for all): the flags of a tile sit by their numbers', CAST_ORDER, 'order: 0,'],
  ['M22', AC, 'another\'s host out of sight is an actor', `    ${CAST_SIGHT}`, '    if (false) continue;'],
  ['M23', AC, 'the cast asks sight of the province alone', CAST_SIGHT, 'if (!h.own && sight(h.p, h.q) < SIGHT) continue;'],
  ['M24', AC, 'a host on the road is also a host that stands', ' || told.has(String(h.id))) continue;', ') continue;'],
  ['M25', AC, 'another\'s host carries whether it is ready', 'ready: !!h.own && !!h.ready,', 'ready: !!h.ready,'],
  ['M26', AC, 'a host carries where its list says it goes', "'Province.entries', host: String(h.id) } });", "'Province.entries', host: String(h.id) }, dest: h.dest ?? null });"],
  ['N23', AC, 'a tile number that is no tile of a Province makes an actor', ' || !(h.tile >= 0 && h.tile < TILES)', ''],
  ['N24', AC, 'the order is not counted again among the actors: a host that is no actor leaves a gap in it', '.forEach((a, i) => { a.order = i; });', '.forEach(() => {});'],
  ['N25', AC, 'the order is counted over all Provinces together', 'const k = `${a.place.p},${a.place.q}`; if (!ranked.has(k)) ranked.set(k, []); ranked.get(k).push(a); }', "const k = 'all'; if (!ranked.has(k)) ranked.set(k, []); ranked.get(k).push(a); }"],
  ['N26', AC, 'the viewer\'s own host that stands by its open seal names a roster as its record', "record: h.own && h.arrived ? 'ArrivalSlot' : 'Province.entries'", "record: 'Province.entries'"],
  ['N27', AC, 'another\'s host that a list calls "arrived" names the viewer\'s own kind of record', "record: h.own && h.arrived ? 'ArrivalSlot' : 'Province.entries'", "record: h.arrived ? 'ArrivalSlot' : 'Province.entries'"],
  ['N58', AC, 'a place in the order below 0 is kept as it is (a host with such a number sits before every other)', CAST_ORDER, 'order: Number.isInteger(h.order) ? h.order : 0,'],
  // ---------------------------------------------------------------- living/farflags.mjs: which hosts, their order, their rows
  ['P04', FF, 'one flag for the hosts of a nation on a tile whatever their state: a host that forms is counted with those that stand', KEY, "key = `${tile}|${a.faction ?? 'x'}|${a.own ? 1 : 0}`;"],
  ['P05', FF, 'a row of flags that hangs HIGHER than its tile is not tied to it', TIES, 'if (row > 0) ties.push('],
  ['P07', FF, 'the room a tile\'s row of flags takes is one flag wide, however many flags it has', 'w: t.n * w + (t.n - 1) * FLAG.gap * k + 2 * FLAG.back * k, h };', 'w: w + 2 * FLAG.back * k, h };'],
  ['P08', FF, 'the tiles are placed from the top of the picture down, the viewer\'s own no sooner than any other', PLACED_FIRST, '.sort((a, b) => a.y - b.y || a.x - b.x)) {'],
  ['P10', FF, 'a flag with no free row hangs in the farthest row, not in its own', ROW, 'const row = FLAG_ROWS.find(r => !lies({ ...box, y: box.y + r * pitch })) ?? 3;'],
  ['P11', FF, 'a row that hangs away is remembered at its OWN place, not where it hangs', 'placed.push({ ...box, y: box.y + row * pitch });', 'placed.push({ ...box });'],
  ['P13', FF, 'another nation\'s host that is still forming has no flag', HOSTS, 'if (a.own || (!a.garrison && !a.forming)) add('],
  ['P14', FF, 'the thin line of a row hung higher is drawn to the row\'s top edge, through the flag it ties', ': box.y + row * pitch + h });', ': box.y + row * pitch });'],
  ['M27', FF, 'a garrison of another player has a flag', HOSTS, 'if (true) add('],
  ['M28', FF, 'the viewer\'s own and its nation\'s other hosts are one flag', KEY, "key = `${tile}|${a.faction ?? 'x'}|${state ?? ''}`;"],
  ['M30', FF, 'the flag\'s top is at the tile\'s middle', DROP, 'const drop = (t.home ? FLAG.home : 0) * k;'],
  ['M31', FF, 'a village of the viewer\'s own hangs its flags as any tile', DROP, 'const drop = FLAG.drop * k;'],
  ['M32', FF, 'no other row is tried: a flag lies on its neighbour', ROW, 'const row = 0;'],
  ['M33', FF, 'a row that hangs away is not tied to its tile', TIES, 'if (false) ties.push('],
  ['M34', FF, 'a tile without the viewer\'s own is placed first', PLACED_FIRST, '.sort((a, b) => (a.own === b.own ? 0 : a.own ? 1 : -1) || a.y - b.y || a.x - b.x)) {'],
  ['M50', FF, 'a flag of two hosts says the larger alone', 'g.troops += Number(a.troops) > 0 ? Number(a.troops) : 0;', 'g.troops = Math.max(g.troops, Number(a.troops) > 0 ? Number(a.troops) : 0);'],
  ['N28', FF, 'the flags of a tile sit the viewer\'s own first, whatever the roster\'s order (the order before the mending)', SEATS, '.sort((a, b) => text(a.tile, b.tile) || (a.own === b.own ? 0 : a.own ? -1 : 1) || a.order - b.order ||'],
  ['N29', FF, 'a flag sits where its LAST host is in the order, not its first', 'g.order = Math.min(g.order, order);', 'g.order = order;'],
  ['N30', FF, 'the stamina of a flag is its STRONGEST host\'s', 'g.stamina = g.stamina === null ? a.stamina : Math.min(g.stamina, a.stamina);', 'g.stamina = g.stamina === null ? a.stamina : Math.max(g.stamina, a.stamina);'],
  ['N31', FF, 'the viewer\'s own that has arrived and is still sealed has no flag', "    else if (a.kind === 'await') add(a, 'sealed', AFTER);\n", ''],
  ['N32', FF, 'a forming host, an arrival or a wait that is NOT the viewer\'s own makes a flag (the cast has none; the rule\'s own guard is gone)', '    else if (!a.own) continue;\n', ''],
  ['N33', FF, 'a host with nothing to count has a flag with a bare question mark', ".filter(g => g.troops > 0 || g.state === 'sealed' || g.state === 'waiting')", '.filter(() => true)'],
  ['N34', FF, 'a row that would lie on another is tried one row HIGHER first', 'export const FLAG_ROWS = Object.freeze([0, 1, -1, 2, -2, 3, -3]);', 'export const FLAG_ROWS = Object.freeze([0, -1, 1, -2, 2, -3, 3]);'],
  ['N35', FF, 'rows are a flag\'s height apart with no room between (they touch)', 'pitch = (FLAG.h + FLAG.foot + 2) * k;', 'pitch = (FLAG.h + FLAG.foot) * k;'],
  ['N36', FF, 'the viewer\'s own that forms sits before the hosts of its tile, not after', "else if (a.kind === 'forming') add(a, 'forming', AFTER);", "else if (a.kind === 'forming') add(a, 'forming', -1);"],
  ['N64', FF, 'the viewer\'s own that has arrived and waits sits before the roster\'s hosts of its tile (⚔600 | ⚔200 where the tile view has ⚔200 | ⚔600)', "else if (a.kind === 'pending') add(a, 'waiting', AFTER);", "else if (a.kind === 'pending') add(a, 'waiting', -1);"],
  ['N67', FF, 'the viewer\'s own that has arrived, still sealed, sits before the roster\'s hosts of its tile', "else if (a.kind === 'await') add(a, 'sealed', AFTER);", "else if (a.kind === 'await') add(a, 'sealed', -1);"],
  ['N59', FF, 'a flag can be ordered when the LAST of its hosts can (not when any of them can)', 'g.ready ||= !!a.ready; g.home ||= !!a.home;', 'g.ready = !!a.ready; g.home ||= !!a.home;'],
  ['N60', FF, 'a tile counts as the viewer\'s own for its place when the LAST of its flags is', 't.n++; t.own ||= !!f.own; t.home ||= !!f.home;', 't.n++; t.own = !!f.own; t.home ||= !!f.home;'],
  ['N61', FF, 'two rows that only touch are taken to lie on each other', 'b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y', 'b.x <= o.x + o.w && b.x + b.w >= o.x && b.y <= o.y + o.h && b.y + b.h >= o.y'],
  ['N62', FF, 'a flag is "at home" when the LAST of its hosts is', 'g.ready ||= !!a.ready; g.home ||= !!a.home;', 'g.ready ||= !!a.ready; g.home = !!a.home;'],
  ['N63', FF, 'a village\'s row hangs under its picture only when the LAST of its flags is the one at home', 't.n++; t.own ||= !!f.own; t.home ||= !!f.home;', 't.n++; t.own ||= !!f.own; t.home = !!f.home;'],
  // ---------------------------------------------------------------- living/afar.mjs: the painters
  ['P01', AF, 'the gold dashed line is laid over the part of the road the march HAS walked', 'ctx.setLineDash?.(mid ? [7 * px, 5 * px] : []);\n        if (tracePath(ctx, path, share, 1)) ctx.stroke();', 'ctx.setLineDash?.(mid ? [7 * px, 5 * px] : []);\n        if (tracePath(ctx, path, 0, share)) ctx.stroke();'],
  ['P02', AF, 'the ring is drawn at the road\'s START', 'const end = pts[pts.length - 1], f = a.faction ?? 6;', 'const end = pts[0], f = a.faction ?? 6;'],
  ['P03', AF, 'the arrowhead points the way the march came from', 'ux = (at.dx ?? 1) / way, uy = (at.dy ?? 0) / way;', 'ux = -(at.dx ?? 1) / way, uy = -(at.dy ?? 0) / way;'],
  ['P06', AF, 'the words of a march are written for any march in the cast, the viewer\'s own or not', `${ROAD_OF}\n    const at = marchPoint(a), text = marchTagText(`, "if (a.kind !== 'march' || !(a.hexes?.length > 1)) continue;\n    const at = marchPoint(a), text = marchTagText("],
  ['P09', AF, 'on the world chart only a host that STANDS has a pennon (none for the viewer\'s own that has arrived)', "if (f.state === 'forming') continue;", 'if (f.state !== null) continue;'],
  ['P12', AF, 'where the road changes from "been" to "to go": the march\'s raw share, not where its arrowhead stands', 'const pts = path.pts, share = shareOn(path, at);', 'const pts = path.pts, share = Math.max(0, Math.min(1, a.share ?? 0));'],
  ['P15', AF, 'the viewer\'s own flag that does not stand yet has a whole gold rim (the dashed rim is for other nations\' only)', RIM, 'if (f.own || dashed) { if (dashed && !f.own) g.setLineDash?.([3 * k, 2 * k]);'],
  ['M29', AF, 'a road is drawn of a march that is not the viewer\'s own', `${ROAD_OF}\n    try {`, "if (a.kind !== 'march' || !(a.hexes?.length > 1)) continue;\n    try {"],
  ['M35', AF, 'the flags of one tile are stacked, not side by side', 'x = f.x - w / 2 + f.i * (w + FLAG.gap * k), y = f.y + (hung?.y ?? FLAG.drop * k);', 'x = f.x - w / 2, y = f.y + (hung?.y ?? FLAG.drop * k) + f.i * 24 * k;'],
  ['M36', AF, 'the viewer\'s own pennon has no gold at its foot', 'if (f.own) { g.fillStyle = gold; g.beginPath(); g.ellipse?.(x, y, 3 * k, 1.7 * k, 0, 0, TAU); g.fill(); }', ''],
  ['M44', AF, 'every flag has a rim', RIM, 'if (true) { if (dashed) g.setLineDash?.([3 * k, 2 * k]);'],
  ['M45', AF, 'the gold rim is another nation\'s too', "g.strokeStyle = f.own ? gold : '#fffaf0'; g.lineWidth = (f.own ? FLAG.rim : 1.2) * k;", 'g.strokeStyle = gold; g.lineWidth = FLAG.rim * k;'],
  ['M46', AF, 'the pip is on every flag of the viewer\'s own', 'if (f.own && f.ready && f.state === null) paintActPip(', 'if (f.own) paintActPip('],
  ['M47', AF, 'the world chart writes the flags with their figures too', "const k = 1 / zoom, mid = lod === 'province';\n  let n = 0;\n  const flags = farFlags(cast)", 'const k = 1 / zoom, mid = true;\n  let n = 0;\n  const flags = farFlags(cast)'],
  ['M48', AF, 'the march\'s line is said on the world chart too', "if (!g?.save || !(zoom > 0) || lod !== 'province') return 0;", 'if (!g?.save || !(zoom > 0)) return 0;'],
  ['M49', AF, 'the arrowhead is said to stand at the road\'s start', "drawn?.push({ id: a.id, part: 'far:march', x: at.x, y: at.y, share,", "drawn?.push({ id: a.id, part: 'far:march', x: pts[0].x, y: pts[0].y, share,"],
  ['N37', AF, 'a host\'s opened seal is drawn beside its flag (the picture\'s flags are not asked)', FLAGGED, 'const flagged = null;'],
  ['N38', AF, 'a host\'s opened seal is left out in a picture that lays NO flags too: the host has neither', FLAGGED, "const flagged = new Set(farFlags(cast).filter(f => mid || f.state !== 'forming').flatMap(f => f.hosts));"],
  ['N39', AF, 'the opened seal of a host that has NO flag (it is in a village of its own nation, or has no troops said) is left out', FLAGGED, "const flagged = flags ? new Set(cast.filter(a => a.kind === 'host').map(a => a.id)) : null;"],
  ['N40', AF, 'on the world chart the opened seal makes way for a flag that is not drawn there (a host that forms has no pennon)', FLAGGED, 'const flagged = flags ? new Set(farFlags(cast).flatMap(f => f.hosts)) : null;'],
  ['N41', AF, 'the opened seal of host 77 makes way for the flag of host 770 (a number is matched by its beginning)', "flagged?.has(`host:${a.id.slice('landed:'.length)}`)", "[...(flagged ?? [])].some(id => id.startsWith(`host:${a.id.slice('landed:'.length)}`))"],
  ['N42', AF, 'a road that cannot be drawn is left out without a word', '    } catch (e) { note(e); }\n  }\n\n  // ---- the viewer\'s own village', '    } catch { /* not told */ }\n  }\n\n  // ---- the viewer\'s own village'],
  ['N43', AF, 'a row of flags that hangs away has no thin line to its tile on the picture', 'for (const t of ties) {', 'for (const t of []) {'],
  ['N44', AF, 'a flag that does not stand yet is written as whole as one that stands', 'if (dashed) g.globalAlpha *= 0.78;', 'if (false) g.globalAlpha *= 0.78;'],
  ['N45', AF, 'the viewer\'s own flag with no stamina said has a full bar', 'if (f.stamina !== null) {', 'if (f.stamina !== null || f.own) {'],
  // ---------------------------------------------------------------- living/index.mjs: the page's calls
  ['I01', IX, 'the far step always makes a label pass of its own (the map\'s pass of this picture, with the map\'s own words in it, is not used)', FAR_PASS, 'const farPass = map.labelPass?.(z, true) ?? null;'],
  ['I02', IX, 'a pass the far step made itself is left as "the frame\'s pass" for the next picture', `      ${FAR_PASS}\n      framePass = null;\n      paintFarFlags(`, `      ${FAR_PASS}\n      paintFarFlags(`],
  ['I03', IX, 'the map\'s last tokens are handed to the facts from afar too (a host the map "shows" by tokens of some time ago loses its opened seal)', TOKENS, 'tokens: map.art?.tokens ?? null, warn });'],
  ['I04', IX, 'a pass the map made at ANOTHER zoom is used for the far words', 'const mapped = framePass && framePass.z === z ? framePass.pass : null;', 'const mapped = framePass ? framePass.pass : null;'],
  ['I05', IX, 'the far step\'s own pass is made without the screen (no bounds, none of the page\'s own things over the map)', `${FAR_PASS}\n      framePass = null;\n      paintFarFlags(`, 'const farPass = mapped ?? map.labelPass?.(z, false) ?? null;\n      framePass = null;\n      paintFarFlags('],
  ['I07', IX, 'the far step asks for no frames for the viewer\'s own march (only carts move from afar)', "drawn.some(d => d.part === 'far:cart' || d.part === 'far:march')", "drawn.some(d => d.part === 'far:cart')"],
  ['M01', IX, 'the far flags are laid in the tile view too', GATE, 'if (!farWordsNow()) return;'],
  ['M02', IX, 'the far flags are laid while a set piece has the stage', NOW_ON, 'const farWordsNow = () => !!map.stage && !map.openHold;'],
  ['M03', IX, 'the far flags are laid while the opening holds the board', NOW_ON, 'const farWordsNow = () => !!map.stage && !map.piece;'],
  ['M04', IX, 'the far flags are laid on a map without its canvas of words', NOW_ON, 'const farWordsNow = () => !map.openHold && !map.piece;'],
  ['M05', IX, 'the flags\' room is not taken in the label pass', LAY, 'paintFarFlags(g, cast, { zoom: z, lod, drawn, pass: null });'],
  ['M06', IX, 'the march\'s line is placed without the pass the flags are in', WORDS, 'paintFarWords(g, cast, { zoom: z, lod, drawn, pass: null });'],
  ['M07', IX, 'the far flags are written 200 px to the right of where the board shows their tiles', 'const seenAt = (wx, wy) => T.toBox((wx - v.x) * z + W / 2, (wy - v.y) * z + H / 2);', 'const seenAt = (wx, wy) => T.toBox((wx - v.x) * z + W / 2 + 200, (wy - v.y) * z + H / 2);'],
  ['M08', IX, 'the far flags are written at the flat place, not where the tilted board shows their tiles', 'armUpright(g, { place: seenAt, zoom: z, ratio: dpr,', 'armUpright(g, { place: (wx, wy) => ({ x: (wx - v.x) * z + W / 2, y: (wy - v.y) * z + H / 2 }), zoom: z, ratio: dpr,'],
  ['M09', IX, 'the canvas of the words is not given back after a far picture', `      ${WORDS}\n    } finally {\n      g.restore();\n      disarmUpright(g);\n      g.setTransform(dpr, 0, 0, dpr, 0, 0);`, `      ${WORDS}\n    } finally {\n      g.restore();\n      disarmUpright(g);`],
  ['M10', IX, 'the far step is never called', 'finally { try { paintFarOver(v, size, lod); } catch (e) { warn(e); } }', 'finally { }'],
  ['N46', IX, 'the far ground is told that no flags are laid: a host with a flag has its opened seal beside it', 'drawn, flags: farWordsNow(), warn });', 'drawn, flags: false, warn });'],
  ['N47', IX, 'the far ground is told that flags are laid when they are not (a set piece on the stage): a host has neither flag nor opened seal', 'drawn, flags: farWordsNow(), warn });', 'drawn, flags: true, warn });'],
  ['N48', IX, 'a slip in the facts\' list of hosts is not handed to the page\'s own note', TOKENS, 'tokens: near ? map.art?.tokens ?? null : null });'],
  ['N49', IX, 'the cast is kept across the step between the tile view and a far one (a fifth of a second: an opened seal beside the map\'s own token)', STEP, 'if (w - castAt < CAST_EVERY_MS) return;'],
  ['N50', IX, 'the page takes no look at its records once a second: a record read while nothing is drawn is counted from the next picture', FOUND, 'const foundTick = null;'],
  ['N51', IX, 'taken off, the living map\'s once-a-second look at the records goes on', '      if (foundTick) globalThis.clearInterval?.(foundTick);\n', ''],
  ['N52', IX, 'the cast is made again with every picture (never kept a fifth of a second)', STEP, 'if (false) return;'],
];
/**
 * Rewrites that pass every test, with why each is left so. (`--not-held` runs them: one that no longer passes is to
 * be taken from here and put in the list.)
 */
const NOT_HELD_LIST = [
  ['I06', IX, 'the far flags are laid with the cast AS IT IS SHOWN near (held seals added, kept-back seals left out)', LAY, 'paintFarFlags(g, showing(), { zoom: z, lod, drawn, pass: farPass });',
    'nothing differs for a player: a flag is made of hosts and the viewer\'s own marches, and the two casts differ only in other nations\' seals — the check listed it to see whether the tests tell the two casts apart, and they do not'],
  ['N21', FA, 'a slip in the list of hosts leaves the hosts listed so far', SLIP, '} catch (e) { try { warn?.(e); } catch { /* the caller\'s own note failed */ } }',
    'the list is filled in the block\'s very last step, so when anything before that step throws there is nothing "listed so far"; the line that empties the list guards a throw in that last step itself, which no record a test can write makes'],
];
/** Rewrites that are no verdict on the tests (`--self`): each must be called NO VERDICT. */
const NO_VERDICT_LIST = [
  ['S01', FF, 'a TypeError as living/farflags.mjs loads', 'export const FLAG_ROWS = Object.freeze([0, 1, -1, 2, -2, 3, -3]);', 'export const FLAG_ROWS = Object.freeze([0, 1, -1, 2, -2, 3, -3]); null.x;'],
  ['S02', AF, 'text that is no JavaScript in living/afar.mjs', 'const TAU = Math.PI * 2;', 'const TAU = = 1;'],
  ['S03', FF, 'the rule throws a TypeError inside the tests', 'const groups = new Map();', 'const groups = new Map(); null.x;'],
  ['S04', IX, 'the living map throws as it lays a far picture\'s flags, catches it and warns ("living map:")', LAY, 'null.x;'],
];
const shape = ([id, file, name, find, put, why]) => ({ id, file, name, find, put, why });
const MUTANTS = LIST.map(shape), NOT_HELD = NOT_HELD_LIST.map(shape), NO_VERDICTS = NO_VERDICT_LIST.map(shape);

const { stands, verdictOf, whole } = runner(TESTS);
const line = (m, v) => `${m.id.padEnd(4)} ${`${v.verdict}${v.by.length ? ` by ${v.by.join(' + ')}` : ''}`.padEnd(30)} ${m.file.slice('living/'.length).padEnd(13)} ${m.name}${v.why ? `  — ${v.why}` : ''}${v.first ? `  — ${v.first.slice(0, 64)}…` : ''}`;
const args = process.argv.slice(2), self = args.includes('--self'), notHeld = args.includes('--not-held'), words = args.filter(a => a !== '--self' && a !== '--not-held').map(w => w.toLowerCase());
const twice = MUTANTS.map(m => m.id).filter((id, i, all) => all.indexOf(id) !== i);
if (twice.length) { console.log(`a number is in the list twice: ${twice.join(' ')}`); process.exit(2); }
const fails = await stands();
if (fails) { console.log(fails); process.exit(2); }
const stand = `the four files pass as they stand (${TESTS.map(([label]) => `${label} ${whole.get(label)}`).join(', ')} tests)`;
if (self) {
  console.log(`${stand}; ${NO_VERDICTS.length} rewrites that are no verdict on the tests, and one that is a rewrite`);
  let wrong = 0;
  for (const m of NO_VERDICTS) { const v = await verdictOf(m); if (v.verdict !== 'NO VERDICT') wrong++; console.log(`${line(m, v)}${v.verdict === 'NO VERDICT' ? '' : '   <-- WRONG: this is no verdict on the tests'}`); }
  const real = MUTANTS.find(m => m.id === 'M12'), v = await verdictOf(real);
  if (v.verdict !== 'CAUGHT') wrong++;
  console.log(`${line(real, v)}${v.verdict === 'CAUGHT' ? '' : '   <-- WRONG: a rewrite the tests hold'}`);
  console.log(wrong ? `${wrong} told wrongly` : 'the tool tells what is no verdict from what the tests catch');
  process.exit(wrong ? 1 : 0);
}
if (notHeld) {
  console.log(`${stand}; ${NOT_HELD.length} rewrite(s) the tests do not catch`);
  let changed = 0;
  for (const m of NOT_HELD) { const v = await verdictOf(m); if (v.verdict !== 'MISSED') changed++; console.log(`${line(m, v)}${v.verdict === 'MISSED' ? '' : '   <-- no longer so: see the list'}\n      why it is left so: ${m.why}`); }
  console.log(changed ? `${changed} of ${NOT_HELD.length} no longer passes every test` : `as recorded: ${NOT_HELD.length} of ${NOT_HELD.length} still pass every test`);
  process.exit(changed ? 1 : 0);
}
const chosen = MUTANTS.filter(m => words.every(w => `${m.id} ${m.file} ${m.name}`.toLowerCase().includes(w)));
if (!chosen.length) { console.log(`no rewrite has every one of these words: ${words.join(' ')} (${MUTANTS.length} rewrites)`); process.exit(3); }
console.log(`${stand}; ${chosen.length} rewrite(s) of ${MUTANTS.length}`);
let bad = 0;
const not = [];
for (const m of chosen) {
  const v = await verdictOf(m);
  if (v.verdict !== 'CAUGHT') { bad++; not.push(`${m.id} ${v.verdict}`); }
  console.log(line(m, v));
}
console.log(bad ? `${bad} of ${chosen.length} not caught: ${not.join(', ')}` : `all ${chosen.length} caught`);
process.exit(bad ? 1 : 0);
