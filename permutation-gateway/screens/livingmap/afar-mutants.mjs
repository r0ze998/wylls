// Living map (workstream 07): do the tests of the far views' armies catch a rewrite of what they hold?
//
// The far views' first step (2026-11-24: a host is a flag on its tile from afar, the viewer's own march keeps its
// road — FARVIEW.ja.md 9-1) was written with 50 rewrites put to its tests from a scratch file that was not in the
// repository; the independent check of that step brought 40 of its own, 29 of which passed every test (27 of them
// a wrong program a player could see), and said rightly that the 50 could not be checked by anyone. This file is
// the list: the 40 of the check, the 50 of the implementer — each put to the code as it is after the mending, so some
// are worded for lines that were rewritten —, and those the implementer wrote for the lines of the mending; and, for
// the second step (the nations' borders by their stances), the implementer's own for its lines. A second independent
// check (2026-11-24, of the mending and of the borders) brought 31 more, 15 of which passed every test then: they are
// here too (R), with the implementer's for the lines of that second mending (W, V), and those of the re-check of that
// mending (T, X). For the third step (the traces of battles: living/traces.mjs and what hands it the page's records,
// makes its actors, paints them and keeps it on the page) the implementer's own (K). A third independent check
// (2026-11-24, the evening: of that step and of the second mending) brought 41 more, 14 of which passed every test
// then: they are here (Q, U), with the implementer's for the lines of the mending of what it found (Y). For the
// fourth step (the far words at the middle distance: living/farwords.mjs, the painter that lays them and the page's
// call of it) the implementer's own (Z). A fourth independent check (2026-11-24, the night: of that step and of the
// mending of the third check's findings) brought 40 more, 16 of which passed every test then: they are here (H: its
// own of the far words; J: its own of that mending), each put to the code as it is after the mending of what it
// found — some worded for lines that were rewritten, four left out with why —, with the implementer's for the lines
// of that mending (L). The re-check of that mending (the same night) brought 22 more, 9 of which passed every test
// then: they are here (O, by the check's own numbers), with the implementer's for the lines of the mending of what
// it found (L80 on). A last re-check, of that second mending, found the villages' memory it had added to tell a
// fallen village's former owner of fights it had no part in: the memory was withdrawn (L80 is it, put back), and
// three of that check's seven rewrites are here (O51–O53).
// On 2026-12-07 the far views were made anew (FARVIEW-2.ja.md, option A): the nations' borders and a land's words
// left them, a battle's trace is a burst of ink — the viewer's own of gold rimmed in ink — where it was two crossed
// blades, another nation's flag carries the map's own mark of how that nation stands to the viewer's (read from its
// Province's public relations), and with the map's lens of the armies the flags are the viewer's own alone. The
// rewrites of code the far views no longer have are kept in the lists as the record and are not run (RETIRED, below:
// 98 of the list and one of NOT_HELD — the borders', a land's words', the blades'); those of lines that were written
// anew are worded for the lines as they stand; and the implementer's own for the new lines are here (FV). The modules
// of the borders and of the far words of a land (living/borders.mjs, living/farwords.mjs) stay in the folder on the
// branch the living map was joined on (design/living-map-main), with their tests and their own rewrites, which are
// run there: no page loads them now, and the units that take the living map to the main line do not carry them
// (unit 4 was the first to carry this file). Where a test file of the list below is not in the tree, it is not run;
// where the module a rewrite is of is not in the tree, the rewrite is not put — and the line that says what stands
// names both.
// Seven test files hold these parts (five off the joined branch):
//   web-frontier-living-actors.test.mjs          the cast (in the key-free CI job): "cast"
//   web-frontier-living-farflags.test.mjs        which hosts make a flag, their order, their rows (in that job): "flags"
//   web-frontier-living-borders.test.mjs         which borders the records give, their lines, a land's outline (in that job; the joined branch alone): "borders"
//   web-frontier-living-traces.test.mjs          where a fight was decided: which tiles, whose to see, how long; its actor (in that job): "traces"
//   web-frontier-living-farwords.test.mjs        what a border's lines are said to mean, where a land's words may stand (in that job; the joined branch alone): "words"
//   web-frontier-living-afar.test.mjs            the far painters and the hosts the page's records give (it loads the
//                                                page's modules: in that job where node-key-reviewed.txt has it): "afar"
//   web-frontier-living-opening-board.test.mjs   living/index.mjs itself, run on a map made for the test (so too): "board"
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
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/afar-mutants.mjs --stale
//   (from the worktree's root; `words`: only the rewrites whose number, file or description has every one of them —
//   a word with commas in it stands for any one of its parts: `K14,K46,Q06` runs those three;
//   `--self`: instead of the list, rewrites that are no verdict on the tests — what throws as a module loads, what
//   the page swallows with a warning — to see that none is called CAUGHT or MISSED, and one real rewrite, to see
//   that it is CAUGHT; `--not-held`: the rewrites of NOT_HELD — ones the tests do not catch, each with why it is
//   left so — to see that each still passes every test; `--stale`: no test is run — only which rewrites name a text
//   that is not in the code exactly once any more, to be reworded before the list is run. The RETIRED are in none
//   of these: neither run nor asked)
// Prints one line a rewrite with its verdict, the files that failed and the first test that did. Exit 0 when every
// chosen rewrite is CAUGHT (`--self`: when the tool tells them apart; `--not-held`: when each is MISSED, as
// recorded; `--stale`: when none is stale); 1 when one is MISSED, STALE or NO VERDICT; 2 when the files do not pass
// as they stand, or a number is in the lists twice, or a retired number is in none of them; 3 when the words choose
// no rewrite.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { FRONTIER, ROOT, runner } from './mutant-runner.mjs';

// (the files that hold these parts; those that are not in the tree — the borders' two, off the joined branch — are left out: AWAY, below)
const TEST_FILES = [['cast', 'permutation-gateway/test/web-frontier-living-actors.test.mjs'], ['flags', 'permutation-gateway/test/web-frontier-living-farflags.test.mjs'], ['borders', 'permutation-gateway/test/web-frontier-living-borders.test.mjs'], ['traces', 'permutation-gateway/test/web-frontier-living-traces.test.mjs'], ['words', 'permutation-gateway/test/web-frontier-living-farwords.test.mjs'], ['afar', 'permutation-gateway/test/web-frontier-living-afar.test.mjs'], ['board', 'permutation-gateway/test/web-frontier-living-opening-board.test.mjs']];
const TESTS = TEST_FILES.filter(([, file]) => existsSync(path.join(ROOT, file)));
const FA = 'living/facts.mjs', AC = 'living/actors.mjs', FF = 'living/farflags.mjs', AF = 'living/afar.mjs', IX = 'living/index.mjs', BO = 'living/borders.mjs', TR = 'living/traces.mjs', FW = 'living/farwords.mjs';

// (texts more than one rewrite replaces)
const SIGHT = 'if (sight(pv.p, pv.q, h.tile) < 3) return;', AGE = 'if (old(env)) continue;', OLD = 'const old = env => bellAt(genesisTs, foundAt.get(env) ?? now) < bell - SEEN_MAX_AGE;';
// (`HANG`: since the second round of the independent review of unit 3d, 2026-12-07, the rows are hung inside the
// painter's guard, in an assignment in brackets — the text stops before its closing bracket)
const ON_TILE = 'const onTile = t => int(t) && t >= 0 && t < PROVINCE_TILES;', HANG = '{ drops, ties } = mid ? hangFlags(flags, k, { blocks: flagBlocks(drawn, cast, zoom) }) : { drops: new Map(), ties: [] }';
const ROW_OF = 'const h = old(fs.provinces?.get?.(`${row.p},${row.q}`)) ? freshRow(String(row.id)) : row;';
const AFOOT = '((int(m.arriveBell) && !m.arrived) || (!!m.route && m.route.p === h.p && m.route.q === h.q && m.route.tile === h.tile))';
const WHENCE = 'const whence = (host, p, q, tile) => `${host}|${p},${q},${tile}`;', LEFT = 'if (int(arrive) && arrive >= bell - LEFT_BACK) gone.add(';
const OWN_ROW = 'if (!h || h.standing !== true || !int(h.p) || !int(h.q) || !onTile(h.tile) || afoot(h)) continue;', READY = 'ready: canAct(h, nowBell)';
const MIRROR = 'if (mirror) return mirror.state === 1 ? nation(mirror.faction) : null;', OVERVIEW = 'rec.siteKinds?.[site] !== 2 && rec.sites?.[site] === 1 ? nation(rec.owners?.[site]) : null;';
const SLIP = '} catch (e) { standing.length = 0; relations.of.clear(); try { warn?.(e); } catch { /* the caller\'s own note failed */ } }';
// (the texts of living/actors.mjs as unit 3a's mending left them, 2026-12-02: the survey is asked through `sees` — a
// number at "in sight" or above —, a place is `isPlace`, and an actor is put in the cast by `add`)
const CAST_SIGHT = 'if (!h.own && !sees(h.p, h.q, h.tile)) continue;', CAST_ORDER = 'order: Number.isInteger(h.order) && h.order >= 0 ? h.order : 0,';
const CAST_PLACE = 'if (!isPlace(h.p, h.q, h.tile) || told.has(String(h.id))) continue;';
const TRACE_PLACE = 'if (!isPlace(t?.p, t?.q, t?.tile) || ![t.bell, t.age].every(Number.isInteger) || t.age < 0) continue;';
const KEY = "key = `${tile}|${a.faction ?? 'x'}|${a.own ? 1 : 0}|${state ?? ''}`;", HOSTS = 'if (a.own || !a.garrison) add(';
const SEATS = '.sort((a, b) => text(a.tile, b.tile) || a.order - b.order || (a.own === b.own ? 0 : a.own ? -1 : 1) ||';
const PLACED_FIRST = '.sort((a, b) => (a.own === b.own ? 0 : a.own ? -1 : 1) || a.y - b.y || a.x - b.x)) {', DROP = 'const drop = (t.home ? FLAG.home : FLAG.drop) * k, seats';
const ROW = 'const row = FLAG_ROWS.find(r => !lies({ ...box, y: box.y + r * pitch }, t.tile, r)) ?? 0;', TIES = 'if (row !== 0) ties.push(';
// (since 2026-12-07 a row keeps clear of the marks of the ground too: what is tried, and the box of what the ground drew)
const LIES = 'const lies = (b, tile, row) => placed.some(o => over(b, o)) || marks.some(o => (row !== 0 || o.tile !== tile) && over(b, o));';
// (`FLAGGED`: since the first round of the independent review of unit 3d, 2026-12-07, which hosts have flags is worked
// out inside a guard — where it cannot be, it is told of and none has —; the rewrites of it are worded for that line)
const FLAGGED = "if (flags) { try { flagged = new Set(farFlags(cast, { lens }).filter(f => mid || f.state !== 'forming').flatMap(f => f.hosts)); } catch (e) { note(e); } }";
const ROAD_OF = "if (a.kind !== 'march' || !a.own || !(a.hexes?.length > 1)) continue;", RIM = 'if (f.own || dashed) { if (dashed) g.setLineDash?.([3 * k, 2 * k]);';
const GATE = "if (lod === 'tile' || !farWordsNow()) return;", NOW_ON = 'const farWordsNow = () => !!map.stage && !map.openHold && !map.piece;';
const FAR_PASS = 'const farPass = mapped ?? map.labelPass?.(z, true) ?? null;';
// (the page's call of the far flags' painter, both its lines — since 2026-12-07 with the picture's lens, the viewer the
// marks take and each Province's relations; since the second round of the independent review of unit 3d, the same
// day, with the page's `warn`: the painter tells of a flag it cannot draw and no longer throws)
const LAY = 'paintFarFlags(g, cast, { zoom: z, lod, drawn, pass: farPass, lens: model?.lens ?? null,\n        viewer: rel?.viewer ?? null, relationsAt: rel?.of ? (p, q) => rel.of.get(`${p},${q}`) ?? 0 : null, warn });';
const WORDS = 'paintFarWords(g, cast, { zoom: z, lod, drawn, pass: farPass, seen: seenAt, size: { w: W, h: H }, marks, warn });', TOKENS = 'tokens: near ? map.art?.tokens ?? null : null, warn, far: !near, fought });';
const BORDERS_ON = "if (bordersHow !== '0' && lens === 'realm') { try { paintBorders(", HOW = "how: bordersHow === 'one' || bordersHow === 'two' ? bordersHow : '', drawn, warn });";
// (the three lines of living/index.mjs that paint a far picture's ground: the borders, a note, the other marks)
const BORDER_LINE = `    ${BORDERS_ON}ctx, st, cast, { faction: Number.isInteger(model?.viewerFaction) ? model.viewerFaction : null, ${HOW} } catch (e) { warn(e); } }`;
const FLAGS_NOTE = "    // (`flags`: whether this picture's hosts get their flags, later, on the canvas of the words — `paintFarOver`)";
const AFAR_LINE = '    try { n = paintAfar(ctx, st, cast, { marks, faction: Number.isInteger(model?.viewerFaction) ? model.viewerFaction : null, standAt: (x, y) => map.standAt?.(x, y) ?? null, drawn, flags: farWordsNow(), warn }); } catch (e) { warn(e); }';
const TOOTH_H = 'const h = line.out ? Math.min(BORDER.tooth * px, deep) : BORDER.tooth * px;', TEETH = 'for (const tooth of teethOf(on, { per: teeth.per, every: teeth.every, h, out: line.out, short: RADIUS / 2, foot: BORDER.foot * px })) { const [f0, tip, f1] = tooth.map(onBoard);';
const ONE_LINE = "if (how === 'one' || !fit) return [{ ...(border.ours < border.theirs ? ours : theirs), of: 'one', inset: BORDER.one }];";
const QUIET = "if (how !== 'two' && border.theirs === STANCE.pass && border.ours === STANCE.pass) return";
const STEP = 'if (w - castAt < CAST_EVERY_MS && near === castNear) return;', FOUND = '    try { markFound(fs); } catch (e) { warn(e); }\n';
// (the third step: texts of living/traces.mjs, living/afar.mjs and living/index.mjs more than one rewrite replaces)
// (`FOUGHT`: since 2026-12-07 — the far views made anew — whether the record says a number is not asked apart: a
// number it does not say is never less than another, nor another than it. The rewrites of K04–K08 and Q07 named the
// line as it was before that day until the implementer's `--stale`, after the mending of the second round of the
// independent review of unit 3d, found them stale)
const FOUGHT = '(a.fate === DESTROYED ? !(came < HALF) : left < came)', SEEN = 'seen: level >= 3,', TOLD = 'if (!mine && !t.seen) continue;';
const WANTED = 'wanted = ownLand.has(`${pv.p},${pv.q}`) || !!reads(pv.p, pv.q);', GONE = 'const gone = T => bell > lastAsk(T) || bell < T;', LAST_ASK = 'const lastAsk = T => earliest(T) + turns - 1 + LATE_TURNS;';
const SHOWN = 'if (bell > c.from + turns - 1 || bell < c.bell) { if (bell > lastAsk(c.bell)) judged.delete(key); continue; }', MOMENT = 'd = s > 0 ? turnOf?.(s) ?? null : null;';
const HELD_ROW = 'if (h.world !== world || h.viewer !== who || gone(T)) continue;', FORGET = 'judged.clear(); asked.clear(); ownEver.clear(); ownLand.clear();';
const LET_GO = 'asked.delete(key); if (!gone(w.bell)) judged.set(key, { ...w, from: earliest(w.bell), tiles: [], unread: true }); continue; }';
const FROM_OF = 'return int(d) && d > T ? d : T + DECIDED_AFTER;', LANDS = 'for (const [k, at] of ownLand) if (bell - at > turns + DECIDED_AFTER || bell < at) ownLand.delete(k);';
const TRACE_AT = 'const i = mid ? 0 : 1, r = (mid ? TRACE.r : TRACE.rWorld) * px, x = p.x - (mid ? 0 : TRACE.leftWorld * px), y = p.y - (mid ? TRACE.up : TRACE.upWorld) * px;';
const FADE = 'ctx.globalAlpha *= TRACE.fade[Math.min(age, TRACE.fade.length - 1)];', GOLD = 'if (a.own) { burst(); ctx.fillStyle = YOURS.gold;', GUARD = 'if (mid) { const gx = hx + (tx - hx) * 0.3,';
const TURNED = 'if (b !== null && b !== traceBell) { castAt = -Infinity; map.tick?.(); }', TRACES_OF = "traceBell = drawn.some(d => d.part === 'far:trace') || fought.ahead() > 0 ? castBell : null;";
// (`READS`: since the second round of the independent review of unit 3d, 2026-12-07, a survey with no word for a
// Province reads the Province as its word for a place asked of it says — a page with no survey, none)
const HANDED = "clashOf: typeof model?.clashOf === 'function' ? (p, q) => model.clashOf(p, q) : null, sight,", READS = "reads: (p, q) => (typeof survey?.province === 'function' ? survey.province(p, q)?.max >= 3 : !fog && sight(p, q) >= 3)";
const TRACE_ACTOR = "add({ id: `trace:${t.p},${t.q},${t.tile}`, kind: 'trace', own: !!t.own, faction: null, place: { p: t.p, q: t.q, tile: t.tile }, bell: t.bell, age: t.age,";
// (the mending of what the fourth check found: texts of living/traces.mjs, living/afar.mjs and living/index.mjs more
// than one rewrite replaces)
const NO_FIGHT = 'if (!(Number(sum.engagements) > 0)) { judged.set(key, { ...w, from: earliest(sum.bell), tiles: [], unread: true }); continue; }';
const NOT_READ = 'if (wanted) asked.set(key, w);', OWN_RECORD = 'if (!had || had.unread) judge(key, { p: h.inputs.p, q: h.inputs.q, bell: T }, h.inputs);';
const VILLAGE = 'for (const c of judged.values()) for (const t of c.tiles) if (!t.village && mineAt.has(`${c.p},${c.q},${t.tile}`)) t.village = true;';
const MINE = 'const ownAt = t => t.village || t.fought.some(id => ownEver.has(id));', LISTED = 'const mineAt = new Set([...(ownTiles ?? [])].map(String));';
const AHEAD = 'return d <= bell + 1 ? d : Math.max(T + 1, bell);', NOT_YET = 'if (bell < c.from) { if (c.tiles.some(t => t.seen || ownAt(t))) ahead++; continue; }', NO_MOMENT = 'return Math.min(earliest(T), Math.max(T + 1, bell));';
const CUT = 'return px < 0 || py < 0 || px + w > size.w || py + h > size.h ? null : move;', IN_PICTURE = 'if (!inPicture(s)) continue;';
const IN_OF = 'const inPicture = s => !!s && s.x >= 0 && s.y >= 0 && s.x <= size.w && s.y <= size.h;', CART_IN = 'if (!at || (sized && !inPicture(seen(at.x, at.y)))) continue;';
const TRACE_AGE = 'age: bell - c.from, own: mine });';
const BLOCK = 'const move = room(at, { x: at.x - wide / 2, y: at.y + FAR_WORDS.under * k, w: wide, h: high });', BLOCK_Y = 'let y = at.y + FAR_WORDS.under * k + move.dy;';
const LINE = "const box = paintBellTag(g, at.x + move.dx, y, line.text, { zoom, place: 'below', gap: 0, anchor: at, pass, size: FAR_WORDS.size, alpha, ...(FACTION_COLORS[line.by] ? { accent: FACTION_COLORS[line.by] } : {}) });";
const HUSH = 'const alpha = lines.length === 1 && a.theirs === 1 && a.ours === 1 ? FAR_WORDS.quiet : 1;', HIGH = 'high = plates.reduce((sum, p) => sum + p.th, 0) + FAR_WORDS.stack * k * (lines.length - 1);';
const SEAL_LAY = 'const text = sealText(a), box = lay(from.x, from.y, text, { gap: FAR_WORDS.seal, anchor: from });', SEAL_ROW = '      seals.push({ a, from, d, turn: Number.isInteger(a.arriveBell) ? a.arriveBell : 0 });\n    } catch (e) { note(e); }';
const MARKS = "marks = lod === 'province' ? [...farMarkBoxes(drawn, z), ...warningBoxes(model?.threats, { zoom: z, label: model?.threatLabel, g })] : [];";
const TAKEN = 'if (pass?.block) for (const b of marks ?? []) { try { if (b) pass.block(b.ax, b.ay, { x: b.x, y: b.y, w: b.w, h: b.h }); } catch (e) { note(e); } }';
const RING = 'const r = Math.max(RADIUS * 1.3, 18 * k) * 1.12;', WARN_BOX = 'h: Math.max(2 * r, r + r * 0.78 + (tw > 0 ? (4 + 18) * k : 0)) });', CART_BOX = 'const u = Math.max(RADIUS * 0.95 * 1.25, AFAR.cart * k);';
const SEAL_BOX = "if (d.part === 'far:seal') disc(d, d.part, d.x, d.y - RADIUS * 0.5, (AFAR.badge + 1) * k);";
// (blocks of the code as it stands, for the rewrites that move one whole: the painter's three blocks of lines that
// yield — the departures', the caravans', the borders' —, and the page's lines from the flags to the words. Where a
// mark of a block is gone its text is one no file has, and the rewrite is STALE)
const between = (file, from, to) => { const src = readFileSync(path.join(ROOT, FRONTIER, file), 'utf8'), a = src.indexOf(from), b = a < 0 ? -1 : src.indexOf(to, a); return b < 0 ? `(a mark of this block is gone: ${from.trim().slice(0, 40)})` : src.slice(a, b); };
const CARTS_AT = "  // ---- a caravan of the viewer's own:", LANDS_AT = "  // ---- the nations' borders:";
// (the far flag's painter at the middle distance, line by line: its dark back, the paleness of a body that does not
// stand yet, its face, its figures, the dark dot of a flag of more hosts than one — and the block from the back to the
// figures, whole. Since the first round of the independent review of unit 3d, 2026-12-07, a flag is drawn inside a
// `try` that gives its `save` back in a `finally`, its lines indented ten: the texts are of those lines. Until the
// mending of the second round of that review, they were of six — the lines as they had stood —: the texts of more
// than one line named nothing (the implementer's `--stale` found them), and the block ended four spaces into the line
// after it, as a mark of six spaces is found once in a line of ten (A19: found by reading, as `--stale` cannot))
const FLAG_BACK = "          g.beginPath(); g.roundRect?.(x - FLAG.back * k, y - FLAG.back * k, w + 2 * FLAG.back * k, h + FLAG.foot * k, 6 * k); g.fillStyle = '#1a1d22'; g.fill();\n";
const FLAG_PALE = '          if (dashed) g.globalAlpha *= 0.78;\n';
const FLAG_FACE = '          g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;\n';
const FLAG_WRITE = '          g.fillText?.(text, body + wb / 2 - (f.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);\n';
const FLAG_DOT = "if (f.n > 1) { g.fillStyle = '#1a1d22'; g.beginPath(); g.arc(x + w - 1 * k, y + 1 * k, 8 * k, 0, TAU); g.fill(); g.fillStyle = '#fffaf0';";
const FLAG_BLOCK = between(AF, FLAG_BACK, '          // more than one host: their number in a small dot');
// (…and how a flag's picture opens and ends: its `save` with how its figures are aligned, and its `restore` after the pip)
const FLAG_OPEN = "        g.save();\n        try {\n          g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash?.([]);\n" + FLAG_BACK;
const FLAG_END = '          if (f.own && f.ready && f.state === null) paintActPip(g, x - 1 * k, y - 1 * k, k);\n        } finally { g.restore(); }\n';
const flagOpens = more => FLAG_OPEN.replace('        try {\n', `        try {\n          ${more}\n`);
// (since 2026-12-07 the caravans' block is the last: the lands' block after it left the far views)
const SEAL_LINES = between(AF, '  const seals = [];\n', CARTS_AT), CART_LINES = between(AF, CARTS_AT, '  return n;\n}\n'), LAND_LINES = between(AF, LANDS_AT, '  return n;\n}\n');
const LAID = between(IX, `      ${LAY}\n`, '    } finally {\n      g.restore();\n      disarmUpright(g);');
// (the painter's lines from the one that takes the marks in the pass to the end of the march's own line)
const TO_MARCH = between(AF, `  ${TAKEN}\n`, "  // (what is laid first has the room: after the march's own line");
const CUT_AT = 'const px = a.x + (box.x + move.dx - anchor.x) * zoom, py = a.y + (box.y + move.dy - anchor.y) * zoom,';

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
  ['F08', FA, 'a Province record held for two turns is still told (off by one)', OLD, 'const old = env => bellAt(genesisTs, foundAt.get(env) ?? now) < bell - SEEN_MAX_AGE - 1;'],
  ['F09', FA, 'a mustered host with no turn said (fromBell 0) is told as standing, not forming', 'forming: h.state === 2 && !(int(h.fromBell) && h.fromBell > 0 && h.fromBell <= bell) }, place]);', 'forming: h.state === 2 && !(int(h.fromBell) && h.fromBell <= bell) }, place]);'],
  ['F10', FA, 'another\'s host whose stamina the roster does not say is given 120', 'stamina: steady(h.staminaValue),', 'stamina: Number(h.staminaValue ?? 120),'],
  ['F11', FA, 'a host of the viewer\'s own NATION is listed wherever it stands (sight is asked of other nations only)', SIGHT, 'if (h.faction !== viewerFaction && sight(pv.p, pv.q, h.tile) < 3) return;'],
  ['F12', FA, 'a Province\'s sites are asked as a plain list only (a decoded Province has a typed array): no village is found', "const site = typeof pv.sites?.indexOf === 'function' ? pv.sites.indexOf(tile) : -1;", 'const site = Array.isArray(pv.sites) ? pv.sites.indexOf(tile) : -1;'],
  ['F13', FA, 'the hosts that left: the public log is not read (the page\'s list of departures on the road alone)', LEFT, 'if (false) gone.add('],
  ['F14', FA, '"can be ordered" is asked without the host\'s rest (readyBell taken as 0)', READY, 'ready: canAct({ ...h, readyBell: 0 }, nowBell)'],
  ['F15', FA, 'of the viewer\'s own rows only those the roster has as state 1 stand (a host mustered for THIS turn is left out)', OWN_ROW, 'if (!h || h.state !== 1 || !int(h.p) || !int(h.q) || !onTile(h.tile) || afoot(h)) continue;'],
  // (the implementer's, of the first step)
  ['M12', FA, 'another\'s host is listed whatever the survey says of its tile', `        ${SIGHT}\n`, ''],
  ['M13', FA, 'sight is asked of the province, not of the tile', SIGHT, 'if (sight(pv.p, pv.q) < 3) return;'],
  ['M14', FA, 'sight level 2 (seen before) is enough', SIGHT, 'if (sight(pv.p, pv.q, h.tile) < 2) return;'],
  ['M15', FA, 'sight is asked of another tile (the entry\'s place in the roster)', SIGHT, 'if (sight(pv.p, pv.q, place) < 3) return;'],
  ['M16', FA, 'the viewer\'s own host is told a second time, as another\'s', ' || !onTile(h.tile) || ownIds.has(String(h.id))) return;', ' || !onTile(h.tile)) return;'],
  ['M17', FA, 'a Province record of any age is told', `      ${AGE}\n`, ''],
  ['M18', FA, 'a host that has set out (state 3) is told as standing', '(h.state !== 1 && h.state !== 2)', '(h.state < 1 || h.state > 3)'],
  ['M19', FA, 'troops in thousandths are told as troops', 'const troops = Math.floor(Number(h.troops) / 1000);', 'const troops = Math.floor(Number(h.troops));'],
  ['M20', FA, 'a row of the viewer\'s own that does not stand is told', OWN_ROW, 'if (!h || !int(h.p) || !int(h.q) || !onTile(h.tile) || afoot(h)) continue;'],
  ['M21', FA, 'garrison is said of every host on a held village, whoever holds it', 'garrison: lord !== null && lord === h.faction,', 'garrison: lord !== null,'],
  ['M37', FA, 'a host that has set out still has its flag where it left', '        if (gone.has(whence(h.id, pv.p, pv.q, h.tile))) return;\n', ''],
  ['M38', FA, 'on a tile some host has left, no host is told any more', WHENCE, 'const whence = (host, p, q, tile) => `${p},${q},${tile}`;'],
  ['M41', FA, 'the Province\'s mirror of a site is not read', 'const mirror = pv.siteMirror?.[site] ?? null;', 'const mirror = null;'],
  ['M42', FA, 'a village in its mirror is its nation\'s whatever its state (also one taken down)', MIRROR, 'if (mirror) return nation(mirror.faction);'],
  // (the mending's)
  ['N01', FA, 'the age of a Province record is read from the turn the record carries (the rule before the mending: with a herald, the turn its Province was last resolved through)', OLD, 'const old = env => int(env?.bell) && env.bell < bell - SEEN_MAX_AGE;'],
  ['N02', FA, 'every look at a record counts as finding it: no record ever grows old', "if (env && typeof env === 'object' && !foundAt.has(env)) foundAt.set(env, now);", "if (env && typeof env === 'object') foundAt.set(env, now);"],
  ['N03', FA, 'the making of the facts does not look at the records itself: without the once-a-second look no record ever grows old', '  markFound(fs, now);\n', ''],
  ['N04', FA, 'a free city (the overview\'s kind 2) is read as its "holder\'s" village', OVERVIEW, 'rec.sites?.[site] === 1 ? nation(rec.owners?.[site]) : null;'],
  ['N05', FA, 'a site the overview does not have as a held village (free, a camp) is read as its "holder\'s" village', OVERVIEW, 'rec.siteKinds?.[site] !== 2 ? nation(rec.owners?.[site]) : null;'],
  ['N06', FA, 'a march of the log is read for the tile its host left only while it is on the road (one that has arrived, sealed, keeps its flag where it left)', LEFT, 'if (int(arrive) && arrive > bell) gone.add('],
  ['N07', FA, 'a march of the log is read for the tile its host left for a turn longer than the seals are told', LEFT, 'if (int(arrive) && arrive >= bell - LEFT_BACK - 1) gone.add('],
  ['N08', FA, 'the page\'s own list of the departures on the road is not read for the tiles their hosts left', 'const gone = new Set(departures.map(d => whence(d.host, d.p, d.q, d.tile)));', 'const gone = new Set();'],
  ['N09', FA, 'the viewer\'s own host on a march keeps its flag where it set out (the board\'s marches are not asked)', OWN_ROW, 'if (!h || h.standing !== true || !int(h.p) || !int(h.q) || !onTile(h.tile)) continue;'],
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
  ['N20', FA, 'a slip in the list of hosts is not told of', SLIP, '} catch { standing.length = 0; relations.of.clear(); }'],
  ['N22', FA, 'the overview is asked of the first province it lists, whichever it is', 'const rec = o?.provinces?.find?.(x => x.p === pv.p && x.q === pv.q);', 'const rec = o?.provinces?.[0];'],
  ['N53', FA, 'a look at the records before the page knows the chain\'s time counts as finding them at second 0: their hosts are left out from the first cast on', '  if (!(now > 0)) return;\n  for (const env of fs?.provinces?.values?.() ?? [])', '  for (const env of fs?.provinces?.values?.() ?? [])'],
  ['N54', FA, 'an arrival of the viewer\'s own on a tile number that is no tile is listed', 'if (!int(a.p) || !int(a.q) || !onTile(a.tile) || listed.some(', 'if (!int(a.p) || !int(a.q) || listed.some('],
  ['N55', FA, 'a row of the viewer\'s own on a tile number that is no tile is listed', OWN_ROW, 'if (!h || h.standing !== true || !int(h.p) || !int(h.q) || afoot(h)) continue;'],
  ['N56', FA, 'another\'s host on a tile number that is no tile is listed', ' || !onTile(h.tile) || ownIds.has(String(h.id))) return;', ' || !int(h.tile) || ownIds.has(String(h.id))) return;'],
  ['N57', FA, 'the viewer\'s own host on its own village is not told as being in a village of its nation', 'own: true, ready: canAct(h, nowBell), home: !!h.home, garrison: !!h.home, forming: false }', 'own: true, ready: canAct(h, nowBell), home: !!h.home, garrison: false, forming: false }'],
  // ---------------------------------------------------------------- living/actors.mjs: the cast
  ['A01', AC, 'the cast asks sight of other NATIONS\' hosts only: a host of the viewer\'s own nation is an actor wherever the list has it', CAST_SIGHT, 'if (!h.own && h.faction !== facts.viewerFaction && !sees(h.p, h.q, h.tile)) continue;'],
  ['A02', AC, 'a host is "told already" by ANY march of the viewer\'s the facts hold — also one that is resolved', "const told = new Set(out.filter(a => a.kind === 'march' || a.kind === 'await' || a.kind === 'pending' || a.kind === 'forming').map(a => a.id.slice(a.id.indexOf(':') + 1)));", 'const told = new Set((facts.marches ?? []).map(m => String(m.host)).concat((facts.hosts ?? []).filter(h => h.forming).map(h => String(h.id))));'],
  ['A03', AC, 'the actor of a host carries no place in the order (0 for all): the flags of a tile sit by their numbers', CAST_ORDER, 'order: 0,'],
  ['M22', AC, 'another\'s host out of sight is an actor', `    ${CAST_SIGHT}`, '    if (false) continue;'],
  ['M23', AC, 'the cast asks sight of the province alone', CAST_SIGHT, 'if (!h.own && !sees(h.p, h.q)) continue;'],
  ['M24', AC, 'a host on the road is also a host that stands', ' || told.has(String(h.id))) continue;', ') continue;'],
  ['M25', AC, 'another\'s host carries whether it is ready', 'ready: !!h.own && !!h.ready,', 'ready: !!h.ready,'],
  ['M26', AC, 'a host carries where its list says it goes', "'Province.entries', host: String(h.id) } });", "'Province.entries', host: String(h.id) }, dest: h.dest ?? null });"],
  ['N23', AC, 'a tile number that is no tile of a Province makes an actor', CAST_PLACE, 'if (![h.p, h.q, h.tile].every(Number.isInteger) || told.has(String(h.id))) continue;'],
  ['N24', AC, 'the order is not counted again among the actors: a host that is no actor leaves a gap in it', '.forEach((a, i) => { a.order = i; });', '.forEach(() => {});'],
  ['N25', AC, 'the order is counted over all Provinces together', 'const k = `${a.place.p},${a.place.q}`; if (!ranked.has(k)) ranked.set(k, []); ranked.get(k).push(a); }', "const k = 'all'; if (!ranked.has(k)) ranked.set(k, []); ranked.get(k).push(a); }"],
  ['N26', AC, 'the viewer\'s own host that stands by its open seal names a roster as its record', "record: h.own && h.arrived ? 'ArrivalSlot' : 'Province.entries'", "record: 'Province.entries'"],
  ['N27', AC, 'another\'s host that a list calls "arrived" names the viewer\'s own kind of record', "record: h.own && h.arrived ? 'ArrivalSlot' : 'Province.entries'", "record: h.arrived ? 'ArrivalSlot' : 'Province.entries'"],
  ['N58', AC, 'a place in the order below 0 is kept as it is (a host with such a number sits before every other)', CAST_ORDER, 'order: Number.isInteger(h.order) ? h.order : 0,'],
  // ---------------------------------------------------------------- living/farflags.mjs: which hosts, their order, their rows
  ['P04', FF, 'one flag for the hosts of a nation on a tile whatever their state: a host that forms is counted with those that stand', KEY, "key = `${tile}|${a.faction ?? 'x'}|${a.own ? 1 : 0}`;"],
  ['P05', FF, 'a row of flags that hangs HIGHER than its tile is not tied to it', TIES, 'if (row > 0) ties.push('],
  ['P07', FF, 'the room a tile\'s row of flags takes is one flag wide, however many flags it has', 'w: (to - from + 2 * FLAG.back) * k, h };', 'w: (flagWidth(t.flags[0]) + 2 * FLAG.back) * k, h };'],
  ['P08', FF, 'the tiles are placed from the top of the picture down, the viewer\'s own no sooner than any other', PLACED_FIRST, '.sort((a, b) => a.y - b.y || a.x - b.x)) {'],
  ['P10', FF, 'a flag with no free row hangs in the farthest row, not in its own', ROW, 'const row = FLAG_ROWS.find(r => !lies({ ...box, y: box.y + r * pitch }, t.tile, r)) ?? 3;'],
  ['P11', FF, 'a row that hangs away is remembered at its OWN place, not where it hangs', 'placed.push({ ...box, y: box.y + row * pitch });', 'placed.push({ ...box });'],
  ['P13', FF, 'another nation\'s host that is still forming has no flag', HOSTS, 'if (a.own || (!a.garrison && !a.forming)) add('],
  ['P14', FF, 'the thin line of a row hung higher is drawn to the row\'s top edge, through the flag it ties', ': box.y + row * pitch + h });', ': box.y + row * pitch });'],
  ['M27', FF, 'a garrison of another player has a flag', HOSTS, 'if (true) add('],
  ['M28', FF, 'the viewer\'s own and its nation\'s other hosts are one flag', KEY, "key = `${tile}|${a.faction ?? 'x'}|${state ?? ''}`;"],
  ['M30', FF, 'the flag\'s top is at the tile\'s middle', DROP, 'const drop = (t.home ? FLAG.home : 0) * k, seats'],
  ['M31', FF, 'a village of the viewer\'s own hangs its flags as any tile', DROP, 'const drop = FLAG.drop * k, seats'],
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
  ['N60', FF, 'a tile counts as the viewer\'s own for its place when the LAST of its flags is', 't.flags.push(f); t.own ||= !!f.own; t.home ||= !!f.home;', 't.flags.push(f); t.own = !!f.own; t.home ||= !!f.home;'],
  ['N61', FF, 'two rows that only touch are taken to lie on each other', 'b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y', 'b.x <= o.x + o.w && b.x + b.w >= o.x && b.y <= o.y + o.h && b.y + b.h >= o.y'],
  ['N62', FF, 'a flag is "at home" when the LAST of its hosts is', 'g.ready ||= !!a.ready; g.home ||= !!a.home;', 'g.ready ||= !!a.ready; g.home = !!a.home;'],
  ['N63', FF, 'a village\'s row hangs under its picture only when the LAST of its flags is the one at home', 't.flags.push(f); t.own ||= !!f.own; t.home ||= !!f.home;', 't.flags.push(f); t.own ||= !!f.own; t.home = !!f.home;'],
  // ---------------------------------------------------------------- living/afar.mjs: the painters
  ['P01', AF, 'the gold dashed line is laid over the part of the road the march HAS walked', 'ctx.setLineDash?.(mid ? [7 * px, 5 * px] : []);\n        if (tracePath(ctx, path, share, 1)) ctx.stroke();', 'ctx.setLineDash?.(mid ? [7 * px, 5 * px] : []);\n        if (tracePath(ctx, path, 0, share)) ctx.stroke();'],
  ['P02', AF, 'the ring is drawn at the road\'s START', 'const end = pts[pts.length - 1], f = a.faction ?? 6;', 'const end = pts[0], f = a.faction ?? 6;'],
  ['P03', AF, 'the arrowhead points the way the march came from', 'ux = (at.dx ?? 1) / way, uy = (at.dy ?? 0) / way;', 'ux = -(at.dx ?? 1) / way, uy = -(at.dy ?? 0) / way;'],
  ['P06', AF, 'the words of a march are written for any march in the cast, the viewer\'s own or not', `${ROAD_OF}\n    try {\n      const at = marchPoint(a), text = marchTagText(`, "if (a.kind !== 'march' || !(a.hexes?.length > 1)) continue;\n    try {\n      const at = marchPoint(a), text = marchTagText("],
  ['P09', AF, 'on the world chart only a host that STANDS has a pennon (none for the viewer\'s own that has arrived)', "if (f.state === 'forming') continue;", 'if (f.state !== null) continue;'],
  ['P12', AF, 'where the road changes from "been" to "to go": the march\'s raw share, not where its arrowhead stands', 'const pts = path.pts, share = shareOn(path, at);', 'const pts = path.pts, share = Math.max(0, Math.min(1, a.share ?? 0));'],
  ['P15', AF, 'the viewer\'s own flag that does not stand yet has a whole gold rim (the dashed rim is for other nations\' only)', RIM, 'if (f.own || dashed) { if (dashed && !f.own) g.setLineDash?.([3 * k, 2 * k]);'],
  ['M29', AF, 'a road is drawn of a march that is not the viewer\'s own', `${ROAD_OF}\n    try {\n      const path = smoothPath(`, "if (a.kind !== 'march' || !(a.hexes?.length > 1)) continue;\n    try {\n      const path = smoothPath("],
  ['M35', AF, 'the flags of one tile are stacked, not side by side', 'x = f.x + f.left * k, body = f.x + f.body * k, w = flagWidth(f) * k, wb = FLAG.w * k, h = FLAG.h * k, y = f.y + (hung?.y ?? FLAG.drop * k);', 'x = f.x + (-FLAG.w / 2 - (f.rel ? FLAG_MARK.pocket : 0)) * k, body = f.x - FLAG.w / 2 * k, w = flagWidth(f) * k, wb = FLAG.w * k, h = FLAG.h * k, y = f.y + (hung?.y ?? FLAG.drop * k) + f.i * 24 * k;'],
  ['M36', AF, 'the viewer\'s own pennon has no gold at its foot', 'if (f.own) { g.fillStyle = gold; g.beginPath(); g.ellipse?.(x, y, 3 * k, 1.7 * k, 0, 0, TAU); g.fill(); }', ''],
  ['M44', AF, 'every flag has a rim', RIM, 'if (true) { if (dashed) g.setLineDash?.([3 * k, 2 * k]);'],
  ['M45', AF, 'the gold rim is another nation\'s too', 'g.strokeStyle = f.own ? gold : on; g.lineWidth = (f.own ? FLAG.rim : 1.2) * k;', 'g.strokeStyle = gold; g.lineWidth = FLAG.rim * k;'],
  ['M46', AF, 'the pip is on every flag of the viewer\'s own', 'if (f.own && f.ready && f.state === null) paintActPip(', 'if (f.own) paintActPip('],
  ['M47', AF, 'the world chart writes the flags with their figures too', "const k = 1 / zoom, mid = lod === 'province';\n  let n = 0;\n  const note = e =>", 'const k = 1 / zoom, mid = true;\n  let n = 0;\n  const note = e =>'],
  ['M48', AF, 'the march\'s line is said on the world chart too', "if (!g?.save || !(zoom > 0) || lod !== 'province') return 0;", 'if (!g?.save || !(zoom > 0)) return 0;'],
  ['M49', AF, 'the arrowhead is said to stand at the road\'s start', "drawn?.push({ id: a.id, part: 'far:march', x: at.x, y: at.y, share,", "drawn?.push({ id: a.id, part: 'far:march', x: pts[0].x, y: pts[0].y, share,"],
  ['N37', AF, 'a host\'s opened seal is drawn beside its flag (the picture\'s flags are not asked)', FLAGGED, 'if (flags) { try { flagged = null; } catch (e) { note(e); } }'],
  ['N38', AF, 'a host\'s opened seal is left out in a picture that lays NO flags too: the host has neither', FLAGGED, FLAGGED.replace('if (flags) { try {', '{ try {')],
  ['N39', AF, 'the opened seal of a host that has NO flag (it is in a village of its own nation, or has no troops said) is left out', FLAGGED, FLAGGED.replace("new Set(farFlags(cast, { lens }).filter(f => mid || f.state !== 'forming').flatMap(f => f.hosts))", "new Set(cast.filter(a => a.kind === 'host').map(a => a.id))")],
  ['N40', AF, 'on the world chart the opened seal makes way for a flag that is not drawn there (a host that forms has no pennon)', FLAGGED, FLAGGED.replace(".filter(f => mid || f.state !== 'forming')", '')],
  ['N41', AF, 'the opened seal of host 77 makes way for the flag of host 770 (a number is matched by its beginning)', "flagged?.has(`host:${a.id.slice('landed:'.length)}`)", "[...(flagged ?? [])].some(id => id.startsWith(`host:${a.id.slice('landed:'.length)}`))"],
  ['N42', AF, 'a road that cannot be drawn is left out without a word', '    } catch (e) { note(e); }\n  }\n\n  // ---- a village\'s building going up', '    } catch { /* not told */ }\n  }\n\n  // ---- a village\'s building going up'],
  ['N43', AF, 'a row of flags that hangs away has no thin line to its tile on the picture', 'for (const t of ties) {', 'for (const t of []) {'],
  ['N44', AF, 'a flag that does not stand yet is written as whole as one that stands', 'if (dashed) g.globalAlpha *= 0.78;', 'if (false) g.globalAlpha *= 0.78;'],
  ['N45', AF, 'the viewer\'s own flag with no stamina said has a full bar', 'if (f.stamina !== null) {', 'if (f.stamina !== null || f.own) {'],
  // ---------------------------------------------------------------- living/index.mjs: the page's calls
  ['I01', IX, 'the far step always makes a label pass of its own (the map\'s pass of this picture, with the map\'s own words in it, is not used)', FAR_PASS, 'const farPass = map.labelPass?.(z, true) ?? null;'],
  ['I02', IX, 'a pass the far step made itself is left as "the frame\'s pass" for the next picture', `      ${FAR_PASS}\n      framePass = null;\n`, `      ${FAR_PASS}\n`],
  ['I03', IX, 'the map\'s last tokens are handed to the facts from afar too (a host the map "shows" by tokens of some time ago loses its opened seal)', TOKENS, 'tokens: map.art?.tokens ?? null, warn, far: !near, fought });'],
  ['I04', IX, 'a pass the map made at ANOTHER zoom is used for the far words', 'const mapped = framePass && framePass.z === z ? framePass.pass : null;', 'const mapped = framePass ? framePass.pass : null;'],
  ['I05', IX, 'the far step\'s own pass is made without the screen (no bounds, none of the page\'s own things over the map)', `${FAR_PASS}\n      framePass = null;\n`, 'const farPass = mapped ?? map.labelPass?.(z, false) ?? null;\n      framePass = null;\n'],
  ['I07', IX, 'the far step asks for no frames for the viewer\'s own march (only carts move from afar)', "drawn.some(d => d.part === 'far:cart' || d.part === 'far:march')", "drawn.some(d => d.part === 'far:cart')"],
  ['M01', IX, 'the far flags are laid in the tile view too', GATE, 'if (!farWordsNow()) return;'],
  ['M02', IX, 'the far flags are laid while a set piece has the stage', NOW_ON, 'const farWordsNow = () => !!map.stage && !map.openHold;'],
  ['M03', IX, 'the far flags are laid while the opening holds the board', NOW_ON, 'const farWordsNow = () => !!map.stage && !map.piece;'],
  ['M04', IX, 'the far flags are laid on a map without its canvas of words', NOW_ON, 'const farWordsNow = () => !map.openHold && !map.piece;'],
  ['M05', IX, 'the flags\' room is not taken in the label pass', LAY, LAY.replace('pass: farPass', 'pass: null')],
  ['M06', IX, 'the march\'s line is placed without the pass the flags are in', WORDS, WORDS.replace('pass: farPass', 'pass: null')],
  ['M07', IX, 'the far flags are written 200 px to the right of where the board shows their tiles', 'const seenAt = (wx, wy) => T.toBox((wx - v.x) * z + W / 2, (wy - v.y) * z + H / 2);', 'const seenAt = (wx, wy) => T.toBox((wx - v.x) * z + W / 2 + 200, (wy - v.y) * z + H / 2);'],
  ['M08', IX, 'the far flags are written at the flat place, not where the tilted board shows their tiles', 'armUpright(g, { place: seenAt, zoom: z, ratio: dpr,', 'armUpright(g, { place: (wx, wy) => ({ x: (wx - v.x) * z + W / 2, y: (wy - v.y) * z + H / 2 }), zoom: z, ratio: dpr,'],
  ['M09', IX, 'the canvas of the words is not given back after a far picture', `      ${WORDS}\n    } finally {\n      g.restore();\n      disarmUpright(g);\n      g.setTransform(dpr, 0, 0, dpr, 0, 0);`, `      ${WORDS}\n    } finally {\n      g.restore();\n      disarmUpright(g);`],
  ['M10', IX, 'the far step is never called', 'finally { try { paintFarOver(v, size, lod); } catch (e) { warn(e); } }', 'finally { }'],
  ['N46', IX, 'the far ground is told that no flags are laid: a host with a flag has its opened seal beside it', 'drawn, flags: farWordsNow(), lens: model?.lens ?? null, warn });', 'drawn, flags: false, lens: model?.lens ?? null, warn });'],
  ['N47', IX, 'the far ground is told that flags are laid when they are not (a set piece on the stage): a host has neither flag nor opened seal', 'drawn, flags: farWordsNow(), lens: model?.lens ?? null, warn });', 'drawn, flags: true, lens: model?.lens ?? null, warn });'],
  ['N48', IX, 'a slip in the facts\' list of hosts is not handed to the page\'s own note', TOKENS, 'tokens: near ? map.art?.tokens ?? null : null, far: !near, fought });'],
  ['N49', IX, 'the cast is kept across the step between the tile view and a far one (a fifth of a second: an opened seal beside the map\'s own token)', STEP, 'if (w - castAt < CAST_EVERY_MS) return;'],
  ['N50', IX, 'the page takes no look at its records once a second: a record read while nothing is drawn is counted from the next picture', FOUND, ''],
  ['N51', IX, 'taken off, the living map\'s once-a-second look at the records goes on', '      if (foundTick) globalThis.clearInterval?.(foundTick);\n', ''],
  ['N52', IX, 'the cast is made again with every picture (never kept a fifth of a second)', STEP, 'if (false) return;'],
  // ================================================================ the second step: the nations' borders by their stances
  // (the implementer's, written with the step: B the rules, C the cast, D the page's records, E the painter, G the page's call)
  ['B01', BO, 'a Province\'s outline is walked the other way round (the land on the left hand): every line runs outside the land it speaks of', 'rim.push(Object.freeze({ a: Object.freeze({ x: mx + uy * half, y: my - ux * half }), b: Object.freeze({ x: mx - uy * half, y: my + ux * half }), to:', 'rim.push(Object.freeze({ b: Object.freeze({ x: mx + uy * half, y: my - ux * half }), a: Object.freeze({ x: mx - uy * half, y: my + ux * half }), to:'],
  ['B02', BO, 'a tile\'s edge is drawn a little short: the outline\'s edges do not meet at the corners', 'const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, half = RADIUS / 2;', 'const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, half = RADIUS / 2.2;'],
  ['B03', BO, 'every edge of every tile of a Province is taken for its outline', '      if (n.p === p && n.q === q) continue;\n', ''],
  ['B04', BO, 'the edges between two Provinces of one land are drawn as its outline too', 'if (!inside.has(e.to)) from.set(cornerKey(e.a), e);', 'from.set(cornerKey(e.a), e);'],
  ['B05', BO, 'a land\'s hole has no outline (only loops longer than a Province\'s own are kept)', 'if (loop.length > 2) loops.push(Object.freeze(loop));', 'if (loop.length > 60) loops.push(Object.freeze(loop));'],
  ['B06', BO, 'the lines are moved OUT of the land (to the left hand of the walk)', 'const right = d => ({ x: -d.y, y: d.x });', 'const right = d => ({ x: d.y, y: -d.x });'],
  ['B07', BO, 'a line\'s corners are not mitred: it runs nearer the rim at every corner than it says', 'k = d / (1 + n0.x * n1.x + n0.y * n1.y);', 'k = d / 2;'],
  ['B08', BO, 'teeth said to point out of the land point into it, and the other way round', 's = out ? -h : h;', 's = out ? h : -h;'],
  ['B09', BO, 'one tooth a side however many are asked for', 'const count = per > 1 && len / per < foot ? 1 : per;', 'const count = 1;'],
  ['B10', BO, 'the table is read the other way round: what B has declared of A is taken for what A has of B', 'const v = Array.isArray(stances[0]) ? stances[n]?.[f] : stances[n * 6 + f];', 'const v = Array.isArray(stances[0]) ? stances[f]?.[n] : stances[f * 6 + n];'],
  ['B11', BO, 'a value of the table that is no stance is read as war', 'return v === 0 || v === 1 || v === 2 ? v : null;', 'return v === 0 || v === 1 || v === 2 ? v : 0;'],
  ['B12', BO, 'a table that has not been read is read as war everywhere (as the walk reads it): saw-teeth round every nation\'s land', 'if (!stances || !Number.isInteger(n)', 'if (!stances) return 0;\n  if (!Number.isInteger(n)'],
  ['B13', BO, 'the viewer\'s own nation\'s land is given a border too', ' || c === viewer || !Number.isInteger(r.p)', ' || !Number.isInteger(r.p)'],
  ['B15', BO, 'what a nation has declared of the viewer\'s and what the viewer\'s has of it are swapped', 'const theirs = stanceIn(stances, nation, viewer), ours = stanceIn(stances, viewer, nation);', 'const ours = stanceIn(stances, nation, viewer), theirs = stanceIn(stances, viewer, nation);'],
  ['B16', BO, 'a nation of which the table says only one way is given a border all the same', 'if (theirs === null || ours === null) continue;', 'if (theirs === null && ours === null) continue;'],
  ['B18', BO, 'the inner line is in the colour of the nation whose land it is, not the viewer\'s nation\'s', 'inset: BORDER.ours, out: false, by: viewer };', 'inset: BORDER.ours, out: false, by: border.nation };'],
  ['B19', BO, 'the outer line shows what the VIEWER\'s nation has declared', "{ of: 'theirs', stance: border.theirs, kind: LINE_OF[border.theirs],", "{ of: 'theirs', stance: border.ours, kind: LINE_OF[border.ours],"],
  ['B20', BO, 'the single line shows the MILDER of the two stances', 'border.ours < border.theirs ? ours : theirs', 'border.ours > border.theirs ? ours : theirs'],
  ['B21', BO, 'the inner line\'s teeth point out of the land too', 'inset: BORDER.ours, out: false, by: viewer };', 'inset: BORDER.ours, out: true, by: viewer };'],
  ['B22', BO, 'war is drawn dotted and passage with teeth', "export const LINE_OF = Object.freeze(['teeth', 'dots', 'plain']);", "export const LINE_OF = Object.freeze(['dots', 'teeth', 'plain']);"],
  ['B23', BO, 'the "inner" line lies nearer the rim than the "outer"', 'theirs: 3.6, ours: 7.6,', 'theirs: 7.6, ours: 3.6,'],
  ['C01', AC, 'a border is an actor only where the viewer\'s survey says so (it is asked of a tile)', "    if (!Number.isInteger(b?.nation) || ![0, 1, 2].includes(b.theirs)", "    if (!sees(0, 0, 0) || !Number.isInteger(b?.nation) || ![0, 1, 2].includes(b.theirs)"],
  ['C02', AC, 'the actor has the two stances the wrong way round', 'theirs: b.theirs, ours: b.ours, land: b.land.map(String),', 'theirs: b.ours, ours: b.theirs, land: b.land.map(String),'],
  ['C03', AC, 'the actor holds the facts\' own list of Provinces', 'theirs: b.theirs, ours: b.ours, land: b.land.map(String),', 'theirs: b.theirs, ours: b.ours, land: b.land,'],
  ['C04', AC, 'a stance that is none is taken for one', "![0, 1, 2].includes(b.theirs) || ![0, 1, 2].includes(b.ours) || ", "![0, 1, 2].includes(b.ours) || "],
  ['C05', AC, 'a border\'s actor carries more than its fields', "evidence: { record: 'control+nations.json', provinces: b.land.length } });", "evidence: { record: 'control+nations.json', provinces: b.land.length }, viewer: facts.viewerFaction ?? null });"],
  // (D01, D08, D03, and K55, K56, Q15 below, are worded anew for the lines as stage 0's fog rules left them — 2026-11-29:
  // the borders' gate has the fog's condition, the lands are read from the rings the fog lets through, and a page
  // without a survey reads every Province only where there is no fog. From that day until the second merge of the main
  // line these six named texts that were no longer in the file, and the list was not run: `--stale` says so now)
  ['D01', FA, 'borders are made on a sample world that tells its land tile by tile too', 'if (far && viewerFaction !== null && stances && !territoryEnabled(fs) && (!fog || view)) {', 'if (far && viewerFaction !== null && stances && (!fog || view)) {'],
  ['D08', FA, 'the facts made for a tile picture have the borders too', 'if (far && viewerFaction !== null && stances && !territoryEnabled(fs) && (!fog || view)) {', 'if (viewerFaction !== null && stances && !territoryEnabled(fs) && (!fog || view)) {'],
  ['D02', FA, 'with no table read every nation is taken to be at war (a saw round every land)', 'const stances = fs.s1?.nations?.stances ?? null;\n    if (far && viewerFaction !== null', 'const stances = fs.s1?.nations?.stances ?? Array(36).fill(0);\n    if (far && viewerFaction !== null'],
  ['D03', FA, 'the lands are read from the first ring\'s overview alone', 'const lands = [...(rings?.values?.() ?? [])].flatMap(', 'const lands = [...(rings?.values?.() ?? [])].slice(0, 1).flatMap('],
  ['D05', FA, 'the holder the map itself shows for a Province is not asked: a border rings the overview\'s land while the map colours another', 'control: int(shown) ? shown : r?.control }; });', 'control: r?.control }; });'],
  ['D06', FA, 'where the map shows no holder of its own, the Province is taken to be nobody\'s (its border is gone)', 'control: int(shown) ? shown : r?.control }; });', 'control: shown }; });'],
  ['D07', FA, 'the map is asked for the holder of one Province for all of them', 'const shown = int(r?.p) && int(r?.q) ? holderOf?.(r.p, r.q) : null;', 'const shown = int(r?.p) && int(r?.q) ? holderOf?.(0, 0) : null;'],
  ['D04', FA, 'a slip in reading the borders is not told of', "} catch (e) { borders = []; try { warn?.(e); } catch { /* the caller's own note failed */ } }", '} catch { borders = []; }'],
  ['E01', AF, 'both lines are in the colour of the nation whose land it is', "const colour = FACTION_DARK[line.by] ?? '#3a3a34',", "const colour = FACTION_DARK[a.faction] ?? '#3a3a34',"],
  ['E02', AF, 'the lines have no halo under them', '            ctx.strokeStyle = BORDER_HALO; ctx.lineWidth = (dots ? BORDER.dot + 1.8 : BORDER.halo) * px; trace(); ctx.stroke();\n', ''],
  ['E03', AF, 'a dotted line is drawn whole (passage reads as alliance)', 'ctx.setLineDash?.(dots ? [0.01 * px, gap] : []);', 'ctx.setLineDash?.([]);'],
  ['E04', AF, 'no teeth are drawn (war reads as alliance)', "if (line.kind === 'teeth') {", 'if (false) {'],
  ['E05', AF, 'every line has teeth', "if (line.kind === 'teeth') {", 'if (true) {'],
  ['E06', AF, 'the painter points every line\'s teeth out of the land', 'every: teeth.every, h, out: line.out, short:', 'every: teeth.every, h, out: true, short:'],
  ['E07', BO, 'the world chart has as many teeth an edge as the middle distance', 'most = mid ? BORDER.teeth.mid : BORDER.teeth.world;', 'most = BORDER.teeth.mid;'],
  ['E08', AF, 'the lines are drawn on the rim itself (both on one another)', 'const on = insetLoop(loop, deep), path = on.map(onBoard);', 'const on = insetLoop(loop, 0), path = on.map(onBoard);'],
  ['E09', AF, 'a line\'s distance from the rim is not kept in screen px (it shrinks as the viewer steps back)', 'deep = depthOf(line.inset, z);', 'deep = depthOf(line.inset, 1);'],
  ['E10', AF, 'the lines are drawn on the plane as it is before the board flattens it', 'const on = insetLoop(loop, deep), path = on.map(onBoard);', 'const on = insetLoop(loop, deep), path = on;'],
  ['E11', AF, 'a border that cannot be drawn stops the borders after it, and the picture', "    } catch (e) { try { warn?.(e); } catch { /* the caller's own note failed */ } }\n  }\n  return n;\n}\n\n/** The hosts of the cast as the far views tell them", "    } finally { /* thrown on */ }\n  }\n  return n;\n}\n\n/** The hosts of the cast as the far views tell them"],
  ['E12', AF, 'the painter draws two lines whatever way it is asked to draw', 'theirs: a.theirs, ours: a.ours }, faction, { how, fit });', "theirs: a.theirs, ours: a.ours }, faction, { how: 'two', fit });"],
  ['E13', AF, 'a line is not closed: a gap where its loop begins', 'path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };', 'path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); };'],
  ['E14', BO, 'the dots of a dotted line are as far apart on the world chart as at the middle distance', 'RADIUS / (mid ? BORDER.dots.mid : BORDER.dots.world)', 'RADIUS / BORDER.dots.mid'],
  ['G02', IX, '`?borders=0` does not leave the borders out', BORDERS_ON, "if (lens === 'realm') { try { paintBorders("],
  ['G07', IX, 'the borders are drawn whatever the map is asked to show (over the land\'s own picture, over the free sites)', BORDERS_ON, "if (bordersHow !== '0') { try { paintBorders("],
  ['G08', IX, 'the borders are drawn with the lens of the hosts too, where the picture colours no land by its holder (the rule before the second check)', BORDERS_ON, "if (bordersHow !== '0' && (lens === 'realm' || lens === 'war')) { try { paintBorders("],
  ['G09', IX, 'with no word of what the map is asked to show, no border is drawn', "const lens = model?.lens ?? 'realm';", "const lens = model?.lens ?? 'none';"],
  ['G10', IX, 'the map\'s keeps are asked for a holder though they are off', 'return ks?.on && ks.rows?.has?.(k) ? ks.farHolder?.(k) ?? null : null; };', 'return ks?.rows?.has?.(k) ? ks.farHolder?.(k) ?? null : null; };'],
  ['G11', IX, 'the map\'s keeps are asked for the holder of a Province their book does not hold', 'return ks?.on && ks.rows?.has?.(k) ? ks.farHolder?.(k) ?? null : null; };', 'return ks?.on ? ks.farHolder?.(k) ?? null : null; };'],
  ['G12', IX, 'the facts are not handed the holder the map shows', TOKENS, 'tokens: near ? map.art?.tokens ?? null : null, warn, far: !near, fought });'],
  ['G13', IX, 'the cast made for a tile picture has the borders too (the tile view\'s painters are handed actors that are of no tile)', TOKENS, 'tokens: near ? map.art?.tokens ?? null : null, warn, holderOf: shownHolder, far: true, fought });'],
  ['G14', IX, 'the cast made for a far picture has no border', TOKENS, 'tokens: near ? map.art?.tokens ?? null : null, warn, holderOf: shownHolder, far: near, fought });'],
  ['G03', IX, '`?borders=one` draws the usual lines all the same', HOW, "how: bordersHow === 'two' ? bordersHow : '', drawn, warn });"],
  ['G04', IX, 'the single line is drawn whatever the address says', HOW, "how: 'one', drawn, warn });"],
  ['G15', IX, '`?borders=two` draws the usual lines all the same (one dotted line where each lets the other pass)', HOW, "how: bordersHow === 'one' ? bordersHow : '', drawn, warn });"],
  ['G05', IX, 'the painter is not told the viewer\'s nation (the inner line has no nation\'s colour)', '{ try { paintBorders(ctx, st, cast, { faction: Number.isInteger(model?.viewerFaction) ? model.viewerFaction : null, how:', '{ try { paintBorders(ctx, st, cast, { faction: null, how:'],
  ['G06', IX, 'the borders are never drawn', BORDERS_ON, 'if (false) { try { paintBorders('],
  // ================================================================ the second check (2026-11-24, of the first step's mending and of the borders)
  // (R: the check's own 31 rewrites, 15 of which passed every test then — R03, R05, R06, R08, R11, R13, R17 to R20, R23, R25 to
  // R27, R29 —, each put to the code as it is after this mending, so some are worded for lines that were rewritten)
  ['R01', FA, 'a Province record found in the turn BEFORE tells nothing: another nation\'s flags go at the first turn boundary after the read', OLD, 'const old = env => bellAt(genesisTs, foundAt.get(env) ?? now) <= bell - SEEN_MAX_AGE;'],
  ['R02', FA, 'the Province a host set out from is read with its two numbers swapped: a host that has set out keeps its flag beside its seal', 'gone.add(whence(r.host_id, Number(r.origin_p), Number(r.origin_q), Number(r.origin_tile)));', 'gone.add(whence(r.host_id, Number(r.origin_q), Number(r.origin_p), Number(r.origin_tile)));'],
  ['R03', FA, 'the tile a route began on is compared without its q: the viewer\'s own host that arrived on the same tile number of the next Province has no flag there', '(!!m.route && m.route.p === h.p && m.route.q === h.q && m.route.tile === h.tile)', '(!!m.route && m.route.p === h.p && m.route.tile === h.tile)'],
  ['R04', FA, 'a host mustered for THIS turn is still told as forming (a pale dashed flag for a whole turn)', 'h.fromBell > 0 && h.fromBell <= bell) }, place]);', 'h.fromBell > 0 && h.fromBell < bell) }, place]);'],
  ['R05', FA, 'tile number 0 is taken for no tile: no host on it is listed (no flag, the viewer\'s own neither)', ON_TILE, 'const onTile = t => int(t) && t > 0 && t < PROVINCE_TILES;'],
  ['R06', FA, 'tile number 60 (a Province\'s last) is taken for no tile: no host on it is listed', ON_TILE, 'const onTile = t => int(t) && t >= 0 && t < PROVINCE_TILES - 1;'],
  ['R07', FA, 'the survey is asked of the Province with its two numbers swapped: hosts are cut by the sight of another Province', SIGHT, 'if (sight(pv.q, pv.p, h.tile) < 3) return;'],
  ['R08', FA, 'the viewer\'s own host keeps its place in the ROSTER as its order (others are counted): unseen hosts before it in the roster move its flag behind a seen host\'s on its tile', 'rows.forEach(([h], i) => { h.order = i; standing.push(h); });', 'rows.forEach(([h, place], i) => { h.order = h.own && place < NO_PLACE ? place : i; standing.push(h); });'],
  ['R09', FA, 'a DEPART record counts only where the page knows who holds the host\'s village (the rule before the first mending): a host of any other village keeps its flag where it left', LEFT, 'if (int(arrive) && arrive >= bell - LEFT_BACK && factionOf(String(r.host_id)) !== null) gone.add('],
  ['R10', FA, 'only a march whose order this browser holds takes its host\'s flag (the rule before the first mending): a march sealed in another browser leaves the gold flag at home', 'some(m => String(m.host) === String(h.id) &&', 'some(m => m.known && String(m.host) === String(h.id) &&'],
  ['R11', FA, 'a host of the viewer\'s own NATION (another player\'s) in a village of that nation is not marked as garrisoned: it has a flag from afar that the tile view leaves to the village\'s plate', 'garrison: lord !== null && lord === h.faction,', 'garrison: lord !== null && lord === h.faction && h.faction !== viewerFaction,'],
  ['R12', FA, 'the map is asked for the holder it shows only of Provinces the overview has as a nation\'s: a keep taken from nobody is coloured by the map and has no border', 'const shown = int(r?.p) && int(r?.q) ? holderOf?.(r.p, r.q) : null;', 'const shown = int(r?.p) && int(r?.q) && int(r?.control) && r.control < 6 ? holderOf?.(r.p, r.q) : null;'],
  ['R13', FA, 'a slip in reading the borders empties the list of the hosts too (every flag goes with the borders)', "} catch (e) { borders = []; try { warn?.(e); } catch { /* the caller's own note failed */ } }", "} catch (e) { borders = []; standing.length = 0; try { warn?.(e); } catch { /* the caller's own note failed */ } }"],
  ['R31', FA, 'the viewer\'s own troops are read as thousandths (as a roster\'s are): its flags say a thousandth, or are gone', 'unit: int(h.unit) ? h.unit : null, troops: Number(h.troops) > 0 ? Number(h.troops) : 0, stamina: steady(h.stamina),', 'unit: int(h.unit) ? h.unit : null, troops: Math.floor(Number(h.troops) / 1000), stamina: steady(h.stamina),'],
  ['R14', AC, 'the viewer\'s own host that has arrived, still sealed, is ALSO a host that stands where a roster shows it (two flags of one host)', "a.kind === 'march' || a.kind === 'await' || a.kind === 'pending' || a.kind === 'forming'", "a.kind === 'march' || a.kind === 'pending' || a.kind === 'forming'"],
  ['R15', AC, 'the cast asks the survey of the Province with its two numbers swapped', CAST_SIGHT, 'if (!h.own && !sees(h.q, h.p, h.tile)) continue;'],
  ['R16', FF, 'the hosts of TWO nations on one tile are one flag (the first one\'s colour, the troops added)', KEY, "key = `${tile}|${a.own ? 1 : 0}|${state ?? ''}`;"],
  ['R17', AF, 'a border\'s lines are stroked with flat ends: a dotted line (dots of no length) draws NOTHING — passage has no line at all', "ctx.lineJoin = 'round'; ctx.lineCap = 'round';", "ctx.lineJoin = 'round';"],
  ['R18', AF, 'a tooth\'s height is not kept in screen px: stepping back the teeth shrink to nothing (war reads as a plain line: alliance)', TOOTH_H, 'const h = line.out ? Math.min(BORDER.tooth, deep) : BORDER.tooth;'],
  ['R19', AF, 'the teeth stand on the land\'s RIM, not on their line: the inner line is a plain line with its teeth some px away', TEETH, 'for (const tooth of teethOf(loop, { per: teeth.per, every: teeth.every, h, out: line.out, short: RADIUS / 2, foot: BORDER.foot * px })) { const [f0, tip, f1] = tooth.map(onBoard);'],
  ['R20', AF, 'on the world chart the thin lines of rows "hung away" are drawn (the pennons are not moved there): lines from tiles to nowhere', HANG, '{ drops, ties } = hangFlags(flags, k, { blocks: flagBlocks(drawn, cast, zoom) })'],
  ['R21', AF, 'the rows are hung as if a screen px were a world px: at the middle distance flags lie on each other', HANG, HANG.replace('hangFlags(flags, k,', 'hangFlags(flags, 1,')],
  ['R22', BO, 'a land\'s outline is kept by HOW MANY Provinces it has: a land that changes (a keep taken, another lost) keeps its old outline', "const list = [...new Set((land ?? []).map(String))].sort(), sig = list.join(' ');", 'const list = [...new Set((land ?? []).map(String))].sort(), sig = String(list.length);'],
  ['R23', BO, 'a tooth is a third of a px high: war reads as a plain line (alliance)', 'tooth: 3.4,', 'tooth: 0.34,'],
  ['R24', BO, 'a Province\'s outline is kept by its p alone: every Province of one p has the outline of the first one asked', 'const k = `${p},${q}`;\n  let rim = RIMS.get(k);', 'const k = `${p}`;\n  let rim = RIMS.get(k);'],
  ['R30', BO, 'a Province two overviews both list is twice in its nation\'s land (the actor says one Province more than there is)', 'if (!lands.has(c)) lands.set(c, new Set());\n    lands.get(c).add(`${r.p},${r.q}`);', 'if (!lands.has(c)) lands.set(c, []);\n    lands.get(c).push(`${r.p},${r.q}`);'],
  ['R25', IX, 'the borders are painted AFTER the picture\'s other ground marks: their pale halos lie over the viewer\'s own road, the carts, the seals', [BORDER_LINE, FLAGS_NOTE, AFAR_LINE].join('\n'), [FLAGS_NOTE, AFAR_LINE, BORDER_LINE].join('\n')],
  ['R26', IX, 'the once-a-second look at the records is not taken while the page is hidden: a record read then is counted from when the page is shown again', FOUND, '    try { if (!hidden()) markFound(fs); } catch (e) { warn(e); }\n'],
  ['R27', IX, 'the border painter is handed zoom 1: at 0.4 the lines are 0.6 px wide and 1 px from the rim (all but gone)', '{ try { paintBorders(ctx, st, cast, {', '{ try { paintBorders(ctx, { ...st, zoom: 1 }, cast, {'],
  ['R28', IX, 'while a set piece has the stage the flags ARE laid though the ground was told they are not: a host has its flag and its opened seal', GATE, "if (lod === 'tile' || !map.stage || map.openHold) return;"],
  ['R29', IX, 'the borders go while the opening holds the board or a set piece has the stage (they are lines on the ground, not words)', BORDERS_ON, "if (bordersHow !== '0' && farWordsNow() && lens === 'realm') { try { paintBorders("],
  // (W: the implementer's, for the lines of this mending — the viewer's own host of a record that is not read again;
  // a tile that is none, of a host that forms or has arrived; one dotted line where each lets the other pass; a line
  // that is whole at any zoom)
  ['W01', FA, 'the viewer\'s own host of a Province record the page has not read for turns keeps its gold flag (the rule before the second check)', ROW_OF, 'const h = row;'],
  ['W02', FA, 'a row of the viewer\'s own in a Province the page holds no record of is left out', ROW_OF, 'const env = fs.provinces?.get?.(`${row.p},${row.q}`), h = !env || old(env) ? freshRow(String(row.id)) : row;'],
  ['W03', FA, 'a row\'s age is asked of ANOTHER Province\'s record (its two numbers swapped)', ROW_OF, 'const h = old(fs.provinces?.get?.(`${row.q},${row.p}`)) ? freshRow(String(row.id)) : row;'],
  ['W05', FF, 'a tile number that is no tile makes a flag of the viewer\'s own that forms or has arrived (on the Province\'s middle)', ' || at.tile < 0 || at.tile >= TILES) return;', ') return;'],
  ['W06', FF, 'a Province\'s last tile is no tile for a flag', 'at.tile >= TILES) return;', 'at.tile >= TILES - 1) return;'],
  ['W07', FF, 'a Province\'s first tile is no tile for a flag', 'at.tile < 0 || at.tile >= TILES) return;', 'at.tile <= 0 || at.tile >= TILES) return;'],
  ['V01', AF, 'a tooth that points out of the land is as high as any other, however shallow its line (from far off its point lies outside the land)', TOOTH_H, 'const h = BORDER.tooth * px;'],
  ['V02', AF, 'the teeth are made on the board after it is flattened (the way before this mending): a tooth is not the height its line\'s depth was measured in', TEETH, 'for (const tooth of teethOf(path, { per: teeth.per, every: teeth.every, h, out: line.out, short: RADIUS / 2, foot: BORDER.foot * px })) { const [f0, tip, f1] = tooth;'],
  ['V03', AF, 'two lines are drawn however near to each other they are (no single line from far off)', 'const fit = twoFit(z),', 'const fit = true,'],
  ['V04', BO, 'the dots keep no gap on screen: from far off a dotted line is a whole one (passage reads as alliance)', 'Math.max(RADIUS / (mid ? BORDER.dots.mid : BORDER.dots.world), BORDER.gap / zoom)', 'RADIUS / (mid ? BORDER.dots.mid : BORDER.dots.world)'],
  ['V05', BO, 'every edge has its tooth however short it is on screen', 'every: Math.max(1, Math.ceil(BORDER.foot / edge))', 'every: 1'],
  ['V06', BO, 'an edge has as many teeth as its distance asks for however short it is on screen', 'per: edge / most < BORDER.foot ? 1 : most,', 'per: most,'],
  ['V07', BO, 'a line runs as deep as its screen px say at any zoom: from far off the corners of a Province\'s outline fold over', 'Math.min(px / zoom, RADIUS * BORDER.deep)', 'px / zoom'],
  ['V08', AF, 'the painter gives every edge its tooth though the rule says every second', 'per: teeth.per, every: teeth.every, h,', 'per: teeth.per, h,'],
  ['V09', AF, 'a picture at no zoom is painted all the same', '  if (!(z > 0)) return 0;\n', ''],
  ['V10', BO, 'where each lets the other pass, two dotted lines (the way before this mending)', QUIET, 'if (false) return'],
  ['V11', BO, 'every stance that is the same both ways is one line: war both ways is a single saw', "border.theirs === STANCE.pass && border.ours === STANCE.pass", 'border.theirs === border.ours'],
  ['V12', BO, 'one dotted line where only ONE of the two lets the other pass', "border.theirs === STANCE.pass && border.ours === STANCE.pass", '(border.theirs === STANCE.pass || border.ours === STANCE.pass)'],
  ['V13', BO, 'asked for both lines always, where each lets the other pass one line is drawn all the same', QUIET, "if (border.theirs === STANCE.pass && border.ours === STANCE.pass) return"],
  ['V14', BO, 'two lines that cannot be told apart are drawn as two all the same', "if (how === 'one' || !fit) return", "if (how === 'one') return"],
  ['V15', BO, 'the one dotted line is in the colour of the VIEWER\'s nation, not of the nation whose land it is', "{ of: 'both', stance: STANCE.pass, kind: LINE_OF[STANCE.pass], inset: BORDER.one, out: true, by: border.nation }", "{ of: 'both', stance: STANCE.pass, kind: LINE_OF[STANCE.pass], inset: BORDER.one, out: true, by: viewer }"],
  ['V16', BO, 'a tooth on every side of a line though one to every second is asked for', '    if (every > 1 && i % every) continue;\n', ''],
  ['V17', AF, 'the teeth are as many to an edge on the world chart as the painter is told for the middle distance (it asks the rule as if every picture were one)', 'teeth = teethAt(z, mid), gap = dotGapAt(z, mid);', 'teeth = teethAt(z, true), gap = dotGapAt(z, mid);'],
  ['V18', AF, 'the dots are as near on the world chart as at the middle distance (the painter asks the rule as if every picture were one)', 'teeth = teethAt(z, mid), gap = dotGapAt(z, mid);', 'teeth = teethAt(z, mid), gap = dotGapAt(z, true);'],
  // ================================================================ the re-check of that mending (2026-11-24, later)
  // (T: the re-check's own 16 rewrites, 4 of which passed every test then — T01, T02, T03, T14 —, each put to the code
  // as it is after the second mending; X: the implementer's, for the lines of that second mending — a row of an old
  // record is asked of the board again; the single line as the harsher line itself; no sliver of a tooth)
  ['T01', FA, 'a row of the viewer\'s own that stands on its own village is listed whatever the age of its record ("home is always fresh")', ROW_OF, 'const h = !row.home && old(fs.provinces?.get?.(`${row.p},${row.q}`)) ? freshRow(String(row.id)) : row;'],
  ['T02', FA, 'the viewer\'s own host whose seal is open is left out where the page has held the DESTINATION\'s record for turns', ' || listed.some(([h]) => h.id === String(a.id))) continue;', ' || listed.some(([h]) => h.id === String(a.id)) || old(fs.provinces?.get?.(`${a.p},${a.q}`))) continue;'],
  ['T03', FA, 'a row\'s age is asked of the record of its VILLAGE\'s Province, not of the Province it stands in (the board\'s rows carry their village)', ROW_OF, 'const h = old(fs.provinces?.get?.(`${row.village?.p ?? row.p},${row.village?.q ?? row.q}`)) ? freshRow(String(row.id)) : row;'],
  ['T04', FA, 'the viewer\'s own rows are given a turn more than any other host of the same record', ROW_OF, 'const h = bellAt(genesisTs, foundAt.get(fs.provinces?.get?.(`${row.p},${row.q}`)) ?? now) < bell - SEEN_MAX_AGE - 1 ? freshRow(String(row.id)) : row;'],
  ['T14', FA, 'the record of the viewer\'s own village\'s Province never grows old for the hosts of others in it', AGE, 'if (old(env) && !(mine && pv.p === mine.p && pv.q === mine.q)) continue;'],
  ['T07', FF, 'tile number 61 is a tile for the viewer\'s own that forms or has arrived (a flag on the Province\'s middle)', 'at.tile >= TILES) return;', 'at.tile > TILES) return;'],
  ['T08', IX, 'the borders are drawn with every lens but the land\'s own (with the hosts\' and the free sites\' too)', BORDERS_ON, "if (bordersHow !== '0' && lens !== 'land') { try { paintBorders("],
  ['T09', IX, 'with `?borders=one` or `?borders=two` no border is drawn at all', BORDERS_ON, "if (bordersHow === '' && lens === 'realm') { try { paintBorders("],
  ['T10', AF, 'asked for both lines always, the painter draws two also from so far off that they cannot be told apart', 'theirs: a.theirs, ours: a.ours }, faction, { how, fit });', "theirs: a.theirs, ours: a.ours }, faction, { how, fit: fit || how === 'two' });"],
  ['T16', AF, 'the inner line has one tooth to an edge where the outer has two', 'teethOf(on, { per: teeth.per,', 'teethOf(on, { per: line.out ? teeth.per : 1,'],
  ['T17', AF, 'a tooth that points out is no higher than its line is deep ON THE FLATTENED BOARD (three quarters of it): the outer teeth are 2.7 px for 3.4', TOOTH_H, 'const h = line.out ? Math.min(BORDER.tooth * px, deep * 0.76) : BORDER.tooth * px;'],
  ['T21', AF, 'at the middle distance two lines are drawn however near they are (on a larger world the middle distance begins at 0.14)', 'const fit = twoFit(z),', 'const fit = twoFit(z) || mid,'],
  ['T11', BO, 'whether two lines can be told apart is asked of the flattened board: on the sample\'s chart at 0.19 a border is one line', '* zoom >= BORDER.apart;', '* zoom * FLATTEN >= BORDER.apart;'],
  ['T12', BO, 'only the inner line is kept from running too deep: from far off the outer and the single line fold over at a Province\'s corners', 'Math.min(px / zoom, RADIUS * BORDER.deep)', 'Math.min(px / zoom, px > 5 ? RADIUS * BORDER.deep : Infinity)'],
  ['T13', BO, 'the dots\' least gap is 4 px of the plane, not of the screen: from far off a dotted line is a whole one', 'BORDER.gap / zoom)', 'BORDER.gap)'],
  ['T18', BO, 'from far off the one line shows what THAT nation has declared alone: a war of the viewer\'s own nation on it is not drawn', ONE_LINE, "if (how === 'one' || !fit) return [{ ...(fit && border.ours < border.theirs ? ours : theirs), of: 'one', inset: BORDER.one }];"],
  ['X01', FA, 'a row made of an old record is simply left out (the first mending of the fallen host): a live host that marched on while the page read nothing has no flag anywhere', ROW_OF, 'const h = old(fs.provinces?.get?.(`${row.p},${row.q}`)) ? null : row;'],
  ['X02', FA, 'the rosters are read again of ALL the records the page holds, the old ones too: the old roster shadows the fresh one, and the fallen host is back', 'if (!pv?.entries || old(env)) continue;', 'if (!pv?.entries) continue;'],
  ['X03', FA, 'the rosters are read again as of turn 0: the stamina told of a host that marched on is the one it had when the season began', 'rows = hostsIn(pv, h, nowBell);', 'rows = hostsIn(pv, h, 0);'],
  ['X04', BO, 'the single line is always in the colour of the nation whose land it is, its teeth out (the rule before the re-check): a war only the viewer\'s nation has declared reads as one that nation declared', ONE_LINE, "if (how === 'one' || !fit) { const s = Math.min(border.theirs, border.ours); return [{ ...theirs, stance: s, kind: LINE_OF[s], of: 'one', inset: BORDER.one }]; }"],
  ['X05', BO, 'where the two stances are the same the single line is the viewer\'s nation\'s (its colour, teeth into the land)', 'border.ours < border.theirs ? ours : theirs', 'border.ours <= border.theirs ? ours : theirs'],
  ['X06', BO, 'the single line of the viewer\'s nation runs as deep as the inner line of two (not on the single line\'s depth)', "of: 'one', inset: BORDER.one }];", "of: 'one' }];"],
  ['X07', BO, 'a side too short for a tooth carries its teeth all the same: slivers at the corners of a deep line', '    if (len < short) continue;\n', ''],
  ['X08', BO, 'a side carries as many teeth as asked for however narrow each would be', 'const count = per > 1 && len / per < foot ? 1 : per;', 'const count = per;'],
  ['X09', AF, 'the painter does not ask for short sides to be left without teeth', 'out: line.out, short: RADIUS / 2, foot: BORDER.foot * px })', 'out: line.out, foot: BORDER.foot * px })'],
  ['X10', AF, 'the painter asks for a least foot in plane px, not screen px: at the middle distance every side has one tooth', 'short: RADIUS / 2, foot: BORDER.foot * px })', 'short: RADIUS / 2, foot: BORDER.foot })'],
  // ---------------------------------------------------------------- the third step: where a fight was decided (the implementer's)
  // living/traces.mjs — which tiles of a clash record are a trace
  ['K01', TR, 'a clash counts as decided by the fate of an arrival that is not present', '(inputs?.arrivals ?? []).some(a => present(a) && int(a.fate) && a.fate > 0)', '(inputs?.arrivals ?? []).some(a => int(a?.fate) && a.fate > 0)'],
  ['K02', TR, 'an arrival that is not present (broken before it set out) is read: a trace where nobody came', 'if (!present(a) || !int(a.tile) || a.tile < 0 || a.tile >= TILES) continue;', 'if (!a || !int(a.tile) || a.tile < 0 || a.tile >= TILES) continue;'],
  ['K03', TR, 'a tile number one past the Province\'s last is a tile: its trace lies on the Province\'s middle', 'if (!present(a) || !int(a.tile) || a.tile < 0 || a.tile >= TILES) continue;', 'if (!present(a) || !int(a.tile) || a.tile < 0 || a.tile > TILES) continue;'],
  ['K04', TR, 'a fate alone makes a trace (the plan before the rules were read): a host sent home without a fight leaves one', FOUGHT, '(a.fate >= 3 || left < came)'],
  ['K05', TR, 'an arrival that lost nothing fought', FOUGHT, '(a.fate === DESTROYED ? !(came < HALF) : left <= came)'],
  ['K06', TR, 'a host that came with less than half a troop and was broken by the rules fought', FOUGHT, '(a.fate === DESTROYED ? true : left < came)'],
  ['K07', TR, 'a host that came with exactly half a troop did not fight', FOUGHT, '(a.fate === DESTROYED ? !(came <= HALF) : left < came)'],
  ['K08', TR, 'an arrival with no fate yet whose troops read lower is a trace: a fight is told before it is decided', `if (!(int(a.fate) && a.fate > 0 && ${FOUGHT})) continue;`, `if (!${FOUGHT}) continue;`],
  ['K09', TR, 'the tiles of a clash are told in the record\'s order', 'return [...byTile.values()].sort((x, y) => x.tile - y.tile);', 'return [...byTile.values()];'],
  ['K10', TR, 'a host\'s number is kept as the record writes it (a BigInt in a decoded record): the viewer\'s own host is never found among a tile\'s', 'byTile.get(a.tile).fought.push(String(a.hostId));', 'byTile.get(a.tile).fought.push(a.hostId);'],
  // …whose it is to see
  ['K11', TR, 'a tile the viewer has only surveyed (level 2) is in sight', SEEN, 'seen: level >= 2,'],
  ['K12', TR, 'the viewer\'s own fight is told only where its tile is in sight', TOLD, 'if (!t.seen) continue;'],
  ['K13', TR, 'every tile of a clash is a trace: no sight is asked', TOLD, ''],
  ['K14', TR, 'every trace is told as the viewer\'s own', TRACE_AGE, 'age: bell - c.from, own: true });'],
  ['K15', TR, 'sight is asked of the Province, not of the tile', 'level = Number(sight(w.p, w.q, t.tile)) || 0;', 'level = Number(sight(w.p, w.q)) || 0;'],
  ['K16', TR, 'a survey that fails shows everything', 'try { level = Number(sight(w.p, w.q, t.tile)) || 0; } catch { level = 0; }', 'try { level = Number(sight(w.p, w.q, t.tile)) || 0; } catch { level = 3; }'],
  ['K17', TR, 'a clash is judged anew at every look: a tile that comes into sight later gets its trace', 'if (judged.has(key) || asked.has(key) || gone(sum.bell)) continue;', 'if (asked.has(key) || gone(sum.bell)) continue;'],
  ['K18', TR, 'the record of a march of the viewer\'s own is judged anew at every look: a trace is lost when its tile goes out of sight', OWN_RECORD, 'judge(key, { p: h.inputs.p, q: h.inputs.q, bell: T }, h.inputs);'],
  ['K19', TR, 'the viewer\'s own village\'s tile is not the viewer\'s own', `      ${VILLAGE}\n`, ''],
  ['K20', TR, 'the viewer\'s own hosts are not remembered from look to look: a host that fell is in no list when its clash\'s record comes', 'for (const id of ownHosts ?? []) own(id);', 'ownEver.clear(); for (const id of ownHosts ?? []) own(id);'],
  ['K21', TR, 'the host of a march the page lists is not the viewer\'s own unless another list has it', '        for (const id of h.hosts) own(id);\n', ''],
  // …which records are read
  ['K22', TR, 'a clash without an engagement is asked for', `        ${NO_FIGHT}\n`, ''],
  ['K23', TR, 'the clash of every Province the page holds is asked for, read by the viewer or not', WANTED, 'wanted = true;'],
  ['K24', TR, 'the viewer\'s own land is not read unless a tile of it is in sight', WANTED, 'wanted = !!reads(pv.p, pv.q);'],
  ['K25', TR, 'a survey that fails reads every Province', `try { ${WANTED} } catch { wanted = false; }`, `try { ${WANTED} } catch { wanted = true; }`],
  // (until the fourth check K26 held the rule that a clash of a Province the viewer does not read is judged at once,
  // "nothing", for good. That rule was the fault the check found: K26 is now the rule itself, put back)
  ['K26', TR, 'a clash of a Province the viewer does not read is judged at once — nothing, for good: when the viewer comes to read the Province, or the page learns who looks only then, its last clash is never asked for', NOT_READ, `${NOT_READ} else judged.set(key, { ...w, from: earliest(sum.bell), tiles: [] });`],
  ['K27', TR, 'the record of another turn of the Province is taken for the clash that is waited for', '(int(inputs.bell) && inputs.bell !== w.bell) || ', ''],
  ['K28', TR, 'a record that is not decided yet is judged: its clash leaves no trace when it is', 'if (!inputs || (int(inputs.bell) && inputs.bell !== w.bell) || !decided(inputs)) continue;', 'if (!inputs || (int(inputs.bell) && inputs.bell !== w.bell)) continue;'],
  ['K29', TR, 'a record that never comes is waited for without end', LET_GO, 'continue; }'],
  ['K30', TR, 'Province records of another world are read', 'if (env.world !== world || !int(pv.p) || !int(pv.q)', 'if (!int(pv.p) || !int(pv.q)'],
  ['K31', TR, 'the records of the viewer\'s own marches are read whatever world their list was read for', HELD_ROW, 'if (h.viewer !== who || gone(T)) continue;'],
  ['K32', TR, 'another world\'s records do not empty the memory: the old world\'s traces lie on the new one', 'if (here !== world || viewer !== who) { world = here; who = viewer; forget(); }', 'if (here !== world || viewer !== who) { world = here; who = viewer; }'],
  ['K33', TR, 'the memory is emptied whenever the page holds no Province for a moment: what was judged is judged again, by what is seen then', 'if (!envs.length) return [];', 'if (!envs.length) { forget(); return []; }'],
  ['K34', TR, 'a record of the viewer\'s own march that is not decided yet is put away: judged empty, its fight leaves no trace', 'if (!inputs || !int(inputs.p) || !int(inputs.q) || !int(inputs.bell) || !decided(inputs)) continue;', 'if (!inputs || !int(inputs.p) || !int(inputs.q) || !int(inputs.bell)) continue;'],
  ['K35', TR, 'the records put away unjudged are kept without limit', '      if (held.size > HELD_MAX) held.delete(held.keys().next().value);\n', ''],
  ['K36', TR, 'a Province stays the viewer\'s own land for good', `      ${LANDS}\n`, ''],
  ['K37', TR, 'the viewer\'s own land is let go a turn early: the clash of its last turn there is not read', LANDS, 'for (const [k, at] of ownLand) if (bell - at >= turns + DECIDED_AFTER || bell < at) ownLand.delete(k);'],
  ['K38', TR, 'a clock that went back keeps what was the viewer\'s land "later"', LANDS, 'for (const [k, at] of ownLand) if (bell - at > turns + DECIDED_AFTER) ownLand.delete(k);'],
  // …how long
  ['K39', TR, 'a trace is shown a turn longer', SHOWN, 'if (bell > c.from + turns || bell < c.bell) { if (bell > lastAsk(c.bell)) judged.delete(key); continue; }'],
  ['K40', TR, 'a trace is shown a turn shorter', SHOWN, 'if (bell > c.from + turns - 2 || bell < c.bell) { if (bell > lastAsk(c.bell)) judged.delete(key); continue; }'],
  ['K41', TR, 'a clash of a turn that has not come (a clock that went back) is asked for', GONE, 'const gone = T => bell > lastAsk(T);'],
  ['K42', TR, 'the season\'s own figures are not asked: the earliest a clash can be decided in is always taken as two turns on', FROM_OF, 'return T + DECIDED_AFTER;'],
  ['K43', TR, 'figures that say a clash can be decided in its own turn or before are believed: it is shown as old at once', FROM_OF, 'return int(d) ? d : T + DECIDED_AFTER;'],
  ['K105', TR, 'the record\'s own moment is not read: a clash decided late is counted from the earliest turn it could have been decided in — a turn old the moment it is decided, or never told', MOMENT, 'd = null;'],
  ['K106', TR, 'a record\'s moment that lies in its clash\'s own turn, or before it, is believed', 'if (int(d) && d > T) return d <= bell + 1', 'if (int(d)) return d <= bell + 1'],
  ['K108', TR, 'a clash decided later than the earliest turn is not asked for once a trace of an earliest decision would be over', LAST_ASK, 'const lastAsk = T => earliest(T) + turns - 1;'],
  ['K109', TR, 'a clash\'s record is asked for a turn longer than the allowance for a late decision', LAST_ASK, 'const lastAsk = T => earliest(T) + turns + LATE_TURNS;'],
  ['K110', TR, 'a clash that was decided as late as is still asked for is let go with the asking: its trace is shown for one turn of its three', SHOWN, 'if (bell > lastAsk(c.bell)) { judged.delete(key); continue; }\n        if (bell > c.from + turns - 1 || bell < c.bell) continue;'],
  ['K111', TR, 'a clash that has had its turns is let go at once: handed over again, it is judged a second time by what is seen then', SHOWN, 'if (bell > c.from + turns - 1 || bell < c.bell) { judged.delete(key); continue; }'],
  ['K112', TR, 'a record with its moment but no arrival that fought is not taken as decided: it is waited for until the asking ends', 'Number(inputs?.resolvedTs) > 0 || ', ''],
  ['K113', TR, 'the allowance for a late decision is two turns', 'export const LATE_TURNS = 12;', 'export const LATE_TURNS = 2;'],
  ['K44', TR, 'without the season\'s figures a clash is taken as decided a turn on', 'export const DECIDED_AFTER = 2;', 'export const DECIDED_AFTER = 1;'],
  ['K45', TR, 'a trace lasts four turns', 'export const TRACE_TURNS = 3;', 'export const TRACE_TURNS = 4;'],
  ['K46', TR, 'a trace learned late is told as new', TRACE_AGE, 'age: 0, own: mine });'],
  // (K47 — "a trace learned before the turn of its decision has an age below nothing", the age without its floor of
  // nothing — is gone: since the mending of the fourth check a clash is not told before the turn it was decided in
  // (L10 holds that line), the floor guarded nothing, and the code is what K47 put)
  ['K48', TR, 'of two clashes on one tile the older is the one told', 'if (!was || was.bell < c.bell) out.set(at,', 'if (!was || was.bell > c.bell) out.set(at,'],
  ['K49', TR, 'two clashes on one tile are two traces', 'const at = `${c.p},${c.q},${t.tile}`, was = out.get(at);', 'const at = `${c.p},${c.q},${t.tile},${c.bell}`, was = out.get(at);'],
  ['K50', TR, 'the traces are told in the order their clashes were judged in', '.sort((a, b) => a.p - b.p || a.q - b.q || a.tile - b.tile);', ';'],
  // living/facts.mjs — what the page hands its memory
  ['K51', FA, 'the facts of a tile picture carry the traces too: the tile view\'s painters are handed actors that are of no tile view', 'if (far) traces = all;', 'traces = all;'],
  ['K52', FA, 'the memory is shown the page\'s records at a far reading alone: a clash first learned of in the tile view is judged by what is seen after stepping back', "if (typeof fought?.look === 'function') {", "if (far && typeof fought?.look === 'function') {"],
  ['K53', FA, 'the memory is not handed the viewer\'s survey: every tile counts as in sight', HANDED, "clashOf: typeof model?.clashOf === 'function' ? (p, q) => model.clashOf(p, q) : null, sight: () => 3,"],
  ['K54', FA, 'the map\'s reader is handed over bare: called without the model it is of', HANDED, "clashOf: typeof model?.clashOf === 'function' ? model.clashOf : null, sight,"],
  ['K55', FA, 'every Province counts as read by the viewer', READS, 'reads: () => true'],
  ['K56', FA, 'a Province the viewer has only surveyed counts as read', READS, "reads: (p, q) => (typeof survey?.province === 'function' ? survey.province(p, q)?.max >= 2 : !fog && sight(p, q) >= 2)"],
  ['K57', FA, 'the tiles of the viewer\'s villages are not handed over', 'if (int(h?.p) && int(h?.q) && int(h?.tile)) ownTiles.add(`${h.p},${h.q},${h.tile}`);', ''],
  ['K58', FA, 'the Province a host of the viewer\'s stands in is not the viewer\'s land', '      for (const h of board?.hosts ?? []) land(h);\n', ''],
  ['K59', FA, 'the Province a host of the viewer\'s has arrived in is not the viewer\'s land', '      for (const a of board?.arrivals ?? []) land(a);\n', ''],
  ['K60', FA, 'the end of a march the board knows is not the viewer\'s land', '      for (const m of board?.marches ?? []) land(m?.dest);\n', ''],
  ['K61', FA, 'the end of a march the page lists is not the viewer\'s land', '      for (const m of fs.marches ?? []) land(m?.dest);\n', ''],
  ['K62', FA, 'the hosts of the marches the page lists are not handed over as the viewer\'s own', ', ...listed.rows.map(r => r.host)]', ']'],
  ['K63', FA, 'the survey\'s own list of the viewer\'s hosts is not handed over', '...(survey?.ownHosts ?? []), ...(board?.arrivals ?? []).map(a => a?.id),', '...(board?.arrivals ?? []).map(a => a?.id),'],
  ['K64', FA, 'the turn handed over is the board\'s, not the chain clock\'s', 'marches: listed, bell,', 'marches: listed, bell: nowBell,'],
  ['K65', FA, 'the earliest decision is handed over as a chain second, not as a turn', 'decideBell: T => { const at = decideFrom(T); return at === null ? null : bellAt(genesisTs, at); },', 'decideBell: T => decideFrom(T),'],
  ['K114', FA, 'a clash record\'s moment is read as a chain second, not as seconds from the season\'s beginning', 'turnOf: s => bellAt(genesisTs, genesisTs + s),', 'turnOf: s => bellAt(genesisTs, s),'],
  ['K115', FA, 'the memory is not handed how to read a record\'s moment: every clash is counted from the earliest turn it could have been decided in', '        turnOf: s => bellAt(genesisTs, genesisTs + s),\n', ''],
  ['K66', FA, 'a slip of the memory is not told of', "} catch (e) { traces = []; try { warn?.(e); } catch { /* the caller's own note failed */ } }", '} catch { traces = []; }'],
  ['K67', FA, 'a march\'s host is read from the Holding\'s transit before the book\'s entry', 'host: m?.entry?.host ?? m?.transit?.hostId ?? null,', 'host: m?.transit?.hostId ?? m?.entry?.host ?? null,'],
  ['K68', FA, 'the world the page read its list of marches for is not handed over', 'export const marchRecords = fs => ({ world: fs?.marchesRead?.world,', 'export const marchRecords = fs => ({ world: undefined,'],
  ['K69', FA, 'the envelope is handed over in place of the clash record in it', 'inputs: m?.env?.inputs ?? null', 'inputs: m?.env ?? null'],
  // living/actors.mjs — the actor of a trace
  ['K70', AC, 'the cast asks the survey of a trace again: one whose tile has gone out of sight is dropped', TRACE_ACTOR, `if (!t.own && !sees(t.p, t.q, t.tile)) continue;\n    ${TRACE_ACTOR}`],
  ['K71', AC, 'a trace on a tile number one past the Province\'s last is an actor', TRACE_PLACE, 'if (!(isPlace(t?.p, t?.q, t?.tile) || (isPlace(t?.p, t?.q, 0) && t.tile === TILES)) || ![t.bell, t.age].every(Number.isInteger) || t.age < 0) continue;'],
  ['K72', AC, 'a trace with an age below nothing is an actor', TRACE_PLACE, 'if (!isPlace(t?.p, t?.q, t?.tile) || ![t.bell, t.age].every(Number.isInteger)) continue;'],
  ['K73', AC, 'the traces of one Province are one actor by name', "add({ id: `trace:${t.p},${t.q},${t.tile}`, kind: 'trace',", "add({ id: `trace:${t.p},${t.q}`, kind: 'trace',"],
  ['K74', AC, 'every trace is the viewer\'s own', "kind: 'trace', own: !!t.own, faction: null,", "kind: 'trace', own: true, faction: null,"],
  ['K75', AC, 'a trace\'s actor is always new', 'bell: t.bell, age: t.age,\n', 'bell: t.bell, age: 0,\n'],
  ['K76', AC, 'a trace\'s actor carries who the memory says fought (a field that is not drawn)', "kind: 'trace', own: !!t.own, faction: null,", "kind: 'trace', own: !!t.own, faction: null, hosts: t.hosts ?? [],"],
  // living/afar.mjs — the painter of a trace
  ['K77', AF, 'the trace lies on its tile\'s middle, under the host\'s flag', TRACE_AT, 'const i = mid ? 0 : 1, r = (mid ? TRACE.r : TRACE.rWorld) * px, x = p.x - (mid ? 0 : TRACE.leftWorld * px), y = p.y;'],
  ['K78', AF, 'on the world chart the trace lies on the pennon\'s pole', TRACE_AT, 'const i = mid ? 0 : 1, r = (mid ? TRACE.r : TRACE.rWorld) * px, x = p.x, y = p.y - (mid ? TRACE.up : TRACE.upWorld) * px;'],
  ['K79', AF, 'the trace is sized in world px: it shrinks with the zoom', TRACE_AT, 'const i = mid ? 0 : 1, r = (mid ? TRACE.r : TRACE.rWorld), x = p.x - (mid ? 0 : TRACE.leftWorld * px), y = p.y - (mid ? TRACE.up : TRACE.upWorld) * px;'],
  ['K80', AF, 'the trace is as large on the world chart as at the middle distance', TRACE_AT, 'const i = mid ? 0 : 1, r = TRACE.r * px, x = p.x - (mid ? 0 : TRACE.leftWorld * px), y = p.y - (mid ? TRACE.up : TRACE.upWorld) * px;'],
  ['K81', AF, 'the strokes\' widths of the two distances are swapped', TRACE_AT, 'const i = mid ? 1 : 0, r = (mid ? TRACE.r : TRACE.rWorld) * px, x = p.x - (mid ? 0 : TRACE.leftWorld * px), y = p.y - (mid ? TRACE.up : TRACE.upWorld) * px;'],
  ['K82', AF, 'a trace does not pale with its age', `        ${FADE}\n`, ''],
  ['K83', AF, 'a trace older than the table of its paling is drawn with no opacity that is a number', FADE, 'ctx.globalAlpha *= TRACE.fade[age];'],
  ['K84', AF, 'the paling of a trace is not given back: every mark painted after an old trace is pale', `      ctx.save();\n      try {\n        ${FADE}`, `      ${FADE}\n      ctx.save();\n      try {`],
  ['K85', AF, 'the viewer\'s own fight has no gold', GOLD, 'if (false) { burst(); ctx.fillStyle = YOURS.gold;'],
  ['K86', AF, 'every trace is in the viewer\'s gold', GOLD, 'if (true) { burst(); ctx.fillStyle = YOURS.gold;'],
  ['K87', AF, 'the blades have their guards on the world chart too', GUARD, 'if (true) { const gx = hx + (tx - hx) * 0.3,'],
  ['K88', AF, 'the blades have no guards', GUARD, 'if (false) { const gx = hx + (tx - hx) * 0.3,'],
  ['K89', AF, 'the blades do not cross: each runs up its own side', 'tx = x - s * r * 0.74, ty = y - r * 0.74;', 'tx = x + s * r * 0.74, ty = y - r * 0.74;'],
  ['K90', AF, 'the guard lies along its blade, not across it', 'nx = -Math.SQRT1_2 * r * 0.3, ny = s * Math.SQRT1_2 * r * 0.3;', 'nx = -s * Math.SQRT1_2 * r * 0.3, ny = -Math.SQRT1_2 * r * 0.3;'],
  ['K91', AF, 'the blades\' ends are cut flat', "ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash?.([]);\n        blades(); ctx.strokeStyle = TRACE_HALO;", "ctx.lineJoin = 'round'; ctx.setLineDash?.([]);\n        blades(); ctx.strokeStyle = TRACE_HALO;"],
  ['K92', AF, 'a trace has no pale halo: ink on dark land', '        burst(); ctx.strokeStyle = TRACE_HALO; ctx.lineWidth = (a.own ? TRACE.haloOwn[i] : TRACE.halo[i]) * px; ctx.stroke();\n', ''],
  ['K93', AF, 'a trace that cannot be drawn is left out unsaid', "bell: a.bell });\n      n++;\n    } catch (e) { note(e); }", "bell: a.bell });\n      n++;\n    } catch { /* unsaid */ }"],
  ['K94', AF, 'what was drawn of a trace does not say its age or whose it is', "drawn?.push({ id: a.id, part: 'far:trace', x, y, r, age, own: !!a.own, bell: a.bell });", "drawn?.push({ id: a.id, part: 'far:trace', x, y, r });"],
  ['K95', AF, 'a trace is not counted among the marks drawn', 'bell: a.bell });\n      n++;\n', 'bell: a.bell });\n'],
  ['K96', AF, 'a trace is left out of a picture that has a departure\'s mark or an opened seal in it',"if (a.kind !== 'trace') continue;", "if (a.kind !== 'trace' || cast.some(b => b.kind === 'seal' || b.kind === 'landed')) continue;"],
  // living/index.mjs — the memory on the page
  ['K97', IX, 'the page\'s memory of fights is not handed to the facts', TOKENS, 'tokens: near ? map.art?.tokens ?? null : null, warn, far: !near });'],
  ['K98', IX, 'a new memory with every making of the cast: what was judged in the tile view is judged again after stepping back', TOKENS, 'tokens: near ? map.art?.tokens ?? null : null, warn, far: !near, fought: createTraces() });'],
  ['K99', IX, 'the look of a second does not put the records of the viewer\'s own marches away', '    try { fought.keep({ marches: marchRecords(fs) }); } catch (e) { warn(e); }\n', ''],
  ['K100', IX, 'a turn\'s change asks for no picture: a trace on a still far picture keeps its age', `${TURNED} `, ''],
  ['K101', IX, 'a picture is asked for every second while a trace is on the picture', TURNED, 'if (b !== null) { castAt = -Infinity; map.tick?.(); }'],
  ['K102', IX, 'a picture is asked for on a hidden page', 'if (traceBell !== null && !hidden()) {', 'if (traceBell !== null) {'],
  ['K103', IX, 'the turn a far picture\'s traces are of is the clock\'s as it is painted, not its cast\'s: a picture made of the cast of the turn before is taken for this turn\'s, and keeps its age', TRACES_OF, "traceBell = drawn.some(d => d.part === 'far:trace') || fought.ahead() > 0 ? (turnNow(fs)?.bell ?? null) : null;"],
  ['K104', IX, 'the turn is kept while no trace is on the picture: a turn\'s change asks the tile view for a picture', '      drawn = [];\n      traceBell = null;\n', '      drawn = [];\n'],
  // ---------------------------------------------------------------- the third independent check (2026-11-24, the evening): its own rewrites
  // of the third step (Q: its B01–B28 — B07 and B10 as the mended lines have them; its B09 is among the rewrites that
  // are not held, below) and of the second mending (U: its A01–A13)
  ['Q01', TR, 'two Provinces with the same p and the same turn are one clash to the memory (the key leaves q out)', 'const keyOf = (p, q, bell) => `${p},${q}|${bell}`;', 'const keyOf = (p, q, bell) => `${p}|${bell}`;'],
  ['Q02', TR, 'only the two newest of the viewer\'s own hosts are remembered', 'export const OWN_MAX = 512;', 'export const OWN_MAX = 2;'],
  ['Q03', TR, 'one put-away record at a time: of two marches of the viewer\'s own decided between two looks, one is judged', 'export const HELD_MAX = 32;', 'export const HELD_MAX = 1;'],
  ['Q04', TR, 'another world\'s records do not empty the memory of the viewer\'s own hosts', FORGET, 'judged.clear(); asked.clear(); ownLand.clear();'],
  ['Q05', TR, 'another world\'s records do not empty the viewer\'s own lands', FORGET, 'judged.clear(); asked.clear(); ownEver.clear();'],
  ['Q06', TR, 'a tile\'s trace is the viewer\'s own if an OLDER clash on it was (the newer one, which is told, was not)', TRACE_AGE, 'age: bell - c.from, own: mine || !!was?.own });'],
  ['Q07', TR, 'a host of the viewer\'s own that arrived on a tile and did not fight makes another\'s fight there the viewer\'s own (the first rule: "arrived")', `if (!(int(a.fate) && a.fate > 0 && ${FOUGHT})) continue;`, `if (!(int(a.fate) && a.fate > 0 && (${FOUGHT} || (inputs.arrivals ?? []).some(b => b && b !== a && b.tile === a.tile && (b.present === 1 || b.present === true) && Number(b.troopsAfter) < Number(b.troops))))) continue;`],
  ['Q08', TR, 'a look does not put the records of the viewer\'s own marches away itself (only the look of a second does)', '      keep(marches);\n', ''],
  ['Q10', TR, 'of two rows of one clash only the first row\'s host is remembered as the viewer\'s own', 'if (host !== null) had.hosts.add(host); continue; }', 'continue; }'],
  ['Q11', TR, 'sight is asked of (q, p), not of (p, q)', 'level = Number(sight(w.p, w.q, t.tile)) || 0;', 'level = Number(sight(w.q, w.p, t.tile)) || 0;'],
  ['Q12', FA, 'the Province of a village of the viewer\'s own is not its land', 'land(h); if (int(h?.p)', 'if (int(h?.p)'],
  ['Q13', FA, 'the board\'s rows of the viewer\'s own hosts are not handed to the memory', '[...(board?.hosts ?? []).map(h => h?.id), ...(survey?.ownHosts ?? []),', '[...(survey?.ownHosts ?? []),'],
  ['Q14', FA, 'the hosts of the board\'s marches are not handed to the memory', '...(board?.marches ?? []).map(m => m?.host),', ''],
  ['Q15', FA, 'a survey with no word for a Province reads no Province, though its word for a place of it says one is in sight (a page with no survey — the spectator\'s — reads none since 2026-12-07: there this changes nothing)', 'survey.province(p, q)?.max >= 3 : !fog && sight(p, q) >= 3), ownHosts, ownTiles, ownLands,', 'survey.province(p, q)?.max >= 3 : false), ownHosts, ownTiles, ownLands,'],
  ['Q16', FA, 'a march this browser holds no order of is not among the records shown', 'rows: (fs?.marches ?? []).map(m =>', 'rows: (fs?.marches ?? []).filter(m => m?.entry).map(m =>'],
  ['Q17', FA, 'the earliest decision is asked of the turn after the clash\'s', 'decideBell: T => { const at = decideFrom(T);', 'decideBell: T => { const at = decideFrom(T + 1);'],
  ['Q18', FA, 'a reading that does not say which it is for is a tile picture\'s', 'far = true, fought = null } = {}) {', 'far = false, fought = null } = {}) {'],
  ['Q19', AF, 'each blade\'s guard lies at the crossing: a star, not two blades', 'const gx = hx + (tx - hx) * 0.3, gy = hy + (ty - hy) * 0.3,', 'const gx = hx + (tx - hx) * 0.5, gy = hy + (ty - hy) * 0.5,'],
  ['Q20', AF, 'a trace is drawn at its own opacity whatever the opacity the picture is painted with', FADE, 'ctx.globalAlpha = TRACE.fade[Math.min(age, TRACE.fade.length - 1)];'],
  ['Q21', AF, 'a trace does not clear the dashes of whatever was painted before it', "ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash?.([]);\n        burst(); ctx.strokeStyle = TRACE_HALO;", "ctx.lineCap = 'round'; ctx.lineJoin = 'round';\n        burst(); ctx.strokeStyle = TRACE_HALO;"],
  ['Q22', AF, 'the blades\' hilts lie barely under the middle: two flat strokes', 'const hx = x + s * r * 0.74, hy = y + r * 0.74,', 'const hx = x + s * r * 0.74, hy = y + r * 0.2,'],
  ['Q23', AF, 'on the world chart the cross lies to the RIGHT of the pole, under the pennon\'s cloth', 'x = p.x - (mid ? 0 : TRACE.leftWorld * px),', 'x = p.x + (mid ? 0 : TRACE.leftWorld * px),'],
  ['Q24', AF, 'the pale and the ink are swapped: a wide dark halo round a pale burst', "const TRACE_HALO = 'rgba(250,246,232,.85)', TRACE_INK = 'rgba(20,14,6,.88)', TRACE_RIM = 'rgba(20,14,6,.92)';", "const TRACE_INK = 'rgba(250,246,232,.85)', TRACE_HALO = 'rgba(20,14,6,.88)', TRACE_RIM = 'rgba(20,14,6,.92)';"],
  ['Q25', IX, 'taken off, the living map goes on with its look of a second (and may ask the map for pictures)', '      if (foundTick) globalThis.clearInterval?.(foundTick);\n', ''],
  ['Q26', IX, 'the records of the viewer\'s own marches are put away only while the page is hidden', 'try { fought.keep({ marches: marchRecords(fs) }); } catch (e) { warn(e); }', 'try { if (hidden()) fought.keep({ marches: marchRecords(fs) }); } catch (e) { warn(e); }'],
  ['Q27', IX, 'a clock that steps back a turn asks for no picture', TURNED, 'if (b !== null && b > traceBell) { castAt = -Infinity; map.tick?.(); }'],
  ['Q28', AC, 'a trace\'s name carries its clash\'s turn', 'add({ id: `trace:${t.p},${t.q},${t.tile}`, kind:', 'add({ id: `trace:${t.p},${t.q},${t.tile}@${t.bell}`, kind:'],
  ['U01', FA, 'the rosters read again for a host of an old record are the OLD ones alone', 'if (!pv?.entries || old(env)) continue;', 'if (!pv?.entries || !old(env)) continue;'],
  ['U02', FA, 'a host that marched on takes its place among its tile\'s flags from the roster of the Province it LEFT', 'rosterPlace(h.p, h.q, String(h.id))', 'rosterPlace(row.p, row.q, String(row.id))'],
  ['U03', FA, 'whether a host that marched on can be given an order (the pip) is read from the OLD row', READY, 'ready: canAct(row, nowBell)'],
  ['U04', FA, 'the stamina of a host that marched on is the OLD row\'s (a bar that grew by the turn while the page read nothing)', 'steady(h.stamina)', 'steady(row.stamina)'],
  ['U05', FA, 'whether a host that marched on stands on its own village is read from the OLD row', 'home: !!h.home, garrison: !!h.home', 'home: !!row.home, garrison: !!row.home'],
  ['U06', FA, 'a host no fresh record has keeps the row of its old one (the fallen host is back)', 'return fresh.get(id) ?? null;', 'return fresh.get(id) ?? (board?.hosts ?? []).find(r => String(r.id) === id) ?? null;'],
  ['U07', FA, 'whether a host that marched on is on a march is asked of the OLD row: with its march still listed it has no flag where it arrived', 'afoot(h)) continue;', 'afoot(row)) continue;'],
  ['U08', BO, 'the single line of the viewer\'s nation has its teeth OUT of the land (the colour says "ours", the teeth "theirs")', "{ ...(border.ours < border.theirs ? ours : theirs), of: 'one', inset: BORDER.one }", "{ ...(border.ours < border.theirs ? ours : theirs), of: 'one', inset: BORDER.one, out: true }"],
  ['U09', BO, 'the single line is always in the colour of the nation whose land it is (its teeth as the line\'s own)', "{ ...(border.ours < border.theirs ? ours : theirs), of: 'one', inset: BORDER.one }", "{ ...(border.ours < border.theirs ? ours : theirs), of: 'one', inset: BORDER.one, by: border.nation }"],
  ['U10', BO, 'a side keeps two teeth until the whole side is narrower than a foot (teeth half a foot wide)', 'const count = per > 1 && len / per < foot ? 1 : per;', 'const count = per > 1 && len < foot ? 1 : per;'],
  ['U11', BO, 'a side whose two teeth would be narrow carries none', 'const count = per > 1 && len / per < foot ? 1 : per;', 'const count = per > 1 && len / per < foot ? 0 : per;'],
  ['U12', AF, 'the painter\'s "too short for a tooth" is half an edge in SCREEN px: from afar no side carries a tooth', 'short: RADIUS / 2, foot: BORDER.foot * px })', 'short: RADIUS / 2 * px, foot: BORDER.foot * px })'],
  ['U13', AF, 'the painter asks for a least foot of half the size (two teeth where each is 2.5 px)', 'short: RADIUS / 2, foot: BORDER.foot * px })', 'short: RADIUS / 2, foot: BORDER.foot * px / 2 })'],
  // ---------------------------------------------------------------- the mending of that check's findings (the implementer's)
  ['Y01', TR, 'another viewer of the page does not empty the memory: the former viewer\'s traces, and hosts, are this one\'s', 'world = here; who = viewer; forget(); }', 'const sameWorld = here === world; world = here; who = viewer; if (!sameWorld) forget(); }'],
  ['Y02', TR, 'a record of a march put away for another viewer is read', HELD_ROW, 'if (h.world !== world || gone(T)) continue;'],
  ['Y03', TR, 'the wait for a clash goes on after its Province\'s record names another turn: the map\'s reader reads that other turn\'s clash', 'if (gone(w.bell) || latest.get(`${w.p},${w.q}`) !== w.bell) {', 'if (gone(w.bell)) {'],
  ['Y04', TR, 'a wait that was let go is taken up again', 'if (!gone(w.bell)) judged.set(key, { ...w, from: earliest(w.bell), tiles: [], unread: true }); ', ''],
  ['Y05', TR, 'a clock that dips before a clash\'s turn lets it be judged a second time', 'if (bell > lastAsk(c.bell)) judged.delete(key);', 'if (gone(c.bell)) judged.delete(key);'],
  ['Y06', TR, 'a record\'s moment however far ahead of the page\'s clock is believed: its trace is not told until that turn comes', AHEAD, 'return d;'],
  ['Y07', TR, 'a host handed over at every look is let go as soon as others fill the memory', 'ownEver.delete(k); ownEver.add(k);', 'ownEver.add(k);'],
  ['Y08', TR, 'a tile is the viewer\'s own only by the hosts known when its clash was judged: a host listed later does not make it so', 'fought: t.fought });', 'fought: t.fought.filter(id => ownEver.has(id)) });'],
  // (Y09 — the look does not leave out a clash that is not asked for now — is among the rewrites that are not held,
  // below: since the mending of the fourth check it changes nothing)
  ['Y10', FA, 'the page\'s viewer is not handed to the memory', 'bell, viewer: viewerOf(fs),', 'bell,'],
  ['Y11', FA, 'the viewer is the wallet even while an NFT is played', 'fs?.resident?.asset ?? fs?.wallet?.address ?? null', 'fs?.wallet?.address ?? null'],
  ['Y12', FA, 'whom the list of marches was read for is not handed over', 'viewer: fs?.marchesRead?.viewer ?? null,', 'viewer: null,'],
  ['Y13', FA, 'of two fresh rosters that have a host the first is its row, though it stands in the second', 'if (!had || (made.standing && !had.standing)) fresh.set(made.id, made);', 'if (!had) fresh.set(made.id, made);'],
  ['Y14', FA, 'the row read again is made for turn 0: a host mustered for a turn that has begun does not stand', 'made.standing = isStanding(made, nowBell);', 'made.standing = isStanding(made, 0);'],
  ['Y15', IX, 'the picture asked for at a turn\'s change is made of the cast the page has, young as it is', TURNED, 'if (b !== null && b !== traceBell) { map.tick?.(); }'],
  ['Y16', IX, 'a picture is asked for once only: none is made, and the trace keeps its age', TURNED, 'if (b !== null && b !== traceBell) { castAt = -Infinity; map.tick?.(); traceBell = b; }'],
  ['Y17', IX, 'the turn a cast was made in is not kept: no far picture is ever known to be of another turn', '      castBell = facts ? facts.bell : null;\n', ''],
  // ---------------------------------------------------------------- the fourth step: the far words (the implementer's)
  // living/farwords.mjs: what a border's lines are said to mean, where a land's words may stand
  ['Z01', FW, 'war is said of a nation that lets the viewer\'s pass, and passage of one at war', 's === 0 ? L`戦争` : s === 1 ? L`通行を許す`', 's === 1 ? L`戦争` : s === 0 ? L`通行を許す`'],
  ['Z02', FW, 'what is no stance is said as an alliance', 's === 2 ? L`同盟` : \'\';', 'L`同盟`;'],
  ['Z03', FW, 'two stances that differ are said as one line of the first', 'if (theirs === ours) return [{', 'if (theirs <= ours) return [{'],
  ['Z04', FW, 'the line of that nation\'s stance names the viewer\'s nation as the one that declared it', 'text: `${who} → ${you}: ${a}`', 'text: `${you} → ${who}: ${a}`'],
  ['Z05', FW, 'the viewer\'s nation\'s line says the OTHER nation\'s stance', 'text: `${you} → ${who}: ${b}`', 'text: `${you} → ${who}: ${a}`'],
  ['Z06', FW, 'the viewer\'s nation\'s line is marked in the other nation\'s colour', "by: int(viewer) ? viewer : null, of: 'ours'", "by: nation, of: 'ours'"],
  ['Z07', FW, 'the one line that says both is marked in the viewer\'s nation\'s colour', "by: nation, of: 'both'", "by: viewer, of: 'both'"],
  ['Z08', FW, 'the viewer\'s own nation\'s land is given words about itself', '|| !int(nation) || nation === viewer) return [];', '|| !int(nation)) return [];'],
  ['Z09', FW, 'a land with no name is given words all the same', 'if (!who || !a || !b ||', 'if (!a || !b ||'],
  ['Z10', FW, 'a border of one stance alone (the other not said) is given words', 'if (!who || !a || !b ||', 'if (!who || !a ||'],
  ['Z11', FW, 'a land\'s words are asked at its Province FARTHEST from the picture\'s middle', '? a.d - b.d : a.s.x - b.s.x', '? b.d - a.d : a.s.x - b.s.x'],
  ['Z12', FW, 'the picture\'s margin is not kept at its left and right sides', 'halfW = view.w / 2 - margin,', 'halfW = view.w / 2,'],
  ['Z13', FW, 'the picture\'s margin is not kept at its top and bottom', 'halfH = view.h / 2 - margin,', 'halfH = view.h / 2,'],
  ['Z14', FW, 'a Province out of the picture to one side only is taken as in it', 'if (Math.abs(dx) > halfW || Math.abs(dy) > halfH) continue;', 'if (Math.abs(dx) > halfW && Math.abs(dy) > halfH) continue;'],
  ['Z15', FW, 'of two Provinces as near as each other the one further RIGHT is first (not the same choice in every picture)', ': a.s.x - b.s.x || a.s.y - b.s.y', ': b.s.x - a.s.x || a.s.y - b.s.y'],
  ['Z16', FW, 'of two as near, one above the other, the lower is first', ': a.s.x - b.s.x || a.s.y - b.s.y', ': a.s.x - b.s.x || b.s.y - a.s.y'],
  ['Z17', FW, 'a place is handed back as a copy of what was handed in, not as it came', '.map(e => e.s);', '.map(e => ({ ...e.s }));'],
  ['Z18', FW, 'a name of three numbers is read as a Province', 'w.length === 2 &&', 'w.length >= 2 &&'],
  ['Z19', FW, 'a name that is no number is read as a Province', 'w.every(t => /^-?\\d+$/.test(t))', "w.every(t => t !== '')"],
  // living/afar.mjs: laying the far words
  ['Z20', AF, 'a border is said in words though this picture has not drawn it', "if (a.kind !== 'border' || !borders.has(a.id)) continue;", "if (a.kind !== 'border') continue;"],
  ['Z21', AF, 'a land\'s words are asked, and laid, OVER the middle of its Province (on what the map draws there)', `${BLOCK}\n        if (!move) continue;\n        ${BLOCK_Y}`, `${BLOCK.replace('y: at.y + FAR_WORDS.under * k,', 'y: at.y - FAR_WORDS.under * k - high,')}\n        if (!move) continue;\n        let y = at.y - FAR_WORDS.under * k - high + move.dy;`],
  ['Z22', AF, 'a border\'s second line is asked where the first lies', 'y = box.y + box.h + FAR_WORDS.stack * k; n++;', 'y = box.y; n++;'],
  ['Z23', AF, 'a border\'s lines do not follow the room that was found for them aside: they are laid where they were first asked', LINE, LINE.replace('at.x + move.dx, y,', 'at.x, y,')],
  ['Z24', AF, 'only the nearest Province of a land is tried: with no room there the land has no words', '.slice(0, FAR_WORDS.tries)) {', '.slice(0, 1)) {'],
  ['Z25', AF, 'every Province of a land is tried, however many', '.slice(0, FAR_WORDS.tries)) {', ') {'],
  ['Z26', AF, 'a land\'s words are laid at every Province tried, not at the first that has room', '        break;\n', ''],
  ['Z27', AF, 'a line that has no free place near is laid all the same', "    if (!room(anchor, { x: x - p.tw / 2, y: place === 'below' ? y + gap * k : y - gap * k - p.th, w: p.tw, h: p.th })) return null;\n", ''],
  // (Z28 — the painter does not measure the pass's answer once more itself — is gone: the mending of the fourth check
  // took that measure out, for it counted how far a plate is slid in from the picture's side; how far a line may
  // stand aside is the pass's to hold, with the reach it is handed: Z29, Z30, H01)
  ['Z29', AF, 'the place is TAKEN when it is first asked: the tag painter then finds it taken', '{ solid: false, reach: FAR_WORDS.reach });', '{ reach: FAR_WORDS.reach });'],
  ['Z30', AF, 'a line that yields may stand twice as far from where it is asked', '{ solid: false, reach: FAR_WORDS.reach });', '{ solid: false, reach: FAR_WORDS.reach * 2 });'],
  ['Z31', AF, 'a plate is measured without its margins', '?? String(text).length * FAR_WORDS.size * k) + 22 * k, th: (FAR_WORDS.size + 10) * k }; } finally { g.restore(); }', '?? String(text).length * FAR_WORDS.size * k) + 12 * k, th: (FAR_WORDS.size + 10) * k }; } finally { g.restore(); }'],
  ['Z32', AF, 'a plate is measured too low', 'th: (FAR_WORDS.size + 10) * k }; } finally { g.restore(); }', 'th: FAR_WORDS.size * k }; } finally { g.restore(); }'],
  ['Z33', AF, 'a plate is measured in a lighter face than it is written in', 'g.font = `600 ${FAR_WORDS.size * k}px ${WORD_FACE}`;', 'g.font = `${FAR_WORDS.size * k}px ${WORD_FACE}`;'],
  ['Z34', AF, 'a plate is measured in another face than it is written in', "const WORD_FACE = '\"Hiragino Mincho ProN\", ", "const WORD_FACE = '\"Hiragino Sans\", "],
  ['Z35', AF, 'every departure in the cast is said in words, however many', 'of seals.slice(0, SEAL_TAGS)) {', 'of seals) {'],
  ['Z36', AF, 'the departures said are the first of the cast, not the nearest to the picture\'s middle', 'if (sized) seals.sort(', 'if (false) seals.sort('],
  ['Z37', AF, 'the departures FARTHEST from the picture\'s middle are said', 'seals.sort((s, t) => s.d - t.d ||', 'seals.sort((s, t) => t.d - s.d ||'],
  ['Z38', AF, 'of two as near, the one that arrives LATER is said first', '|| s.turn - t.turn ||', '|| t.turn - s.turn ||'],
  ['Z39', AF, 'of two as near that arrive together, the later name is said first', "(String(s.a.id) < String(t.a.id) ? -1 : 1));", "(String(s.a.id) < String(t.a.id) ? 1 : -1));"],
  ['Z40', AF, 'a departure\'s line is asked under its badge, on the tile it left', SEAL_LAY, SEAL_LAY.replace('{ gap: FAR_WORDS.seal,', "{ place: 'below', gap: FAR_WORDS.seal,")],
  ['Z41', AF, 'a departure\'s line is asked over the middle of its tile, on its badge', 'const from = { x: p.x, y: p.y - RADIUS * 0.5 };', 'const from = { x: p.x, y: p.y };'],
  ['Z42', AF, 'another nation\'s departure is said in the words of the viewer\'s own march', 'const text = sealText(a), box = lay(from.x, from.y,', 'const text = marchTagText(Number.isInteger(a.arriveBell) ? a.arriveBell : null), box = lay(from.x, from.y,'],
  ['Z43', AF, 'another\'s caravan is said in words', "if (a.kind !== 'cart' || !a.own || !(a.hexes?.length > 1)) continue;", "if (a.kind !== 'cart' || !(a.hexes?.length > 1)) continue;"],
  ['Z44', AF, 'a caravan\'s line begins with the word for what it is (the cart says that)', 'cartText(a, { named: false })', 'cartText(a)'],
  ['Z45', AF, 'a caravan\'s line is asked on its cart', '{ gap: FAR_WORDS.cart, anchor: { x: at.x, y: at.y } });', '{ gap: 2, anchor: { x: at.x, y: at.y } });'],
  ['Z46', AF, 'a departure\'s line is tied to its badge by a thin line (a first version did: where two hosts left one tile the tie of the upper line ran through the lower)', "{ gap: FAR_WORDS.seal, anchor: from });\n      if (!box) continue;\n", "{ gap: FAR_WORDS.seal, anchor: from });\n      if (!box) continue;\n      g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(from.x, box.y + box.h); g.stroke();\n"],
  ['Z47', AF, 'a caravan\'s line is tied to its cart by a thin line', "{ gap: FAR_WORDS.cart, anchor: { x: at.x, y: at.y } });\n      if (!box) continue;\n", "{ gap: FAR_WORDS.cart, anchor: { x: at.x, y: at.y } });\n      if (!box) continue;\n      g.beginPath(); g.moveTo(at.x, at.y); g.lineTo(at.x, box.y + box.h); g.stroke();\n"],
  ['Z50', AF, 'a border\'s words carry no nation\'s colour', LINE, LINE.replace(', alpha, ...(FACTION_COLORS[line.by] ? { accent: FACTION_COLORS[line.by] } : {}) });', ', alpha });')],
  ['Z51', AF, 'both lines of a border are marked in the land\'s nation\'s colour', LINE, LINE.replace('...(FACTION_COLORS[line.by] ? { accent: FACTION_COLORS[line.by] } : {})', '...(FACTION_COLORS[a.faction] ? { accent: FACTION_COLORS[a.faction] } : {})')],
  ['Z52', AF, 'the viewer\'s nation is not handed to the words', 'viewer: faction, theirs: a.theirs, ours: a.ours });', 'viewer: null, theirs: a.theirs, ours: a.ours });'],
  ['Z53', AF, 'what each nation has declared is handed over the wrong way round', 'viewer: faction, theirs: a.theirs, ours: a.ours });', 'viewer: faction, theirs: a.ours, ours: a.theirs });'],
  ['Z54', AF, 'a land is named by the viewer\'s nation\'s name', 'who: factionName(a.faction), nation: a.faction,', 'who: factionName(faction), nation: a.faction,'],
  ['Z55', AF, 'the picture\'s middle is taken to be its corner', '{ x: size.w / 2, y: size.h / 2, w: size.w, h: size.h }, FAR_WORDS.margin)', '{ x: 0, y: 0, w: size.w, h: size.h }, FAR_WORDS.margin)'],
  ['Z56', AF, 'the picture\'s margin is not asked for', 'w: size.w, h: size.h }, FAR_WORDS.margin)', 'w: size.w, h: size.h }, 0)'],
  ['Z57', AF, 'a border\'s line is called a march\'s, a departure\'s or a cart\'s', "drawn?.push({ id: a.id, part: 'far:words', of: line.of, by: line.by, text: line.text });", "drawn?.push({ id: a.id, part: 'far:tag', text: line.text });"],
  ['Z58', AF, 'the viewer\'s own march\'s line yields too: with no room it is left out', "const box = paintBellTag(g, at.x, at.y, text, { zoom, place: 'above', gap: 12, anchor: { x: at.x, y: at.y }, pass: asked, size: FAR_WORDS.size });", 'const box = lay(at.x, at.y, text, { gap: 12, anchor: { x: at.x, y: at.y } });'],
  ['Z59', AF, 'the march\'s line is written larger than the other far words', "anchor: { x: at.x, y: at.y }, pass: asked, size: FAR_WORDS.size });", "anchor: { x: at.x, y: at.y }, pass: asked, size: 13 });"],
  ['Z60', AF, 'a departure with no place stops every word after it', SEAL_ROW, SEAL_ROW.replace('note(e); }', 'note(e); return n; }')],
  ['Z61', AF, 'a seal that cannot be said is not told of', SEAL_ROW, SEAL_ROW.replace('} catch (e) { note(e); }', '} catch { /* not told */ }')],
  ['Z62', AF, 'the far words are larger than the tile view\'s own', 'export const FAR_WORDS = Object.freeze({ size: 11.5,', 'export const FAR_WORDS = Object.freeze({ size: 13,'],
  // living/index.mjs: the page's call
  ['Z70', IX, 'a border is said in words wherever the cast holds one, drawn or not (another lens of the map, `?borders=0`)', 'borders: lined, marks, warn });', "borders: new Set(cast.filter(a => a.kind === 'border').map(a => a.id)), marks, warn });"],
  ['Z71', IX, 'the painter is not told how the picture shows the world: no land has words', 'seen: seenAt, size: { w: W, h: H },', 'seen: null, size: { w: W, h: H },'],
  ['Z72', IX, 'the painter is told of a FLAT picture: a land is asked for in the picture where the tilted board does not show it', 'seen: seenAt, size: { w: W, h: H },', 'seen: (wx, wy) => ({ x: (wx - v.x) * z + W / 2, y: (wy - v.y) * z + H / 2 }), size: { w: W, h: H },'],
  ['Z73', IX, 'the picture\'s width and height are handed over the wrong way round', 'seen: seenAt, size: { w: W, h: H },', 'seen: seenAt, size: { w: H, h: W },'],
  ['Z74', IX, 'the viewer\'s nation is not handed to the far words', "size: { w: W, h: H }, faction: Number.isInteger(model?.viewerFaction) ? model.viewerFaction : null, borders: lined", 'size: { w: W, h: H }, faction: null, borders: lined'],
  ['Z75', IX, 'a slip while the far words are laid is not told of', 'size: { w: W, h: H }, marks, warn });', 'size: { w: W, h: H }, marks });'],
  ['Z76', IX, 'the borders drawn are looked for among the flags', "const lined = new Set(drawn.filter(d => d.part === 'far:border').map(d => d.id));", "const lined = new Set(drawn.filter(d => d.part === 'far:host').map(d => d.id));"],
  // ---------------------------------------------------------------- the fourth independent check (2026-11-24, the night): its own rewrites
  // of the fourth step (H: its W01–W25) and of the mending of the third check's findings (J: its V01–V15), each put
  // to the code as it is after the mending of what it found. Worded anew for lines that were rewritten: H01, H02,
  // H05 (the other way round: the code has since taken what that rewrite put — a departure's line stands about its
  // badge), H07, H08, H10, H16, H17, H18, H23, H24; H01 (the painter no longer measures how far a line stands aside:
  // the pass does, with the reach it is handed — the rewrite hands it the wrong unit). Not here: its W06 (a land's
  // first line said twice: the lines of a border are asked as one block now, and no small rewrite says it — Z26 is
  // the nearest), its W25 (it is M06), its V08 (it is K103) and its V09 (it is K104). Its W15 is H15, among the
  // rewrites that are not held (below).
  ['H01', AF, 'how far a line may stand aside is handed to the pass in the board\'s px, not the screen\'s: at the middle distance it may stand two and a half times as far', '{ solid: false, reach: FAR_WORDS.reach });', '{ solid: false, reach: FAR_WORDS.reach * k });'],
  ['H02', AF, 'room is asked for a border\'s first line alone: its second is laid where it has none', BLOCK, BLOCK.replace('h: high', 'h: plates[0].th')],
  ['H03', IX, 'the flags are laid AFTER the words: no flag\'s box is in the pass when a line is asked its place, and a flag is painted over the words', LAID, `${LAID.replace(`      ${LAY}\n`, '')}      ${LAY}\n`],
  ['H04', FW, 'the Province "nearest the picture\'s middle" is the nearest along the picture\'s sides, not straight', 'inside.push({ s, d: Math.hypot(dx, dy) });', 'inside.push({ s, d: Math.abs(dx) + Math.abs(dy) });'],
  ['H05', AF, 'a departure\'s line stands upright about the tile it left, not about its badge: on the tilted board it stands higher over the badge than asked', SEAL_LAY, SEAL_LAY.replace('anchor: from', 'anchor: placePoint(a.place)')],
  ['H07', AF, 'a border\'s words stand upright about the place they are asked, not about the Province\'s middle', LINE, LINE.replace('anchor: at,', 'anchor: { x: at.x + move.dx, y },')],
  ['H08', AF, 'the place first asked is under the point where the tag painter then lays the line over it (and the other way round)', "y: place === 'below' ? y + gap * k : y - gap * k - p.th, w: p.tw, h: p.th })) return null;", "y: place === 'below' ? y - gap * k - p.th : y + gap * k, w: p.tw, h: p.th })) return null;"],
  ['H09', AF, 'the tag painter is not handed the pass: a line is drawn where it was asked though it was told aside, and takes no place', 'return paintBellTag(g, x, y, text, { zoom, place, gap, anchor, pass: asked, size: FAR_WORDS.size });', 'return paintBellTag(g, x, y, text, { zoom, place, gap, anchor, size: FAR_WORDS.size });'],
  ['H10', AF, 'of two departures as near, the turn they arrive in does not decide which is said', 'seals.push({ a, from, d, turn: Number.isInteger(a.arriveBell) ? a.arriveBell : 0 });', 'seals.push({ a, from, d, turn: 0 });'],
  ['H11', AF, 'a host that has arrived and is open is said in a departure\'s words', "  const seals = [];\n  for (const a of cast ?? []) {\n    if (a.kind !== 'seal') continue;", "  const seals = [];\n  for (const a of cast ?? []) {\n    if (a.kind !== 'seal' && a.kind !== 'landed') continue;"],
  ['H12', FW, 'the one line of a border names the viewer\'s nation first', "if (theirs === ours) return [{ text: `${who} ↔ ${you}: ${a}`, by: nation, of: 'both' }];", "if (theirs === ours) return [{ text: `${you} ↔ ${who}: ${a}`, by: nation, of: 'both' }];"],
  ['H13', FW, 'a Province with a negative number is no Province: lands to the west and north have no words', 'w.every(t => /^-?\\d+$/.test(t))', 'w.every(t => /^\\d+$/.test(t))'],
  ['H14', FW, 'a Province whose middle is on the margin\'s line is out of the picture', 'if (Math.abs(dx) > halfW || Math.abs(dy) > halfH) continue;', 'if (Math.abs(dx) >= halfW || Math.abs(dy) >= halfH) continue;'],
  // (its W15 — a land's words under tile 30 of its Province, not under its middle — is among the rewrites that are not
  // held, below, as H15: tile 30 is the middle)
  ['H16', AF, 'a departure the picture cannot place is among those said, as if it were at the picture\'s middle', `${IN_PICTURE}\n        d = Math.hypot(s.x - size.w / 2, s.y - size.h / 2);`, 'if (s && !inPicture(s)) continue;\n        d = s ? Math.hypot(s.x - size.w / 2, s.y - size.h / 2) : 0;'],
  ['H17', AF, 'the box first asked begins at the line\'s middle (half its width to the right of the plate that is then made)', 'if (!room(anchor, { x: x - p.tw / 2, y: place', 'if (!room(anchor, { x: x, y: place'],
  ['H18', AF, 'a caravan\'s line names where the cart IS, not what it carries and where to (the words of a caravan that has no load)', 'const text = cartText(a, { named: false }), box = lay(', 'const text = cartText({ ...a, cargo: [] }, { named: false }), box = lay('],
  ['H19', AF, 'words are said without the caller saying how the picture shows the world (a land\'s words then fail, and are told of)', 'if (sized && borders?.size) for (const a of cast ?? []) {', 'if (borders?.size) for (const a of cast ?? []) {'],
  ['H20', AF, 'the far words are said on any picture that is not the world chart', "if (!g?.save || !(zoom > 0) || lod !== 'province') return 0;", "if (!g?.save || !(zoom > 0) || lod === 'world') return 0;"],
  ['H21', AF, 'a caravan\'s line is laid before the departures\': of the two it has the room', SEAL_LINES + CART_LINES, CART_LINES + SEAL_LINES],
  ['H22', AF, 'the lands\' words are laid before the departures\' and the caravans\' lines (the order before it was changed)', SEAL_LINES + CART_LINES + LAND_LINES, LAND_LINES + SEAL_LINES + CART_LINES],
  ['H23', AF, 'the first asking is about the place asked, the tag painter\'s about the anchor: on the tilted board two places', 'move = asked.place(anchor.x, anchor.y, box, {', 'move = asked.place(box.x + box.w / 2, box.y, box, {'],
  ['H24', AF, 'a land\'s words are marked in the DARK shade of its nation — the very colour its line on the ground is drawn in', LINE, LINE.replace('...(FACTION_COLORS[line.by] ? { accent: FACTION_COLORS[line.by] } : {})', '...(FACTION_DARK[line.by] ? { accent: FACTION_DARK[line.by] } : {})')],
  ['J01', TR, 'another viewer, or another world, does not end the waits for clashes\' records', FORGET, 'judged.clear(); ownEver.clear(); ownLand.clear();'],
  ['J02', TR, 'the hosts of a march record put away for ANOTHER viewer are remembered as this viewer\'s own', `${HELD_ROW}\n        for (const id of h.hosts) own(id);`, `for (const id of h.hosts) own(id);\n        ${HELD_ROW}`],
  ['J03', FA, 'a row read again is "at home" on any tile with its village\'s number, in whatever Province', 'made.home = pv.p === h.p && pv.q === h.q && r.tile === h.tile;', 'made.home = r.tile === h.tile;'],
  ['J04', FA, 'the rosters are read again for the viewer\'s first village alone', '(fs.holdings ?? []).forEach((h, holding) => {', '(fs.holdings ?? []).slice(0, 1).forEach((h, holding) => {'],
  ['J05', FA, 'a row read again is never at rest (the pip of a host that cannot be ordered yet)', 'stamina: r.stamina, readyBell: r.readyBell ?? 0, fromBell: r.fromBell ?? 0 };', 'stamina: r.stamina, readyBell: 0, fromBell: r.fromBell ?? 0 };'],
  ['J06', FA, 'a row read again is of the first kind of troops, whatever its roster says', 'p: pv.p, q: pv.q, tile: r.tile, unit: r.unit, troops: r.troops, state: r.state,', 'p: pv.p, q: pv.q, tile: r.tile, unit: 0, troops: r.troops, state: r.state,'],
  ['J07', FA, 'the list of marches is taken as read for whoever looks now', 'viewer: fs?.marchesRead?.viewer ?? null,', 'viewer: viewerOf(fs),'],
  ['J10', TR, 'a march of one viewer and a march of another into one clash are one put-away record, the first viewer\'s', 'if (had && had.world === marches.world && had.viewer === whose) {', 'if (had && had.world === marches.world) {'],
  ['J11', TR, 'a Province\'s present turn is noted only when its clash is new to the memory: a wait ends at the next look', '        latest.set(`${pv.p},${pv.q}`, sum.bell);\n        const key = keyOf(pv.p, pv.q, sum.bell);\n        if (judged.has(key) || asked.has(key) || gone(sum.bell)) continue;', '        const key = keyOf(pv.p, pv.q, sum.bell);\n        if (judged.has(key) || asked.has(key) || gone(sum.bell)) continue;\n        latest.set(`${pv.p},${pv.q}`, sum.bell);'],
  ['J12', TR, 'a trace on a tile out of sight is the viewer\'s own by its village alone: a host\'s fight there is not told', MINE, 'const ownAt = t => t.village || (t.seen && t.fought.some(id => ownEver.has(id)));'],
  ['J13', TR, 'a wait is not ended when the page holds no Province of that name any more', 'if (gone(w.bell) || latest.get(`${w.p},${w.q}`) !== w.bell) {', 'if (gone(w.bell) || (latest.has(`${w.p},${w.q}`) && latest.get(`${w.p},${w.q}`) !== w.bell)) {'],
  ['J14', TR, 'a record put away for a viewer is read for nobody (a page with no wallet): its hosts are nobody\'s', HELD_ROW, 'if (h.world !== world || (who !== null && h.viewer !== who) || gone(T)) continue;'],
  ['J15', FA, 'a row read again keeps the board\'s word of whether it stands (a host sealed in the fresh roster stands)', 'made.standing = isStanding(made, nowBell); made.forming = isForming(made, nowBell); made.sealed = r.state === 3;', 'made.standing = true; made.forming = isForming(made, nowBell); made.sealed = r.state === 3;'],
  // ---------------------------------------------------------------- the mending of that check's findings (the implementer's)
  // living/traces.mjs: a clash the viewer does not read, a judgement made without the record, a village, a moment ahead
  ['L01', TR, 'a judgement made without the clash\'s record is final: the record of the viewer\'s own march, when it comes, is not judged — its fight in a Province the viewer does not read leaves no trace', OWN_RECORD, OWN_RECORD.replace('!had || had.unread', '!had')],
  ['L02', TR, 'a turn without an engagement is judged for good, not "without its record": the viewer\'s own march\'s record of that turn is not judged', NO_FIGHT, NO_FIGHT.replace(', unread: true', '')],
  ['L03', TR, 'a wait that ended is judged for good, not "without its record"', LET_GO, LET_GO.replace(', unread: true', '')],
  ['L04', TR, 'a clash of a Province the viewer does not read is judged at once, "without its record": it is never asked for when the viewer comes to read the Province', NOT_READ, `${NOT_READ} else judged.set(key, { ...w, from: earliest(sum.bell), tiles: [], unread: true });`],
  // (the village's rule was written three times in one night: asked at the looks inside a trace's turns; then the
  // tiles the page had listed remembered with their turns — withdrawn: L80 —; now asked at every look, of the clashes
  // judged by then. L05–L07 are put to the lines as they are)
  ['L05', TR, 'a village is asked only at the looks inside a trace\'s turns: one listed when its clash is judged a turn ahead of the page\'s clock, and dropped by the turn the trace is told in, is another\'s', VILLAGE, VILLAGE.replace('for (const t of c.tiles)', 'if (!(bell > c.from + turns - 1 || bell < c.from)) for (const t of c.tiles)')],
  ['L06', TR, 'a tile is a village of the viewer\'s own only while the page lists it: a village lost in that fight loses its gold — and its trace, out of sight', VILLAGE, 'for (const c of judged.values()) for (const t of c.tiles) t.village = mineAt.has(`${c.p},${c.q},${t.tile}`);'],
  ['L07', TR, 'every tile of a clash counts as a village of the viewer\'s own: every fight is told, in gold', 'seen: level >= 3, village: false,', 'seen: level >= 3, village: true,'],
  ['L08', TR, 'a moment one turn ahead of the page\'s clock is taken as this turn (as until the fourth check: the trace is gone a turn early)', AHEAD, 'return d <= bell ? d : Math.max(T + 1, bell);'],
  ['L09', TR, 'a moment two turns ahead of the page\'s clock is kept', AHEAD, 'return d <= bell + 2 ? d : Math.max(T + 1, bell);'],
  ['L10', TR, 'a trace decided a turn ahead of the page\'s clock is told at once, new for two turns', `        ${NOT_YET}\n`, ''],
  ['L11', TR, 'a moment too far ahead is counted from the turn after the clash\'s, whatever the clock says', AHEAD, 'return d <= bell + 1 ? d : T + 1;'],
  // living/afar.mjs: the boxes of what the ground shows, and of the map's own warnings
  ['L20', AF, 'the marks handed over are not taken in the pass: the words lie on them as before', TAKEN, TAKEN.replace('if (pass?.block) for', 'if (false) for')],
  ['L21', AF, 'a box that cannot be taken is not told of', TAKEN, TAKEN.replace('} catch (e) { note(e); } }', '} catch { /* unsaid */ } }')],
  ['L22', AF, 'a mark\'s box is taken about the board\'s first point, not about the point of the board the mark stands on', TAKEN, TAKEN.replace('pass.block(b.ax, b.ay,', 'pass.block(0, 0,')],
  ['L23', AF, 'a departure\'s badge is not among the marks', `${SEAL_BOX}\n    else if (d.part === 'far:landed')`, "if (d.part === 'far:landed')"],
  ['L24', AF, 'the box of a departure\'s badge lies on the middle of its tile, half a tile under the badge', SEAL_BOX, SEAL_BOX.replace('d.y - RADIUS * 0.5,', 'd.y,')],
  ['L25', AF, 'an opened seal is not among the marks', "    else if (d.part === 'far:landed') disc(d, d.part, d.x, d.y, (AFAR.landed * 1.6 + 2) * k);\n", ''],
  ['L26', AF, 'a battle\'s trace is not among the marks', "    else if (d.part === 'far:trace') disc(d, d.part, d.x, d.y, (Number.isFinite(d.r) ? d.r : TRACE.r * k) + TRACE.haloOwn[0] / 2 * k);\n", ''],
  ['L27', AF, 'a building\'s badge is not among the marks', "    else if (d.part === 'far:build') disc(d, d.part, d.x, d.y, (AFAR.badge + 4 + 2) * k);\n", ''],
  ['L28', AF, 'the forge\'s point is not among the marks', "    else if (d.part === 'far:forge') disc(d, d.part, d.x, d.y, (AFAR.forge + 2) * k);\n", ''],
  ['L29', AF, 'a cart is not among the marks', "else if (d.part === 'far:cart') {", "else if (d.part === 'far:cart' && false) {"],
  ['L30', AF, 'the arrowhead of the viewer\'s own march is not among the marks', '      disc(d, d.part, d.x, d.y, (MARCH_AFAR.head + 0.5) * k);\n', ''],
  ['L31', AF, 'the ring at the end of the viewer\'s own road is not among the marks', "      if (Number.isFinite(d.end?.x) && Number.isFinite(d.end?.y)) disc(d, 'far:march:end', d.end.x, d.end.y, (MARCH_AFAR.end + 1.5) * k);\n", ''],
  ['L32', AF, 'the marks\' boxes are sized in the board\'s px: at the middle distance half of each mark is left bare', '  const k = 1 / zoom;\n  const disc =', '  const k = 1;\n  const disc ='],
  ['L33', AF, 'the trace\'s box leaves its pale halo out', '(Number.isFinite(d.r) ? d.r : TRACE.r * k) + TRACE.haloOwn[0] / 2 * k);', '(Number.isFinite(d.r) ? d.r : TRACE.r * k));'],
  ['L34', AF, 'the cart\'s box is of the art\'s size in the board\'s px alone: at the middle distance smaller than the cart', CART_BOX, 'const u = RADIUS * 0.95 * 1.25;'],
  ['L35', AF, 'the cart\'s box does not reach its ox ahead (as wide as it is high)', 'x: d.x - 0.62 * u, y: d.y - 0.47 * u, w: 1.24 * u, h: 0.84 * u });', 'x: d.x - 0.42 * u, y: d.y - 0.47 * u, w: 0.84 * u, h: 0.84 * u });'],
  ['L36', AF, 'the cart\'s box leaves its load out (it begins at the cart\'s foot)', 'x: d.x - 0.62 * u, y: d.y - 0.47 * u, w: 1.24 * u, h: 0.84 * u });', 'x: d.x - 0.62 * u, y: d.y, w: 1.24 * u, h: 0.37 * u });'],
  ['L37', AF, 'a mark\'s box says its corner as the point of the board the mark stands on', 'out.push({ id: d.id, part, ax: x, ay: y, x: x - r, y: y - r, w: 2 * r, h: 2 * r });', 'out.push({ id: d.id, part, ax: x - r, ay: y - r, x: x - r, y: y - r, w: 2 * r, h: 2 * r });'],
  ['L40', AF, 'the map\'s warning is taken with its ring at rest, not at its widest', RING, 'const r = Math.max(RADIUS * 1.3, 18 * k);'],
  ['L41', AF, 'a warning\'s box is its ring alone: the words under it are not kept clear of', WARN_BOX, 'h: 2 * r });'],
  ['L48', AF, 'a warning with no words has a box that ends short of its ring\'s foot', WARN_BOX, 'h: r + r * 0.78 + (tw > 0 ? (4 + 18) * k : 0) });'],
  ['L42', AF, 'a warning\'s box is as wide as its ring, however long its words', 'const half = Math.max(r, tw / 2);', 'const half = r;'],
  ['L43', AF, 'a warning\'s words are measured without their margins', 'tw = g.measureText(text).width + 12 * k;', 'tw = g.measureText(text).width;'],
  ['L44', AF, 'a warning\'s words are measured in a lighter face than the map writes them in', 'g.font = `700 ${12 * k}px system-ui, sans-serif`;', 'g.font = `400 ${12 * k}px system-ui, sans-serif`;'],
  ['L45', AF, 'a warning\'s words are not asked for: its box is the ring\'s', "const text = typeof label === 'function' ? label(w) : null;", 'const text = null;'],
  ['L46', AF, 'a warning that names no tile is a box on its Province\'s middle', 'if (!Number.isInteger(w?.tile) || seen.has(key)) continue;', 'if (seen.has(key)) continue;'],
  ['L47', AF, 'the warning\'s ring is sized in screen px alone: at the middle distance smaller than the map draws it', RING, 'const r = 18 * k * 1.12;'],
  // living/afar.mjs: room for a line that yields; which departures are said; a border's lines as one block; the quiet words
  ['L50', AF, 'the painter measures the pass\'s answer once more itself, and counts how far the plate was slid in from the picture\'s side as standing aside (as until the fourth check: no line for a departure near the picture\'s left or right side)', '    const a = seen(anchor.x, anchor.y);\n    if (!a) return null;', '    if (Math.hypot(move.dx, move.dy) * zoom > FAR_WORDS.reach) return null;\n    const a = seen(anchor.x, anchor.y);\n    if (!a) return null;'],
  ['L51', AF, 'a cart that has walked out of the picture has its line where a plate over it still fits in', CART_IN, 'if (!at) continue;'],
  ['L52', AF, 'where the caller does not say how the picture shows the world, a cart has no line', CART_IN, 'if (!at || !sized || !inPicture(seen(at.x, at.y))) continue;'],
  ['L53', AF, 'a mark that is out through the picture\'s foot counts as in the picture: its line stands in the picture over a mark that is not', IN_OF, IN_OF.replace(' && s.y <= size.h', '')],
  ['L54', AF, 'a plate the picture would cut is laid', CUT, 'return move;'],
  ['L55', AF, 'a plate cut by the picture\'s top is laid (as until the fourth check)', CUT, 'return px < 0 || px + w > size.w || py + h > size.h ? null : move;'],
  ['L56', AF, 'a plate cut by the picture\'s bottom is laid', CUT, 'return px < 0 || py < 0 || px + w > size.w ? null : move;'],
  ['L57', AF, 'a plate cut by the picture\'s left side is laid', CUT, 'return py < 0 || px + w > size.w || py + h > size.h ? null : move;'],
  ['L58', AF, 'a plate cut by the picture\'s right side is laid', CUT, 'return px < 0 || py < 0 || py + h > size.h ? null : move;'],
  ['L59', AF, 'a departure whose badge is out of the picture is among those said (the three nearest of ALL, as until the fourth check)', IN_PICTURE, 'if (!s) continue;'],
  ['L60', AF, 'a departure is in the picture by the middle of the tile it left, not by its badge', 'const s = seen(from.x, from.y);', 'const s = seen(p.x, p.y);'],
  ['L61', AF, 'room is asked for a block as wide as a border\'s first line, not its widest', 'const wide = Math.max(...plates.map(p => p.tw)),', 'const wide = plates[0].tw,'],
  ['L62', AF, 'the room between a border\'s two lines is not counted in the block that is asked', HIGH, 'high = plates.reduce((sum, p) => sum + p.th, 0);'],
  ['L63', AF, 'a border\'s lines are laid as high as they were first asked, not as far up or down as their block was moved', BLOCK_Y, 'let y = at.y + FAR_WORDS.under * k;'],
  ['L64', AF, 'the words of two nations that let each other pass are written whole, like those of war', HUSH, 'const alpha = 1;'],
  ['L65', AF, 'every border\'s words are quiet', HUSH, 'const alpha = FAR_WORDS.quiet;'],
  ['L66', AF, 'the words of two nations at war with each other are quiet too (any stance that is the same both ways)', HUSH, HUSH.replace('a.theirs === 1 && a.ours === 1', 'a.theirs === a.ours')],
  ['L67', AF, 'the words are quiet where ONE of the two lets the other pass', HUSH, HUSH.replace('lines.length === 1 && a.theirs === 1 && a.ours === 1', '(a.theirs === 1 || a.ours === 1)')],
  ['L68', AF, 'how quiet a border\'s words are is not handed to the tag painter', LINE, LINE.replace('size: FAR_WORDS.size, alpha,', 'size: FAR_WORDS.size,')],
  ['L69', AF, 'the quiet words are half as clear', 'tries: 3, quiet: 0.78,', 'tries: 3, quiet: 0.5,'],
  // living/index.mjs: what the page hands the far words to keep clear of
  ['L70', IX, 'the far words are not handed what the ground shows', MARKS, MARKS.replace('...farMarkBoxes(drawn, z), ', '')],
  ['L71', IX, 'the far words are not handed the map\'s warnings', MARKS, MARKS.replace(', ...warningBoxes(model?.threats, { zoom: z, label: model?.threatLabel, g })', '')],
  ['L72', IX, 'the marks are not handed to the painter', 'size: { w: W, h: H }, marks, warn });', 'size: { w: W, h: H }, warn });'],
  ['L73', IX, 'the marks\' boxes are made for the tile view\'s zoom', MARKS, MARKS.replace('farMarkBoxes(drawn, z)', 'farMarkBoxes(drawn, 1)')],
  ['L74', IX, 'the warnings\' boxes are made for the tile view\'s zoom', MARKS, MARKS.replace('{ zoom: z, label:', '{ zoom: 1, label:')],
  ['L75', IX, 'the map\'s words for a warning are not handed over: its box is the ring\'s', MARKS, MARKS.replace('label: model?.threatLabel, g', 'g')],
  ['L76', IX, 'the canvas a warning\'s words are measured on is not handed over', MARKS, MARKS.replace('label: model?.threatLabel, g }', 'label: model?.threatLabel }')],
  // ---------------------------------------------------------------- the re-check of that mending (2026-11-24, the night): its own 22
  // rewrites of the mended lines (O: its X01–X33, by their numbers), 9 of which passed every test then. Not here: its
  // X05 (a mending, not a fault: the village asked at every look — the code took another form of it: the villages
  // the page lists are remembered, L05–L07 and L80–L86). Its X33 is among the rewrites that are not held, below.
  ['O01', TR, 'a record that says no moment and is first held before the earliest turn its clash can be decided in (by the page\'s clock) is counted from that earliest turn: its trace is not told until then', NO_MOMENT, 'return earliest(T);'],
  ['O02', TR, 'a record that says no moment is counted from the turn the page learns of it: a trace learned late is told as new, for three more turns', NO_MOMENT, 'return Math.max(T + 1, bell);'],
  ['O03', TR, 'a moment too far ahead is counted from this turn even while the page\'s clock is in the clash\'s own turn: decided in its own turn', AHEAD, 'return d <= bell + 1 ? d : bell;'],
  ['O04', TR, 'a record that says no moment, held while the page\'s clock is in the clash\'s own turn, is counted from that turn', NO_MOMENT, 'return Math.min(earliest(T), bell);'],
  ['O10', AF, 'where the caller does not say how the picture shows the world, no line that yields is laid', '    if (!sized) return move;\n', '    if (!sized) return null;\n'],
  ['O11', AF, 'whether the picture cuts a plate is asked of where it was first asked, not of where the pass slid it in from the side: no line for a departure near the picture\'s left or right side', CUT_AT, 'const px = a.x + (box.x - anchor.x) * zoom, py = a.y + (box.y + move.dy - anchor.y) * zoom,'],
  ['O12', AF, 'whether the picture cuts a plate is asked of the height it was first asked at, not of where the pass moved it up or down', CUT_AT, 'const px = a.x + (box.x + move.dx - anchor.x) * zoom, py = a.y + (box.y - anchor.y) * zoom,'],
  ['O14a', AF, 'a mark out through the picture\'s LEFT side counts as in the picture: a departure there takes one of the three places', IN_OF, IN_OF.replace('s.x >= 0 && ', '')],
  ['O14b', AF, 'a mark out through the picture\'s RIGHT side counts as in the picture', IN_OF, IN_OF.replace(' && s.x <= size.w', '')],
  ['O14c', AF, 'a mark out through the picture\'s TOP counts as in the picture', IN_OF, IN_OF.replace(' && s.y >= 0', '')],
  ['O15', AF, 'the marks are taken in the pass AFTER the viewer\'s own march\'s line is laid: that line stands 12 px over its arrowhead whatever the ground shows there — on the ring at its road\'s end', TO_MARCH, `${TO_MARCH.replace(`  ${TAKEN}\n`, '')}  ${TAKEN}\n`],
  ['O16a', AF, 'the box of a departure\'s badge is half the badge: a line may lie on its rim', 'disc(d, d.part, d.x, d.y - RADIUS * 0.5, (AFAR.badge + 1) * k);', 'disc(d, d.part, d.x, d.y - RADIUS * 0.5, AFAR.badge * 0.5 * k);'],
  ['O16b', AF, 'the box of an opened seal is the seal without its ring', 'disc(d, d.part, d.x, d.y, (AFAR.landed * 1.6 + 2) * k);', 'disc(d, d.part, d.x, d.y, AFAR.landed * 0.8 * k);'],
  ['O16c', AF, 'the box of a building\'s badge is half the badge, without the ring of its progress', 'disc(d, d.part, d.x, d.y, (AFAR.badge + 4 + 2) * k);', 'disc(d, d.part, d.x, d.y, AFAR.badge * 0.5 * k);'],
  ['O16d', AF, 'the box of the forge\'s point is half the point', 'disc(d, d.part, d.x, d.y, (AFAR.forge + 2) * k);', 'disc(d, d.part, d.x, d.y, AFAR.forge * 0.5 * k);'],
  ['O16e', AF, 'the box of the arrowhead of the viewer\'s own march is half the arrowhead', 'disc(d, d.part, d.x, d.y, (MARCH_AFAR.head + 0.5) * k);', 'disc(d, d.part, d.x, d.y, MARCH_AFAR.head * 0.5 * k);'],
  ['O16f', AF, 'the box of the ring at the road\'s end is half the ring', "disc(d, 'far:march:end', d.end.x, d.end.y, (MARCH_AFAR.end + 1.5) * k);", "disc(d, 'far:march:end', d.end.x, d.end.y, MARCH_AFAR.end * 0.5 * k);"],
  ['O30', IX, 'a slip while the page makes the marks\' and the warnings\' boxes is not told of', `try { ${MARKS} } catch (e) { warn(e); }`, `try { ${MARKS} } catch { /* unsaid */ }`],
  ['O31', IX, 'a slip while the page makes the boxes stops the far words of that picture (it is not caught where it happens)', `try { ${MARKS} } catch (e) { warn(e); }`, MARKS],
  ['O32', AF, 'a warning whose words cannot be had (the map\'s own words for it fail) has no box at all, not its ring\'s', '    } catch { tw = 0; }\n', '    } catch { continue; }\n'],
  // ---------------------------------------------------------------- the mending of that re-check's findings (the implementer's)
  // living/traces.mjs: a village, of the clashes judged while it is listed; a trace held back is said to wait
  // (L81–L86 were of the villages' memory of one commit, 1d537ca27 — its turns, its bound —, which is withdrawn: its
  // lines are gone. L80 is that memory itself, put back)
  ['L80', TR, 'the tiles the page EVER listed as the viewer\'s villages count for the clashes judged later: after a village has fallen, the fights others have on its tile are told to its former owner, in gold, on a tile it does not see (the rule of one commit, withdrawn)', LISTED, 'const mineAt = (judged.ever ??= new Set()); for (const k of ownTiles ?? []) mineAt.add(String(k));'],
  ['L87', TR, 'a clash of which the viewer will be told nothing is said to wait: the page asks for a picture on account of a fight the viewer does not see', NOT_YET, 'if (bell < c.from) { if (c.tiles.length) ahead++; continue; }'],
  ['L88', TR, 'a trace held back is not said to wait: the page asks for no picture when its turn comes', NOT_YET, 'if (bell < c.from) continue;'],
  ['L89', TR, 'how many traces wait is never counted anew: it grows with every look', '      ahead = 0;\n', ''],
  // living/index.mjs: the look of a second
  ['L90', IX, 'the page does not ask its memory whether a trace is held back: when that trace\'s turn comes the look of a second asks for no picture', TRACES_OF, "traceBell = drawn.some(d => d.part === 'far:trace') ? castBell : null;"],
  ['L91', IX, 'the page takes every far picture for one a trace waits behind: a picture is asked for at every turn\'s change', TRACES_OF, TRACES_OF.replace('fought.ahead() > 0', 'true')],
  // ---------------------------------------------------------------- the last re-check (2026-11-24, late at night): of its seven rewrites
  // (its N1–N7) three are here. Its N1, N3 and N6 were of the villages' memory, whose lines are gone; its N2 — a
  // mending: only a clash of which the viewer will be told waits — is what the code does now (L87 is its opposite).
  ['O51', TR, 'only a trace on a tile that was IN SIGHT is said to wait for its turn: the viewer\'s own village\'s, or its host\'s, out of sight, is not — no picture is asked for when its turn comes (its N4)', NOT_YET, 'if (bell < c.from) { if (c.tiles.some(t => t.seen)) ahead++; continue; }'],
  ['O52', IX, 'the page asks for a picture at the turn\'s change only when TWO or more traces wait (its N5)', TRACES_OF, TRACES_OF.replace('fought.ahead() > 0', 'fought.ahead() > 1')],
  // ---------------------------------------------------------------- the colour a far flag is written in (2026-11-29, the second
  // merge of the main line: the map's own flag writes its figures in the nation's "on" colour since then, and the far
  // flag, which was written in ivory on every nation's body, follows it). The implementer's (A04 on).
  ['A04', AF, 'the figures of every far flag are ivory, as they were (they cannot be read on a pale body)', 'g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', "g.fillStyle = '#fffaf0'; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;"],
  ['A05', AF, 'the dashed rim of another nation\'s host that does not stand yet is ivory, as it was', 'g.strokeStyle = f.own ? gold : on;', "g.strokeStyle = f.own ? gold : '#fffaf0';"],
  ['A06', AF, 'every far flag is written in the first nation\'s "on" colour', "const on = NATION_ON[f.faction] ?? '#fffaf0';", "const on = NATION_ON[0] ?? '#fffaf0';"],
  ['A07', AF, 'the number of a flag\'s hosts is written in the "on" colour too — dark on its dark dot for four nations', "g.fill(); g.fillStyle = '#fffaf0'; g.fillText?.(String(f.n), x + w - 1 * k, y + 1.5 * k); }", 'g.fill(); g.fillStyle = on; g.fillText?.(String(f.n), x + w - 1 * k, y + 1.5 * k); }'],
  ['A08', AF, 'a host of no nation is written in a dark ink on its grey flag', "const on = NATION_ON[f.faction] ?? '#fffaf0';", "const on = NATION_ON[f.faction] ?? '#1a1d22';"],
  ['A09', AF, 'the viewer\'s own host that does not stand yet has its dashed rim in the "on" colour, not in gold', 'g.strokeStyle = f.own ? gold : on;', 'g.strokeStyle = dashed ? on : gold;'],
  ['A10', AF, 'a far flag is written in the colour of its BODY (nothing can be read)', "const on = NATION_ON[f.faction] ?? '#fffaf0';", 'const on = colour;'],
  ['A11', AF, 'the far flag takes the nations\' DARK colours for what is written on it (another table of the palette)', "import { NATION_ON } from '../palette.mjs';", "import { NATION_DARK as NATION_ON } from '../palette.mjs';"],
  // (the independent check of that change, the same evening: seven of its fourteen rewrites passed every test — the
  // scenes painted, of a nation whose "on" colour is not ivory, only a flag of two hosts and one that forms. They are
  // here, by its own numbers; the test now paints eight kinds of flag for each nation and for none)
  ['A12', AF, 'the viewer\'s own flag that stands is written in ivory, as it was (its FL03)', 'g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', "g.fillStyle = f.own && !dashed ? '#fffaf0' : on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;"],
  ['A13', AF, 'the flag of another nation\'s single host that stands is written in ivory, as it was (its FL08)', 'g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', "g.fillStyle = !f.own && !dashed && f.n === 1 ? '#fffaf0' : on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;"],
  ['A14', AF, 'a flag whose troops are not said (the question mark) is written in ivory (its FL09)', 'g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', "g.fillStyle = !(f.troops > 0) ? '#fffaf0' : on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;"],
  ['A15', AF, 'the viewer\'s own flag that can be ordered is written in ivory (its FL11)', 'g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', "g.fillStyle = f.own && f.ready ? '#fffaf0' : on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;"],
  ['A16', AF, 'the paleness of a body that does not stand yet stays on: its rim and its figures are pale too (its FL05)', '      if (dashed) g.globalAlpha /= 0.78;\n', ''],
  ['A17', AF, 'after the face is set, another nation\'s single standing host is written in ivory all the same (its FL13: the lines the key-free test holds as text stay as they are)', 'g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', "g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`; if (!f.own && !dashed && f.n === 1) g.fillStyle = '#fffaf0';"],
  ['A18', AF, 'after the face is set, the viewer\'s own standing host is written in ivory all the same (its FL14)', 'g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', "g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`; if (f.own && !dashed) g.fillStyle = '#fffaf0';"],
  // (the re-check of that mending: of eighteen fresh rewrites of the flag's painter nine passed a table that read each
  // kind of call by itself — these, by its own numbers. They are of what this painter did before the colour was
  // changed: the order of painting, the dark back and disc, the dashes, the pip's place, how the figures are aligned.
  // The test now holds the whole picture of a flag, ink by ink. Its W06 is among the rewrites that are not held, below)
  ['A19', AF, 'the figures are written FIRST, and the back and the body are painted over them: nothing can be read on any flag (its W01)', FLAG_BLOCK, FLAG_FACE + FLAG_WRITE + FLAG_BLOCK.slice(0, Math.max(0, FLAG_BLOCK.length - (FLAG_FACE + FLAG_WRITE).length))],
  ['A20', AF, 'no dark disc under the number of a flag\'s hosts: the ivory number lies on the body (its W02)', FLAG_DOT, FLAG_DOT.replace('TAU); g.fill();', 'TAU);')],
  ['A21', AF, 'the paleness begins before the back: the dark back of a flag that does not stand yet is pale too (its W03)', FLAG_BACK + '          // (one that is not standing yet — forming, or arrived and not decided — is paler under its dashed rim)\n' + FLAG_PALE, FLAG_PALE + FLAG_BACK],
  ['A22', AF, 'the rim\'s dashes are so far apart that there is all but no rim (its W04)', 'if (dashed) g.setLineDash?.([3 * k, 2 * k]);', 'if (dashed) g.setLineDash?.([0.01 * k, 400 * k]);'],
  ['A23', AF, 'the pip lies in the middle of the flag, on its figures (its W05)', 'paintActPip(g, x - 1 * k, y - 1 * k, k);', 'paintActPip(g, x + w / 2, y + h / 2, k);'],
  ['A24', AF, 'the figures are written from the flag\'s middle to the right, not centred: they run out over its edge (its W07)', FLAG_OPEN, FLAG_OPEN.replace("g.textAlign = 'center';", "g.textAlign = 'left';")],
  ['A25', AF, 'another nation\'s flag has no dark back: the back is painted for the viewer\'s own alone (its W11)', FLAG_BACK, FLAG_BACK.replace("g.fillStyle = '#1a1d22'; g.fill();", "g.fillStyle = '#1a1d22'; if (f.own) g.fill();")],
  ['A26', AF, 'the figures of a flag of three hosts and more are ivory (its W17)', FLAG_FACE, FLAG_FACE.replace('g.fillStyle = on;', "g.fillStyle = f.n > 2 ? '#fffaf0' : on;")],
  ['A27', AF, 'the figures of a flag at the viewer\'s own village — a host at home — are ivory (its W18)', FLAG_FACE, FLAG_FACE.replace('g.fillStyle = on;', "g.fillStyle = f.home ? '#fffaf0' : on;")],
  // (its last look, at the whole-picture table: of thirteen fresh rewrites seven passed — each does something a canvas
  // does that the test's stand-in of one did not keep. The stand-in now keeps every property set on it and lists every
  // call it is given; these seven, by the look's own numbers. This was the third mending of the flag's tests, the
  // rule's last: the check has not seen it)
  ['A29', AF, 'the flag is wiped off again after it is painted: clearRect over its whole box (its X01)', FLAG_END, FLAG_END.replace('        } finally { g.restore(); }\n', '          g.clearRect?.(x - 2 * k, y - 2 * k, w + 4 * k, h + 9 * k);\n        } finally { g.restore(); }\n')],
  ['A30', AF, 'the figures are squeezed into three px: a greatest width handed to fillText (its X02)', FLAG_WRITE, FLAG_WRITE.replace('y + h / 2 + 0.5 * k);', 'y + h / 2 + 0.5 * k, 3 * k);')],
  ['A31', AF, 'the whole flag is painted thirty px lower than its place: a translate inside its save (its X03)', FLAG_OPEN, flagOpens('g.translate?.(0, 30 * k);')],
  ['A32', AF, 'the flag rubs out what lies under it instead of being painted: destination-out (its X04)', FLAG_OPEN, flagOpens("g.globalCompositeOperation = 'destination-out';")],
  ['A33', AF, 'the flag is cut away whole: a clip to nothing inside its save (its X05)', FLAG_OPEN, flagOpens('g.beginPath(); g.rect?.(0, 0, 0, 0); g.clip?.();')],
  ['A34', AF, 'the figures are written over with a thick dark outline, strokeText: they cannot be read (its X06)', FLAG_FACE + FLAG_WRITE, FLAG_FACE + FLAG_WRITE + "          g.strokeStyle = '#1a1d22'; g.lineWidth = 3 * k; g.strokeText?.(text, body + wb / 2 - (f.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);\n"],
  ['A35', AF, 'everything of the flag casts a wide dark shadow (its X07)', FLAG_OPEN, flagOpens("g.shadowColor = '#000'; g.shadowBlur = 14 * k;")],
  // ---- the far views made anew (2026-12-07, FARVIEW-2.ja.md option A), the implementer's own (C): another nation's
  // flag carries the map's own mark of its relation, read from the Province's public relations; with the map's lens of
  // the armies the flags are the viewer's own alone; a battle's trace is a burst of ink, the viewer's own of gold
  // (FV: "far view" — the letters alone were all taken)
  // (the facts: which viewer the marks take, which Provinces' relations are read, and a slip)
  ['FV01', FA,'the relations of every Province with a roster are read, though no host of another is listed there (one out of sight, the viewer\'s own alone)', 'if (!h || (h.state !== 1 && h.state !== 2) || !onTile(h.tile) || ownIds.has(String(h.id))) return;', 'relations.of.set(`${pv.p},${pv.q}`, pv.relations ?? 0);\n        if (!h || (h.state !== 1 && h.state !== 2) || !onTile(h.tile) || ownIds.has(String(h.id))) return;'],
  ['FV02', FA, 'the marks take the survey\'s nation before the nation the page names', 'const relations = { viewer: int(viewerFaction) ? viewerFaction : survey && !survey.showAll && int(survey.faction) ? survey.faction : null, of: new Map() };', 'const relations = { viewer: survey && !survey.showAll && int(survey.faction) ? survey.faction : int(viewerFaction) ? viewerFaction : null, of: new Map() };'],
  ['FV03', FA, 'the spectator\'s survey (it sees every tile) is taken as a viewer\'s nation: its flags carry marks', 'survey && !survey.showAll && int(survey.faction) ? survey.faction : null, of: new Map() };', 'survey && int(survey.faction) ? survey.faction : null, of: new Map() };'],
  ['FV05', FA, 'a Province\'s relations are not read: every other nation is a foe everywhere', 'relations.of.set(`${pv.p},${pv.q}`, pv.relations ?? 0);', 'relations.of.set(`${pv.p},${pv.q}`, 0);'],
  // (the rules of the flags: which carry a mark, how wide, where each sits)
  ['FV06', FF,'the viewer\'s own flag carries a mark too (its own nation reads as an ally)', "if (!g.own && typeof relationOf === 'function') {", "if (typeof relationOf === 'function') {"],
  ['FV07', FF,'any relation is a mark: a host of no nation (a camp) carries the "neutral" one', 'g.rel = MARKED.includes(rel) ? rel : null;', 'g.rel = rel;'],
  ['FV08', FF,'a flag that carries a mark is no wider: the mark lies on its figures', 'export const flagWidth = f => FLAG.w + (f?.rel ? FLAG_MARK.pocket : 0);', 'export const flagWidth = f => FLAG.w;'],
  ['FV09', FF,'the pocket of the first flag\'s mark is not to the left: its own part is pushed off the tile\'s middle', 'left = next === null ? -FLAG.w / 2 - pocket : next;', 'left = next === null ? -FLAG.w / 2 : next;'],
  ['FV10', FF,'a marked flag\'s figures are written over its pocket (the map\'s own flag in it begins at its left edge)', 'out.push({ left, body: left + pocket });', 'out.push({ left, body: left });'],
  ['FV11', FF,'the room after a flag with a dot is the plain gap: the dot lies on the next flag', 'export const flagGap = f => (f?.n > 1 ? FLAG_MARK.afterDot : FLAG.gap);', 'export const flagGap = f => FLAG.gap;'],
  // (the painter: the lens, the mark, the figures, the trace)
  ['FV12', AF,'with the map\'s lens of the armies every nation\'s hosts have their flags (the map counts them by Province too)', "const shown = lens === 'war' ? (cast ?? []).filter(a => a?.own) : cast;", 'const shown = cast;'],
  ['FV13', AF,'the far ground asks which hosts have flags without the lens: under the lens of the armies another\'s opened seal is left out though its host has no flag', FLAGGED, FLAGGED.replace('farFlags(cast, { lens })', 'farFlags(cast)')],
  ['FV14', AF,'the mark is drawn at the flag\'s very edge, half outside it', 'paintRelationBadge(g, f.rel, x + FLAG_MARK.at * k, y + h / 2, FLAG_MARK.size * k, { k });', 'paintRelationBadge(g, f.rel, x, y + h / 2, FLAG_MARK.size * k, { k });'],
  ['FV15', AF,'the mark is drawn at the size of the world, not of the screen: from afar it grows', 'paintRelationBadge(g, f.rel, x + FLAG_MARK.at * k, y + h / 2, FLAG_MARK.size * k, { k });', 'paintRelationBadge(g, f.rel, x + FLAG_MARK.at * k, y + h / 2, FLAG_MARK.size, { k });'],
  ['FV16', AF,'a marked flag\'s figures are written in the middle of the whole flag, half over its mark', FLAG_WRITE, FLAG_WRITE.replace('body + wb / 2', 'x + w / 2')],
  ['FV17', AF,'a trace is a round blot, not a burst', 'const burst = () => { ctx.beginPath(); BURST.forEach(([bx, by], j) => (j ? ctx.lineTo(x + bx * s, y + by * s) : ctx.moveTo(x + bx * s, y + by * s))); ctx.closePath(); };', 'const burst = () => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.closePath(); };'],
  ['FV18', AF,'the burst is drawn at the middle distance\'s size on the world chart too', 'const age = Number.isInteger(a.age) && a.age > 0 ? a.age : 0, s = r / TRACE.r;', 'const age = Number.isInteger(a.age) && a.age > 0 ? a.age : 0, s = px;'],
  ['FV19', AF,'the viewer\'s own burst of gold has no rim of ink (gold on pale land is lost)', 'ctx.fill(); ctx.strokeStyle = TRACE_RIM; ctx.lineWidth = TRACE.rim[i] * px; ctx.stroke(); }', 'ctx.fill(); }'],
  ['FV20', AF,'the viewer\'s own burst has as thin a halo as another\'s', '(a.own ? TRACE.haloOwn[i] : TRACE.halo[i]) * px', 'TRACE.halo[i] * px'],
  // (the page: what it hands the painters)
  ['FV21', IX,'the page hands the flags no lens: with the lens of the armies another nation\'s hosts have their flags', LAY, LAY.replace('lens: model?.lens ?? null,', '')],
  ['FV22', IX,'the page hands the far ground no lens: under the lens of the armies another\'s opened seal is left out though its host has no flag', 'drawn, flags: farWordsNow(), lens: model?.lens ?? null, warn });', 'drawn, flags: farWordsNow(), warn });'],
  ['FV23', IX,'the page hands the flags no viewer: no flag carries a mark', LAY, LAY.replace('viewer: rel?.viewer ?? null', 'viewer: null')],
  ['FV24', IX,'the page does not take the relations of the facts it made the cast of: no flag carries a mark', 'relations = facts?.relations ?? null;', 'relations = null;'],
  // (2026-12-07, the check on the sample world's page: a row of flags keeps clear of a battle's trace, a departure and
  // an opened seal of the ground — living/farflags.mjs hangFlags `blocks`, living/afar.mjs flagBlocks)
  ['FV25', AF,'the rows are hung without the marks of the ground: the flag of the tile above lies on the viewer\'s own trace (as on the sample world\'s page)', HANG, HANG.replace(', { blocks: flagBlocks(drawn, cast, zoom) }', '')],
  ['FV26', FF,'a row is tried against the rows placed before it alone: the marks it is handed are kept clear of by none', LIES, 'const lies = (b, tile, row) => placed.some(o => over(b, o));'],
  ['FV27', FF,'a mark is tried against its own tile\'s row in its own place too: the flags of a tile with an opened seal — or, from far enough, a departure — hang away from it', LIES, LIES.replace('(row !== 0 || o.tile !== tile) && ', '')],
  ['FV28', FF,'a tile\'s own mark is tried against none of its rows: a row that hangs away may hang over its own tile\'s trace', LIES, LIES.replace('(row !== 0 || o.tile !== tile)', '(o.tile !== tile)')],
  ['FV29', FF,'a mark that says no tile is taken for each tile\'s own: no row keeps clear of it in its own place', LIES, LIES.replace('o.tile !== tile)', '(o.tile ?? tile) !== tile)')],
  ['FV30', FF,'a mark of no finite box is taken: one infinitely wide lies on every row', 'const marks = (blocks ?? []).filter(o => [o?.x, o?.y, o?.w, o?.h].every(Number.isFinite));', 'const marks = (blocks ?? []).filter(o => o);'],
  ['FV31', AF,'every mark the ground drew is kept clear of: a row steps aside for a cart that walks by and for the viewer\'s own road', 'farMarkBoxes((drawn ?? []).filter(d => FLAG_KEEPS.includes(d?.part)), zoom)', 'farMarkBoxes((drawn ?? []), zoom)'],
  ['FV32', AF,'a departure is not kept clear of: the flag of the tile above lies on its badge', "export const FLAG_KEEPS = Object.freeze(['far:trace', 'far:seal', 'far:landed']);", "export const FLAG_KEEPS = Object.freeze(['far:trace', 'far:landed']);"],
  ['FV33', AF,'an opened seal is not kept clear of: the flag of the tile above lies on it', "export const FLAG_KEEPS = Object.freeze(['far:trace', 'far:seal', 'far:landed']);", "export const FLAG_KEEPS = Object.freeze(['far:trace', 'far:seal']);"],
  ['FV34', AF,'a mark\'s tile is not said: the flags of the tile an opened seal is on hang away from it', 'tile: tiles.get(b.id) ?? null,', 'tile: null,'],
  ['FV35', AF,'a mark\'s tile is said with its two numbers swapped: it is no tile of the flags\', and the flags of its own tile hang away from it', 'tiles.set(a.id, `${at.p},${at.q},${at.tile}`);', 'tiles.set(a.id, `${at.q},${at.p},${at.tile}`);'],
  ['FV36', AF,'the marks\' boxes are taken at the size of the world: from afar a departure\'s badge is a dot the rows hang over', 'FLAG_KEEPS.includes(d?.part)), zoom)', 'FLAG_KEEPS.includes(d?.part)), 1)'],
  // (the second round of the independent review of unit 3d, 2026-12-07: the flags' painter draws each flag on its own
  // and tells of one it cannot draw through the note it is handed — the page's own)
  ['FV37', IX,'the page hands the flags\' painter no note: a flag it cannot draw is told of to no one', LAY, LAY.replace(' : null, warn });', ' : null });')],
  ['O53', IX, 'while a trace waits, the picture\'s turn is the clock\'s as it is painted, not its cast\'s: a picture made of a young cast of the turn before, painted just after the turn\'s change, asks for no other — the trace that waits is not shown then (its N7)', TRACES_OF, "traceBell = drawn.some(d => d.part === 'far:trace') ? castBell : fought.ahead() > 0 ? turnNow(fs)?.bell ?? null : null;"],
];
/**
 * Rewrites that pass every test, with why each is left so. (`--not-held` runs them: one that no longer passes is to
 * be taken from here and put in the list.)
 */
const NOT_HELD_LIST = [
  ['I06', IX, 'the far flags are laid with the cast AS IT IS SHOWN near (held seals added, kept-back seals left out)', LAY, LAY.replace('paintFarFlags(g, cast,', 'paintFarFlags(g, showing(),'),
    'nothing differs for a player: a flag is made of hosts and the viewer\'s own marches, and the two casts differ only in other nations\' seals — the check listed it to see whether the tests tell the two casts apart, and they do not'],
  ['N21', FA, 'a slip in the list of hosts leaves the hosts listed so far', SLIP, '} catch (e) { relations.of.clear(); try { warn?.(e); } catch { /* the caller\'s own note failed */ } }',
    'the list is filled in the block\'s very last step, so when anything before that step throws there is nothing "listed so far"; the line that empties the list guards a throw in that last step itself, which no record a test can write makes'],
  ['B26', BO, 'a Province said twice in a land (two rings\' overviews both list it) is walked twice', 'const list = [...new Set((land ?? []).map(String))].sort(),', 'const list = (land ?? []).map(String).sort(),',
    'nothing differs: a Province\'s edges are kept by the corner each begins at, so walking it a second time puts the same edges in the same places; only the name the outline is kept under differs (the facts give each Province once anyway: living/borders.mjs bordersOf)'],
  ['Y09', TR, 'the look does not leave out a clash that is not asked for now (so long after its turn, or with the clock before it): its Province is taken up all the same', 'if (judged.has(key) || asked.has(key) || gone(sum.bell)) continue;', 'if (judged.has(key) || asked.has(key)) continue;',
    'nothing differs for a player since the mending of the fourth check: a clash taken up while it is not asked for is let go by the very next lines of the same look (its wait ends at once, and nothing is judged); a turn without an engagement is judged "without its record" either way, with the same turn of decision, and is let go again once it is so long after. Until that mending a Province the viewer did not read was judged at once, for good — then the line mattered, and a test held it. The line saves the work, and says the intent. (The re-check agreed, on one condition: that a Province\'s record does not change its count of engagements for one and the same turn — with a record that names a turn with none while the clock is before it, and later the same turn with one, the rewritten memory never asks. The program writes that count in the resolve of the turn, proc/clash.rs and proc/wide.rs; whether a turn can be resolved twice was not read further)'],
  ['H15', AF, 'a land\'s words are asked under tile 30 of its Province, not under its middle (the fourth check\'s W15)', 'const at = placePoint(pv), s = at ? seen(at.x, at.y) : null;', 'const at = placePoint({ ...pv, tile: 30 }), s = at ? seen(at.x, at.y) : null;',
    'nothing differs: tile 30 is the middle tile of a Province, and its middle is the Province\'s — the two points are the same to the last digit (measured over 81 Provinces: 0 px apart)'],
  ['O33', AF, 'a plate that the pass says may stand is laid though the picture cannot place the point it belongs to (the re-check\'s X33)', '    if (!a) return null;\n', '    if (!a) return move;\n',
    'nothing differs: every caller has asked the picture for that very point before it asks for room — a departure\'s badge and a cart must be in the picture, a land\'s Province is one the picture has placed —, so a point the picture cannot place never comes this far; the line guards a caller that would not ask first'],
  ['FV04', FA, 'a slip in the list of hosts keeps the relations read for it', SLIP, '} catch (e) { standing.length = 0; try { warn?.(e); } catch { /* the caller\'s own note failed */ } }',
    'nothing differs for a player: with the list emptied no flag is drawn, and a mark is of a flag only. The relations are read in the loop that lists the hosts, one Province at a time, so what a slip would leave of them is of hosts that are listed no more; the slip a test can write (the survey\'s list of the viewer\'s hosts that is not a list) comes before the first Province is read, when there is nothing to leave. The line says the intent: the facts hand over no relation of a host they do not list'],
  ['A28', AF, 'the pip is given to a flag of the viewer\'s own that does not stand yet, too (the re-check\'s W06, of the far flag\'s colour)', 'if (f.own && f.ready && f.state === null) paintActPip(', 'if (f.own && f.ready) paintActPip(',
    'nothing differs for any cast the page makes: only a host that stands is said to be able to be ordered — living/actors.mjs gives `ready` to an actor of the kind "host" alone, and makes the viewer\'s own host of that kind never "forming"; one that forms, or has arrived and waits, is an actor of another kind, which carries no `ready` —, so a flag that does not stand yet is never ready; the condition guards a cast written by hand'],
];
/** Rewrites that are no verdict on the tests (`--self`): each must be called NO VERDICT. */
const NO_VERDICT_LIST = [
  ['S01', FF, 'a TypeError as living/farflags.mjs loads', 'export const FLAG_ROWS = Object.freeze([0, 1, -1, 2, -2, 3, -3]);', 'export const FLAG_ROWS = Object.freeze([0, 1, -1, 2, -2, 3, -3]); null.x;'],
  ['S02', AF, 'text that is no JavaScript in living/afar.mjs', 'const TAU = Math.PI * 2;', 'const TAU = = 1;'],
  ['S03', FF, 'the rule throws a TypeError inside the tests', 'const groups = new Map();', 'const groups = new Map(); null.x;'],
  ['S04', IX, 'the living map throws as it lays a far picture\'s flags, catches it and warns ("living map:")', LAY, 'null.x;'],
];
/**
 * Rewrites of code the far views no longer have (2026-12-07, FARVIEW-2.ja.md option A: the nations' borders and a
 * land's words left the far views, and a battle's trace is a burst where it was two crossed blades): kept in the lists
 * above as the record, neither run nor asked (`--stale` too). Each was caught, or left so with why, while that code
 * was there.
 */
const RETIRED = new Set([
  'D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08',
  'E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E08', 'E09', 'E10', 'E11', 'E12', 'E13',
  'G02', 'G03', 'G04', 'G05', 'G06', 'G07', 'G08', 'G09', 'G10', 'G11', 'G12', 'G13', 'G14', 'G15',
  'H02', 'H07', 'H15', 'H19', 'H22', 'H24',
  'K87', 'K88', 'K89', 'K90', 'K91',
  'L61', 'L62', 'L63', 'L64', 'L65', 'L66', 'L67', 'L68', 'L69',
  'Q19', 'Q22',
  'R12', 'R13', 'R17', 'R18', 'R19', 'R25', 'R27', 'R29',
  'T08', 'T09', 'T10', 'T16', 'T17', 'T21',
  'U12', 'U13',
  'V01', 'V02', 'V03', 'V08', 'V09', 'V17', 'V18',
  'X09', 'X10',
  'Z20', 'Z21', 'Z22', 'Z23', 'Z24', 'Z25', 'Z26',
  'Z50', 'Z51', 'Z52', 'Z53', 'Z54', 'Z55', 'Z56', 'Z57',
  'Z70', 'Z74', 'Z76',
]);
const shape = ([id, file, name, find, put, why]) => ({ id, file, name, find, put, why });
const live = ([id]) => !RETIRED.has(id);
// (a rewrite of a module that is not in the tree is not put: the borders' two, off the joined branch)
const inTree = m => existsSync(path.join(ROOT, FRONTIER, m.file));
const LIVE = [LIST.filter(live).map(shape), NOT_HELD_LIST.filter(live).map(shape), NO_VERDICT_LIST.map(shape)];
const [MUTANTS, NOT_HELD, NO_VERDICTS] = LIVE.map(list => list.filter(inTree));
const awayRewrites = LIVE.flat().filter(m => !inTree(m)), awayTests = TEST_FILES.filter(t => !TESTS.includes(t)).map(([label]) => label);
/** What of the lists this tree has not: said with what stands, so that a run with fewer files is not read as the whole. */
const AWAY = awayRewrites.length || awayTests.length
  ? `; not in this tree, so left out: ${awayTests.length ? `the test file(s) ${awayTests.join(', ')}` : 'no test file'}, and ${awayRewrites.length} rewrite(s) of ${[...new Set(awayRewrites.map(m => m.file))].join(', ') || 'no module'}`
  : '';

const { stands, verdictOf, whole } = runner(TESTS);
const line = (m, v) => `${m.id.padEnd(4)} ${`${v.verdict}${v.by.length ? ` by ${v.by.join(' + ')}` : ''}`.padEnd(30)} ${m.file.slice('living/'.length).padEnd(13)} ${m.name}${v.why ? `  — ${v.why}` : ''}${v.first ? `  — ${v.first.slice(0, 64)}…` : ''}`;
const args = process.argv.slice(2), self = args.includes('--self'), notHeld = args.includes('--not-held'), stale = args.includes('--stale');
const words = args.filter(a => a !== '--self' && a !== '--not-held' && a !== '--stale').map(w => w.toLowerCase());
const twice = [...MUTANTS, ...NOT_HELD, ...NO_VERDICTS].map(m => m.id).filter((id, i, all) => all.indexOf(id) !== i);
if (twice.length) { console.log(`a number is in the list twice: ${twice.join(' ')}`); process.exit(2); }
const astray = [...RETIRED].filter(id => ![...LIST, ...NOT_HELD_LIST].some(([i]) => i === id));
if (astray.length) { console.log(`a retired number is in no list: ${astray.join(' ')}`); process.exit(2); }
if (stale) {
  // (no test is run: only whether each rewrite still names a text of the code as it stands)
  const all = [...MUTANTS, ...NOT_HELD, ...NO_VERDICTS];
  const off = all.map(m => [m, readFileSync(path.join(ROOT, FRONTIER, m.file), 'utf8').split(m.find).length - 1]).filter(([, n]) => n !== 1);
  for (const [m, n] of off) console.log(`${m.id.padEnd(4)} ${m.file.slice('living/'.length).padEnd(13)} its text is in the file ${n} times  — ${m.name}`);
  console.log(`${off.length ? `${off.length} of ${all.length} rewrites name a text that is not in its file exactly once` : `each of the ${all.length} rewrites names a text that is in its file exactly once`}${AWAY}`);
  process.exit(off.length ? 1 : 0);
}
const fails = await stands();
if (fails) { console.log(fails); process.exit(2); }
const stand = `the ${TESTS.length} files pass as they stand (${TESTS.map(([label]) => `${label} ${whole.get(label)}`).join(', ')} tests)${AWAY}`;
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
// (a word with commas in it: any one of its parts — `K14,K46,Q06` chooses those three)
const chosen = MUTANTS.filter(m => words.every(w => w.split(',').filter(Boolean).some(part => `${m.id} ${m.file} ${m.name}`.toLowerCase().includes(part))));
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
