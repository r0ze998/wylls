// WHAT THE PAGE SAYS OF SCIENCE THAT IS ANNOUNCED, THEN HELD (r0ze 2026-12-29). The rule itself is held by web-frontier-demo-science-hold.test.mjs; here:
// the player knows it before the first tech and again right beside the button that announces, sees the count and the castle's guard while it holds, hears
// at once that the castle is lost, back, or that the count is complete; of a rival: who, on which turn it wins, which castle stops it, and a way there; no
// line promises a win the war has no time for; and nothing of it in a world without the War. Every record is a real one of the sample world, except where a
// test says what it changed in it.
// Keyless: the sample world with the keyless viewer; no server, no browser, nothing signed.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { kernel } from '../screens/kernel.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { createMarch } from '../screens/warport-march.mjs';
import { createPaths } from '../screens/warport-paths.mjs';
import { outOfReach } from '../screens/demowar.mjs';
import { warWorldOptions } from '../mcp/headless-match.mjs';
import { PAGE_HOMES } from '../demo/goal-playtest.mjs';
import * as G from '../demo/src/goalhud.mjs';
import * as N from '../demo/src/nextbtn.mjs';
import * as V from '../demo/src/warvisuals.mjs';
import * as M from '../demo/src/warvisuals-hud.mjs';
import * as S from '../demo/src/pathfx-science.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import { pathEvents } from '../demo/src/pathchron.mjs';
import { stripRowHtml } from '../demo/src/warpact-hud.mjs';
import { eventText, timelineModel } from '../demo/src/warresult.mjs';
import { arrivalsOf } from '../demo/src/marchtime.mjs';
import { asOrder, cleanOrder } from '../demo/src/matchsync.mjs';
import { adviceOf } from '../demo/src/demoadvice.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { setMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { outlookActs, outlookLine, scienceOutlook } from '../../permutation-server/web/frontier/hud/outlook.mjs';
import { setPathLayer } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
import { roadsSecs } from '../../permutation-server/web/frontier/flocalplay-research.mjs';

const CSS = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], HOLD = 10, LANGS = ['en', 'ja'];
const name = n => NAMES[n];
afterEach(() => { setLang('en'); setMatch(null); setTurnTerms(false); setWarLeft(null); delete globalThis.__wyllsWarFx; delete globalThis.__wyllsOnlineSeat; });

/** `people`: the nations people play in a room (this page's is `nation`); without them the page's own village alone. */
async function world(war = true, { seed = 1, nation = 0, people = null } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall: () => real }), war }), step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000); assert.ok((people ? live.testPlay.openMatch({ nations: people, view: nation }) : live.testPlay.join(nation, PAGE_HOMES[nation])).ok); step(6_000);
  const w = { live, step, prev: null, g: () => structuredClone(live.goal()), turn: () => { w.prev = w.g(); step(12_000); return w; },
    until: (f, max = 75) => { for (let k = 0; k < max && !f(live.goal()); k++) w.turn(); assert.ok(f(live.goal()), `not within ${max} turns: ${f}`); return w; },
    row: n => live.goal().science.announced.find(x => x.nation === n), holder: n => live.goal().castles.find(c => c.nation === n).holder,
    stand: (n, by, troops) => { const { p, q, tile } = live.goal().castles.find(c => c.nation === n); assert.ok(live.testPlay.standHost({ faction: by, troops, p, q, tile }).ok); return w.until(() => w.holder(n) === by, 4); },
    give: async () => { const s = live.goal().science, o = s.techs.filter(t => !t.known).map(t => ({ id: t.id, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id)[0]; if (o && s.village > 0) await live.relay('POST', '/gw/f/sample/research', { tech: o.id, amount: Math.min(s.village, o.left) }); },
    /** Every turn what the village has, until `f`: `prev` is the record before the press or the turn that made it true. */
    research: async f => { for (let k = 0; k < 75 && !f(live.goal()); k++) { const was = w.g(); await w.give(); if (f(live.goal())) { w.prev = was; break; } w.turn(); } assert.ok(f(live.goal()), String(f)); return w; } };
  return w;
}
/** A war where the player soon knows three cheap techs and no built-in ruler marches; the two science nations' castles are in Cinder's hands. */
async function quick(science = {}) { const w = await world({ science: { cost: 5, ...science }, persona: { marchFrom: 99 } }); for (const n of [1, 4]) w.stand(n, 2, 25_000); return w; }
/** Everything the page has when it speaks of `g`: the language, the match's turns, the late words, the war visuals' answer about a win out of reach. */
function on(l, g, fn) {
  setLang(l); setMatch({ posted: g.posted, of: 75 }); setTurnTerms(true); setWarLeft(() => g.war?.left ?? 75); G.takeLateWords(lateWords); globalThis.__wyllsWarFx = { out: outOfReach };
  return fn();
}
const plain = h => h.replace(/<\/(p|h3|li|header|span|button)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const card = (l, g, o = {}) => on(l, g, () => G.cardHtml(G.cardModel(g), G.TEXT[l], o));
const part = (html, from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
const sci = (l, g, o) => part(card(l, g, o), '<section class="dg-sci"', '</section>');
const head = (l, g, o) => part(card(l, g, o), '<header', '</header>');
/** The text of the elements that carry the mark `attr`. */
const marked = (html, attr) => [...html.matchAll(new RegExp(`<(p|span|button)[^>]*${attr}[^>]*>([\\s\\S]*?)</\\1>`, 'g'))].map(m => plain(m[2]));
const alerts = (l, prev, g) => on(l, g, () => G.goalAlerts(prev, g).map(a => ({ kind: a.kind, a, words: G.alertNotice(a)?.words?.[l] ?? null, castle: G.alertNotice(a)?.p !== undefined })));
const told = (l, w, kind) => alerts(l, w.prev, w.g()).filter(x => x.kind === kind).map(x => x.words);

// ------------------------------------------------------------------ the player

test('before the first tech the card says what is needed, and what comes after it', async () => {
  const w = await world(); w.turn();
  const says = { en: ['Science: learn 3 techs, hold your castle',
    "Contribute your village's science to your nation's research. With 3 of these techs known, your nation announces its science. It then wins by holding its own flag castle for 10 turns in a row. A tech costs 42 science.",
    'Once you announce, rival armies come for that castle. In test games, almost nobody who left it unguarded won. In other test games 1,500 spearmen held it nearly always, and 1,100 about 6 times in 10; horsemen and knights less often. The march from your first village takes about 3 to 4 turns. Announce by turn 65.'],
  ja: ['科学：技術を3つ覚えて発表し、旗の城を守る', '村の科学を国の研究に差し出します。技術を3つ覚えると、勝ちの発表になります。そこから10ターン続けて自分の旗の城を守ると勝ちです。技術は1つ、科学 42 です。',
    '発表すると、ほかの国の軍が城へ来ます。城を守らなかった試験対局は、ほとんど勝てませんでした。槍兵 1,500 ならほぼ毎回、1,100 なら10回に6回ほど、守り切れました。騎兵と騎士は守りに弱めです。最初の村から城までは約3〜4ターン、発表はターン 65 までです。'] };
  for (const l of LANGS) for (const s of says[l]) assert.ok(plain(sci(l, w.g())).includes(s), `${l}: ${s}\n${plain(sci(l, w.g()))}`);
  // how many are enough, how far, until when: gone with the last turn on which an announcement still can win
  const at = T => { const g = w.g(); return { ...g, turn: g.posted + T, war: { ...g.war, left: 75 - T, T } }; }, risk = (l, T) => marked(sci(l, at(T)), 'data-dg-sci-risk')[0]; for (const [l, by, first] of [['en', 'Announce by turn 65.', 'unguarded won.'], ['ja', '発表はターン 65 までです。', '勝てませんでした。']]) { assert.ok(risk(l, 65).endsWith(by), risk(l, 65)); assert.ok(risk(l, 66).endsWith(first), risk(l, 66)); }
  // the one line of all paths names it too
  for (const [l, s] of [['en', 'To win by science, learn 3 techs and announce it, then hold your own flag castle for 10 turns.'], ['ja', '科学で勝つには、技術を3つ覚えて発表し、そこから自分の旗の城を10ターン守ります。']]) assert.ok(plain(card(l, w.g())).includes(s) || on(l, w.g(), () => G.anyRuleOf(G.cardModel(w.g()), G.TEXT[l])).includes(s), l);
});

test('in a room a person can give no science: no button for it, no Library to begin with, no best path that needs it, and one line that says who can win this way', async () => {
  // the premise, in the room's own terms: none of the orders it carries gives science, and its door for the page's own presses knows no other
  for (const op of ['live', 'for', 'seat']) for (const what of ['research', 'science', 'sci', 'contribute', 'tech']) assert.equal(cleanOrder({ op, nation: 0, do: what, tech: 0, amount: 5 }), null);
  assert.equal(asOrder({ tech: 0, amount: 5 }, 0), null); assert.doesNotMatch(readFileSync(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8'), /sample\\?\/research/);
  // … and a nation a person plays learns nothing by itself: Ember, which knows two techs by then under its built-in ruler
  const known = async people => { const w = await world(true, { seed: 10, people }); w.until(g => g.turn - g.posted === 45); return w.g().science.known; };
  const [solo, room] = await Promise.all([known(null), known([0, 4])]); assert.ok(solo[4] >= 1 && solo[0] === 0, JSON.stringify(solo)); assert.deepEqual([room[0], room[4]], [0, 0]); assert.ok(room.some(k => k > 0), JSON.stringify(room));
  const w = await world(); while (!/data-dg="sci"/.test(sci('en', w.g()))) w.turn(); const g = w.g(), seen = l => [/data-dg="sci"/, /data-dg-start-go="science"/, /data-dg-best=/, /data-dg-sci-risk=/, /data-dg-sci-room=/].map(x => x.test(card(l, g)));
  const next = () => on('en', g, () => G.outlookDigest(g)).science.next?.id ?? null, any = l => on(l, g, () => G.anyRuleOf(G.cardModel(g), G.TEXT[l]));
  for (const l of LANGS) assert.deepEqual(seen(l), [true, true, true, true, false], 'alone: as ever'); assert.ok(next() !== null); const alone = LANGS.map(any);
  globalThis.__wyllsOnlineSeat = 0;
  try {
    for (const l of LANGS) assert.deepEqual(seen(l), [false, false, false, false, true], l); assert.equal(next(), null, '"While you wait" offers none either');
    assert.deepEqual(LANGS.map(l => marked(sci(l, g), 'data-dg-sci-room')), [['In an online match only the built-in rulers can win this way: you cannot contribute science here.'], ['みんなの戦いでは、この道で勝てるのは組み込みの君主だけです。ここでは科学を差し出せません。']]);
    assert.ok(plain(sci('en', g)).includes('A nation that knows 3 of these techs announces its science. It then wins by holding its own flag castle for 10 turns in a row.')); assert.ok(plain(sci('ja', g)).includes('技術を3つ覚えた国は、勝ちの発表をします。そこから10ターン続けて自国の旗の城を守ると、その国の勝ちです。'));
    assert.doesNotMatch(plain(sci('en', g)), /your nation's research|your nation announces/); assert.doesNotMatch(plain(sci('ja', g)), /差し出します/);
    LANGS.forEach((l, i) => { assert.ok(alone[i].startsWith(any(l)) && any(l).length < alone[i].length, 'the line of all paths ends before "To win by science, learn …"'); });
    // over: the line of who can win is gone with the others
    assert.deepEqual(LANGS.map(l => marked(sci(l, { ...g, result: { state: 'lost', bell: g.turn, nations: [4], paths: [{ path: 'science', nations: [4] }] } }), 'data-dg-sci-room')), [[], []]);
  } finally { delete globalThis.__wyllsOnlineSeat; }
});

test('the turns the card foretells for the player are to the end of the hold, and they come true; the race between the nations goes by the same turns', async () => {
  const w = await quick(), said = []; for (let k = 0; k < 30 && !w.row(0); k++) { await w.give(); const g = w.g(); said.push([g.turn, on('en', g, () => G.pathsOf(g, 0)).find(p => p.path === 'science').left]); if (!w.row(0)) w.turn(); }
  const a = w.row(0); assert.ok(said.length > 8); assert.deepEqual(said.map(x => x[1]), said.map(x => a.at + HOLD - x[0]));
  // (a rival whose turns are known stands in the race by those turns, hold and all — not by the turn of its last tech)
  const r = await world(true, { seed: 1 }); let known = 0; r.until(g => { for (const n of [1, 2, 3, 4, 5]) { const p = G.pathsOf(g, n).find(x => x.path === 'science'); if (p && p.left !== null && p.k < p.need) { known++; assert.equal(p.rank ?? p.left, p.left, `turn ${g.turn}, nation ${n}`); } } return g.science.announced.length > 0; });
  assert.ok(known > 0, 'the premise: some rival\'s turns are known before it announces');
});

test('one tech short: the warning stands right above the techs, and the button that announces says so — not one that pays only a part', async () => {
  const w = await quick(); await w.research(g => g.science.known[0] === 2);
  const warn = { en: 'With the next tech you announce your science. Any alliance or truce you have ends that turn, and rival armies (400 to 1,100 troops each) come for your flag castle. Gather troops there first.',
    ja: '次の技術で発表になります。同盟や停戦があれば、そのターンで終わります。ほかの国の軍（1つ400〜1,100兵）があなたの旗の城へ来ます。先に城へ兵を集めましょう。' };
  const left = g => Math.min(...g.science.techs.filter(t => !t.known).map(t => t.cost - t.pledged));
  for (const l of LANGS) {
    const g = w.g(), rich = { ...g, science: { ...g.science, village: 999 } }, poor = { ...g, science: { ...g.science, village: Math.max(1, left(g) - 1) } };
    for (const x of [rich, poor]) { const h = sci(l, x); assert.deepEqual(marked(h, 'data-dg-sci-next="1"'), [warn[l]]); assert.ok(h.indexOf('data-dg-sci-next') < h.indexOf('data-dg-tech') || h.indexOf('data-dg-sci-next') < h.indexOf('data-dg="sci"'), 'above the buttons'); }
    const buttons = x => marked(sci(l, x), 'data-dg="sci"');
    assert.ok(buttons(rich).length > 0 && buttons(rich).every(b => (l === 'en' ? /^Contribute \d+ and announce$/ : /^\d+ 差し出して発表$/).test(b)), String(buttons(rich)));
    if (left(g) > 1) assert.ok(buttons(poor).length > 0 && !buttons(poor).some(b => /announce|発表/.test(b)), String(buttons(poor)));
    // the village's own panel says the same beside its button
    const next = on(l, rich, () => scienceOutlook(G.outlookDigest(rich, G.TEXT[l]))).next; assert.equal(next.warn, warn[l]); assert.match(next.give, l === 'en' ? /and announce$/ : /差し出して発表$/);
    const item = x => ({ kind: 'science', turn: null, ...on(l, x, () => scienceOutlook(G.outlookDigest(x, G.TEXT[l]))) }), press = x => on(l, x, () => outlookActs(item(x)).map(b => b.label));
    assert.deepEqual(press(rich), [next.give]); assert.ok(on(l, rich, () => outlookLine(item(rich))).replace(/[\u2060\u00a0]/g, m => (m === '\u00a0' ? ' ' : '')).endsWith(warn[l]), on(l, rich, () => outlookLine(item(rich))));
    // (three quarters of the price were given before: what is left, and what the village has, both under the price)
    const part = { ...item(rich), next: { ...next, secs: 0, left: 20 }, village: 12 }; assert.ok(!/announce|発表/.test(on(l, rich, () => outlookActs(part))[0].label), 'a part of the price announces nothing');
  }
  // the castle in another nation's hands, and no time left for ten turns: both are said here too
  const g = w.g(), lost = { ...g, castles: g.castles.map(c => (c.nation === 0 ? { ...c, holder: 3 } : c)) }, late = { ...g, turn: g.posted + 66, war: { ...g.war, left: 9, T: 66 } };
  assert.match(marked(sci('en', lost), 'data-dg-sci-next')[0], /Dunmar holds your flag castle now: no turns count until you take it back\.$/); assert.match(marked(sci('ja', lost), 'data-dg-sci-next')[0], /いまはダンマールがあなたの旗の城を持っています。取り返すまで、守ったターンは数えません。$/);
  assert.equal(marked(sci('en', late), 'data-dg-sci-next="late"')[0], 'With the next tech you announce your science, but the war ends before you can hold your castle for 10 turns: only the final ranking counts the turns you hold it. Any alliance or truce you have ends all the same.');
  assert.equal(marked(sci('ja', late), 'data-dg-sci-next="late"')[0], '次の技術で発表になりますが、10ターン守る前に戦争が終わります。守ったターンは、最後の順位でだけ数えます。同盟や停戦があれば、それでも終わります。');
  // … and by the war strip's mark: ten turns are still to come after the tech that is missing
  for (const [has, no] of [[10, false], [9, true]]) assert.equal(V.threatRows({ ...late, turn: g.posted + 75 - has, war: { ...g.war, left: has, T: 75 - has } }).find(r => r.path === 'science').late, no, `${has} turns left`);
  // in a room people play some of the other nations: only the built-in rulers' armies are spoken of
  globalThis.__wyllsOnlineSeat = 0; assert.match(marked(sci('en', g), 'data-dg-sci-next')[0], /and armies of the built-in rulers \(400 to 1,100 troops each\) come for your flag castle\./); assert.match(marked(sci('ja', g), 'data-dg-sci-next')[0], /組み込みの君主の軍（1つ400〜1,100兵）があなたの旗の城へ来ます。/); delete globalThis.__wyllsOnlineSeat;
  // two techs short: no warning yet
  const early = await quick(); early.turn(); assert.deepEqual(marked(sci('en', early.g()), 'data-dg-sci-next'), []);
});

test('"While you wait": science grows by itself — and, in the War, until which turn announcing it can still win; the world counts by the same turn, and the older demo\'s line is as it was', async () => {
  const w = await quick(); await w.research(g => g.science.known[0] === 2); const g = w.g(), at = T => ({ ...g, turn: g.posted + T, war: { ...g.war, left: 75 - T, T } });
  const line = (l, x) => on(l, x, () => outlookLine({ kind: 'science', turn: null, ...scienceOutlook(G.outlookDigest(x, G.TEXT[l])) })).replace(/[\u2060\u00a0]/g, m => (m === '\u00a0' ? ' ' : ''));
  const grows = { en: 'Science grows on its own.', ja: '科学はひとりでに増えます。' }, by = { en: ' To win by science, announce by turn 65.', ja: '科学で勝つには、ターン 65 までに発表します。' };
  for (const l of LANGS) {
    for (const T of [g.turn - g.posted, 40, 65]) assert.ok(line(l, at(T)).includes(`${grows[l]}${by[l]}`), `turn ${T}: ${line(l, at(T))}`);
    // from turn 66 on it is too late: no turn is named any more, and the words of the announcement that follow say so themselves
    for (const T of [66, 75]) { const s = line(l, at(T)); assert.ok(s.includes(grows[l]), s); assert.doesNotMatch(s, l === 'en' ? /announce by turn/ : /までに発表/); assert.match(s, l === 'en' ? /the war ends before/ : /守る前に戦争が終わります/); }
    assert.doesNotMatch(line(l, g), /nothing is lost|待っても/, 'waiting too long loses it here');
  }
  // two techs short nothing follows it: the line ends with the turn
  const early = (await quick()).turn().g(); for (const l of LANGS) assert.ok(line(l, early).endsWith(by[l].trim()), line(l, early));
  // the world itself: announced on turn 65 and held, it wins on the war's last turn; on turn 66 it does not
  const ends = await Promise.all([65, 66].map(async T => { const x = await quick(); await x.research(r => r.science.known[0] === 2); x.until(r => r.turn - r.posted === T && r.science.village >= 5); await x.give(); assert.equal(x.row(0)?.at - x.g().posted, T); x.until(r => !!r.result, 14); return x.g(); }));
  assert.deepEqual(ends.map(r => [r.result.state, r.result.timeout === true, r.result.bell - r.posted]), [['won', false, 75], [ends[1].result.state, true, 75]]);
  // the older demo has no last turn to announce by: the owner's sentence stays
  const old = await world(false); old.until(r => r.science.start !== null && r.science.start !== undefined && r.science.village > 0); const r = old.g(); setTurnTerms(false);
  for (const [l, s] of [['en', 'Science grows on its own; nothing is lost by waiting.'], ['ja', '科学はひとりでに増え、待っても損はしません。']]) { setLang(l); setMatch(null); assert.ok(outlookLine({ kind: 'science', turn: null, ...scienceOutlook(G.outlookDigest(r, G.TEXT[l])) }).endsWith(s), l); }
});

test('announced, lost, taken back, held: the count stands in the card\'s head, the castle\'s guard beside it, and each change is a notice', async () => {
  const w = await quick(); await w.research(g => g.science.announced.some(x => x.nation === 0));
  let g = w.g(), a = w.row(0); const T = b => b - g.posted;
  assert.deepEqual(told('en', w, 'sciOwn'), [`You have announced your science: hold your own flag castle until turn ${T(a.winAt)} and you win. From the next turn on you have no alliances or truces, and rival armies (400 to 1,100 troops each) come for that castle.`]);
  assert.deepEqual(told('ja', w, 'sciOwn'), [`勝ちの発表です：ターン ${T(a.winAt)} まで自分の旗の城を守ると勝ちです。次のターンからは同盟も停戦もなく、ほかの国の軍（1つ400〜1,100兵）がその城へ来ます。`]);
  w.turn(); g = w.g(); a = w.row(0); const left = a.winAt - g.turn;
  assert.deepEqual([marked(head('en', g), 'data-dg-hold'), marked(head('ja', g), 'data-dg-hold')], [[`Hold your castle: ${left} turns left`], [`城を守る：あと${left}ターン`]]);
  assert.deepEqual(marked(sci('en', g, { ownGuard: 420 }), 'data-dg-sci-own'), [`Announced: hold your own flag castle until turn ${T(a.winAt)} and you win. Held so far: ${a.held} of 10 turns. On guard there now: 420 troops.`]);
  assert.deepEqual(marked(sci('ja', g, { ownGuard: 0 }), 'data-dg-sci-own'), [`発表ずみ：自分の旗の城をターン ${T(a.winAt)} まで守ると勝ちです。守ったターン：${a.held} / 10。いま城を守る兵はいません。`]);
  assert.ok(!/On guard|guard there/.test(marked(sci('en', g), 'data-dg-sci-own')[0]), 'the guard not known: nothing said of it');
  assert.ok(on('en', g, () => G.castleRows(G.cardModel(g), G.TEXT.en)).includes(`science ${a.held}/10 turns`));
  // the castle's row fills as the turns pass: the same bar as for castles held, in a rival's colour only when it is a rival's
  const bar = (x, n) => { const li = on('en', x, () => G.castleRows(G.cardModel(x), G.TEXT.en)).match(new RegExp(`<li class="([^"]*)" data-castle="${n}">[\\s\\S]*?</li>`)); return { rival: /dg-rivalbar/.test(li[1]), width: li[0].match(/<span class="dg-bar"><i style="width:(\d+)%">/)?.[1] ?? null }; };
  const as = (x, n, held) => ({ ...x, castles: x.castles.map(c => (c.nation === n ? { ...c, holder: n } : c)), science: { ...x.science, announced: [{ ...a, nation: n, held }] } });
  assert.deepEqual(bar(as(g, 0, 3), 0), { rival: false, width: '30' }); assert.deepEqual(bar(as(g, 3, 7), 3), { rival: true, width: '70' }); assert.deepEqual(bar({ ...g, science: { ...g.science, announced: [] } }, 0), { rival: false, width: null });
  assert.equal(on('en', g, () => G.castleTag(G.cardModel(g).castles.find(c => c.nation === 0), 20)), `${a.held}/10`);
  assert.ok(plain(card('en', g)).includes(`castle ${a.held}/10`), 'and in the war strip');
  assert.deepEqual([G.reachTurnOf(g, 0, 'science'), G.ownWinReached(g)], [a.winAt, false], 'three techs are no win yet: the turn it can come is the last of the ten');
  // lost: said with the castle's own notice, once
  w.stand(0, 3, 9_000); g = w.g();
  assert.match(told('en', w, 'lostOwn')[0], /^Dunmar took Aster's castle, your nation's castle .*Your count towards winning by science is gone: take the castle back and hold it for 10 turns\./); assert.match(told('ja', w, 'lostOwn')[0], /^自分の国の城、アステルの城をダンマールに取られました.*科学のために守ったターンは 0 に戻りました。取り返して、また10ターン守ると勝ちです。/);
  assert.deepEqual(alerts('en', w.prev, g).filter(x => /^sci/.test(x.kind)), []);
  assert.deepEqual([marked(head('en', g), 'data-dg-hold="lost"'), marked(head('ja', g), 'data-dg-hold="lost"')], [['Take your castle back'], ['城を取り返す']]);
  assert.deepEqual([G.reachTurnOf(g, 0, 'science'), G.ownWinReached(g)], [null, false]);
  assert.deepEqual(marked(sci('en', g), 'data-dg-sci-own="lost"'), ['Announced, but Dunmar holds your flag castle and no turns count. Take it back and hold it for 10 turns, and you win.']);
  // taken back: from the start again
  w.turn(); w.stand(0, 0, 25_000); g = w.g(); a = w.row(0);
  assert.match(told('en', w, 'retaken')[0], new RegExp(`^You took back Aster's castle, your nation's castle .*Your count starts again: hold it until turn ${T(a.winAt)} and you win by science\\.$`)); assert.match(told('ja', w, 'retaken')[0], new RegExp(`^自分の国の城、アステルの城を取り返しました.*科学のために守るターンは、また 1 ターン目から数えます。ターン ${T(a.winAt)} まで守ると勝ちです。$`));
  // held for ten turns: no win is promised before the world has judged it
  w.until(x => x.science.announced.find(y => y.nation === 0).held >= HOLD); g = w.g();
  assert.equal(g.result ?? null, null); assert.equal(G.ownWinReached(g), true); assert.deepEqual([marked(head('en', g), 'data-dg-hold="0"'), marked(head('ja', g), 'data-dg-hold="0"')], [['Castle held: result to come'], ['守り切りました：結果待ち']]);
  assert.match(told('en', w, 'held')[0], /^Keep guarding: the result comes in 2 turns\. Your flag castle held for 10 turns ✓ Not won yet: an army that (arrives this turn|has already arrived) can still take your castle\.$/); assert.match(marked(sci('en', g), 'data-dg-sci-own')[0], /^Castle held for 10 turns ✓ .*Not won yet/);
  // (laid over the record: Dunmar's army on its way to that castle) the battle of the last turn still decides; one that comes a turn later takes nothing any more
  const c0 = g.castles.find(c => c.nation === 0), won = w.row(0).winAt, comes = bell => ({ ...g, arriving: [{ nation: 3, troops: 900, p: c0.p, q: c0.q, tile: c0.tile, bell }] }), open = bell => on('en', g, () => G.cardModel(comes(bell))).science.own.open.by;
  assert.deepEqual([won - 1, won, won + 1].map(open), [[{ nation: 3, castle: 0 }], [{ nation: 3, castle: 0 }], []]);
  assert.deepEqual([won, won + 1].flatMap(b => LANGS.map(l => (l === 'en' ? /Dunmar/ : /ダンマール/).test(marked(sci(l, comes(b)), 'data-dg-sci-own')[0]))), [true, true, false, false], 'and the card names it only then');
  // … the win: its words, the ranking, the chronicle; the frozen card says how it stood
  w.until(x => !!x.result); g = w.g(); const m = on('en', g, () => G.cardModel(g));
  assert.equal(on('en', g, () => G.resultWords(m, G.TEXT.en)).text, 'Your nation learned 3 techs and then held its own flag castle for 10 turns.'); assert.equal(on('ja', g, () => G.resultWords(m, G.TEXT.ja)).text, 'あなたの国が、技術を3つ覚えて発表し、自分の旗の城を10ターン守り切りました。');
  assert.match(on('en', g, () => plain(G.standingsHtml(G.standingsModel(g), G.TEXT.en))), /Aster \(you\) ?Science: 3\/3 techs, castle held 10\/10 turns · won/);
  const end = on('en', g, () => G.goalEvents(g)).at(-1); assert.match(end.words.en, /Aster won: it learned 3 techs and then held its own flag castle for 10 turns\./); assert.match(end.words.ja, /アステルの勝利：技術を3つ覚えて発表し、自国の旗の城を10ターン守り切りました。/);
  assert.deepEqual([marked(head('en', g), 'data-dg-hold'), marked(card('en', g), 'data-dg-sci-alarm')], [[], []], 'no count and no alarm once it is over');
  // (laid over the result: with another nation on the same turn, and by another nation alone)
  const by = (state, nations) => ({ ...g, result: { ...g.result, state, nations, paths: [{ path: 'science', nations }] } }), text = (l, x) => on(l, x, () => G.resultWords(G.cardModel(x), G.TEXT[l])).text;
  assert.deepEqual([text('en', by('won', [0, 4])), text('ja', by('won', [0, 4]))], ['Your nation learned 3 techs and then held its own flag castle for 10 turns, on the same turn as Ember: a shared win.', 'あなたの国が、技術を3つ覚えて発表し、エンバーと同じターンに、自分の旗の城を10ターン守り切りました。同点で、いっしょの勝ちです。']);
  assert.deepEqual([text('en', by('lost', [4])), text('ja', by('lost', [4]))], ['Ember learned 3 techs and then held its own flag castle for 10 turns.', 'エンバーが、技術を3つ覚えて発表し、自国の旗の城を10ターン守り切りました。']);
  // the page sees the result some turns late, and the record counted on meanwhile: the frozen card shows what stood at the end
  const bell = g.result.bell, ran = { ...w.prev.science, announced: [w.prev.science.announced.find(x => x.nation === 0), { nation: 4, at: bell - 3, from: bell - 3, held: 5, hold: 10, winAt: bell + 7 }, { nation: 1, at: bell + 1, from: bell + 1, held: 1, hold: 10, winAt: bell + 11 }] };
  const stood = G.frozenRecord(g, G.endCastles(g, w.prev).map(c => (c.nation === 4 ? { ...c, holder: 4, since: 0 } : c)), ran).science.announced; assert.deepEqual(stood.map(x => [x.nation, x.held, x.winAt - bell]), [[0, 10, 0], [4, 3, 7]]);
});

test('announced with too few turns left: the card promises no win and counts nothing down, and says so when it cannot win this way at all', async () => {
  const w = await quick(); await w.research(g => g.science.announced.some(x => x.nation === 0));
  // (laid over the record: the war ends one turn before the ten are up; then another nation's great work is nearly built, too)
  const end = w.row(0).winAt - w.g().posted - 1, late = g => ({ ...g, war: { ...g.war, left: end - (g.turn - g.posted), rules: { ...g.war.rules, matchBells: end } } }), out = g => ({ ...late(g), economy: { ...g.economy, sites: g.economy.sites.map(s => (s.nation === 3 ? { ...s, share: 0.99 } : s)) } });
  assert.deepEqual([late, out].map(f => outOfReach(f(w.g()), 0, 'science')), [false, true], 'the premise');
  const said = f => LANGS.map(l => alerts(l, f(w.prev), f(w.g())).filter(x => x.kind === 'sciOwn').map(x => x.words));
  assert.deepEqual(said(late), [['You have announced your science, but the war ends before you can hold your castle for 10 turns. The final ranking counts the turns you hold it. From the next turn on you have no alliances or truces.'], ['発表しました。ただ、10ターン守る前に戦争が終わります。守ったターンは、最後の順位で数えます。次のターンからは同盟も停戦もありません。']]);
  assert.deepEqual(said(out), [['You have announced your science, but the war ends before you can hold your castle for 10 turns. You cannot win this way. From the next turn on you have no alliances or truces.'], ['発表しました。ただ、10ターン守る前に戦争が終わります。この道では勝てません。次のターンからは同盟も停戦もありません。']]);
  w.turn(); const g = w.g(), page = { advice: advice(g, ['7']), hosts: [row('7', VILLAGE, 300)], atCastle: [], arrive: () => g.turn + 3 };
  assert.deepEqual(LANGS.map(l => marked(sci(l, late(g)), 'data-dg-sci-own')[0]), ['Announced, but the war ends before 10 turns are up. The final ranking counts the turns you hold your castle.', '発表ずみ。ただ、10ターン守る前に戦争が終わります。守ったターンは、最後の順位で数えます。']);
  assert.deepEqual(LANGS.map(l => marked(sci(l, out(g)), 'data-dg-sci-own')[0]), ['Announced, but the war ends before 10 turns are up: you cannot win this way.', '発表ずみ。ただ、10ターン守る前に戦争が終わるので、この道では勝てません。']);
  for (const f of [late, out]) for (const l of LANGS) assert.deepEqual(marked(head(l, f(g)), 'data-dg-hold'), []);
  // the button: the castle is worth guarding while the ranking can still name the nation, with no count of turns; after that it is not asked for
  const first = steps(late(g), page)[0]; assert.deepEqual([first.id, first.label], ['guard:held', { en: 'Guard your flag castle', ja: '旗の城を守る' }]); assert.ok(!steps(out(g), page).some(s => s.sub === 'guard'));
  assert.ok(steps(g, page).filter(s => s.kind === 'urgent').every(s => N.URGENT.includes(s.sub)), 'the list of what is urgent names it');
});

test('the war is over and its result not told yet: what stands in those two turns counts for nothing — the announced castle, the flag castles, the marker, the player\'s and a rival\'s', async () => {
  const at = (w, T) => w.until(g => g.turn - g.posted === T), spot = async (w, by, places) => { for (const { p, q, tile } of places(w.g())) assert.ok(w.live.testPlay.standHost({ faction: by, troops: 25_000, p, q, tile }).ok); return w; };
  const castles = ns => g => g.castles.filter(c => ns.includes(c.nation)), marker = g => [g.exploration.marker];
  // [the war, the hold's path, who holds, the turn it would be complete on]
  const science = async T => { const w = await quick(); await w.research(g => g.science.known[0] === 2); at(w, T);
    // (the last turn on which an announcement can still win is 65, and the cases below show it: the warning beside the button says "too late" from the next turn on, not one sooner)
    for (const l of LANGS) assert.deepEqual(['"1"', '"late"'].map(k => marked(sci(l, w.g()), `data-dg-sci-next=${k}`).length), T > 65 ? [0, 1] : [1, 0], `${l}: the warning on turn ${T}`);
    return w.research(g => g.science.announced.some(x => x.nation === 0)); };
  const cases = [['science', 0, 76, () => science(66)], ['territory', 0, 77, async () => spot(at(await quick(), 57), 0, castles([1, 3, 5]))], ['territory', 2, 76, async () => spot(at(await quick(), 57), 2, castles([3]))], ['exploration', 0, 77, async () => spot(at(await quick(), 37), 0, marker)],
    ['exploration', 3, 76, async () => spot(at(await quick(), 37), 3, marker)], ['science', 0, 75, () => science(65)], ['territory', 0, 75, async () => spot(at(await quick(), 55), 0, castles([1, 3, 5]))], ['exploration', 0, 75, async () => spot(at(await quick(), 36), 0, marker)]];
  await Promise.all(cases.map(async ([path, who, full, make]) => {
    const w = await make(), tag = `${path} of nation ${who}, complete on turn ${full}`, last = at(w, 75).g(); at(w, 76); w.prev = w.g(); const before = w.prev;
    for (let k = 0; k < 30 && w.g().turn === before.turn; k++) w.step(500);
    const g = w.g(), end = w.turn().g(), mine = who === 0, won = full <= 75; assert.deepEqual([g.turn - g.posted, g.result ?? null, end.result.bell - end.posted, !!end.result.timeout], [77, null, 75, !won], tag);
    assert.equal(G.reachTurnOf(g, who, path) - g.posted, full, `${tag}: the premise`);
    // every count reads as on the last turn, which is what the ranking and the result go by
    const frac = x => Math.round(1e6 * G.pathsOf(x, who).find(r => r.path === path).frac), v = on('en', g, () => V.threatRows(g)).find(x => x.path === path);
    const counts = x => on('en', x, () => [G.warStripModel(x).rows.find(r => r.path === path), frac(x), G.cardModel(x).castles.map(c => [c.nation, c.held, c.long])]);
    for (const x of [before, g]) assert.deepEqual(counts(x), counts(last), tag);
    if (!won) assert.equal(frac(g), Math.round(1e6 * end.result.ranks.find(x => x.nation === who).frac), `${tag}: the ranking's own number`);
    if (v?.nation === who) assert.deepEqual([v.late, v.left > 0], [!won, !won], `${tag}: the strip's badge`);
    if (path === 'exploration') assert.deepEqual([G.explorationModel(g).held, ...(v?.nation === who ? [v.prog.held] : [])], [g, ...(v?.nation === who ? [v] : [])].map(() => G.explorationModel(last).held), tag);
    assert.deepEqual([G.ownWinReached(g), on('en', g, () => G.raceModel(g))?.you?.left === 0], [mine && won, mine && won], tag);
    // (laid over the record: the great work, complete on the last turn and on the one after it)
    const built = T => ({ ...g, economy: { ...g.economy, sites: g.economy.sites.map(s => (s.nation === 0 ? { ...s, share: 1, done: g.posted + T } : s)) } }); if (!(mine && won)) assert.deepEqual([75, 76].map(T => G.ownWinReached(built(T))), [true, false], tag);
    // … so no line says a hold is complete, unless it was by the last turn
    const long = x => G.goalEvents(x).filter(e => e.key.startsWith('long:')).map(e => e.key); assert.deepEqual([long(before), long(g)], [long(last), long(last)], `${tag}: the chronicle`);
    for (const l of LANGS) {
      const kinds = [[last, before], [before, g]].flatMap(([a, b]) => alerts(l, a, b).map(x => x.kind)).filter(k => k === 'held' || k === 'decides'), html = card(l, g);
      assert.deepEqual(kinds, [], `${tag}: told on those turns`); assert.equal(['dg-confirming', 'data-dg-sci-own', 'data-dg-exp-holder'].flatMap(k => marked(html, k)).some(x => x.includes('✓')), mine && won, `${tag} ${l}: "held ✓, the result comes" on the card`);
      assert.equal(/data-dg-rival-confirming/.test(html), false, tag);
    }
  }));
});

test('a war that ended on time: the chronicle\'s last line is the ranking in the result screen\'s words, never a path "completed" or a castle "held"', async () => {
  const w = await quick(); w.until(g => g.result); const g = w.g(), r = g.result; assert.ok(r.timeout, 'the premise');
  const line = x => { const e = G.goalEvents(x).filter(y => y.key.startsWith('end:')); assert.deepEqual([e.length, e[0].bell, e[0].end], [1, r.bell, x.result.state]); return e[0].words; };
  const best = [['territory', { k: 2, need: 3 }, 'Castles 2/3', '旗城 2/3'], ['science', { k: 2, need: 3 }, 'Science 2/3', '科学 2/3'], ['science', { k: 3, need: 3, held: 9, hold: 10 }, 'Science: castle 9/10', '科学 城 9/10'], ['economy', { pct: 88 }, 'Great Work 88%', '大事業 88%'], ['exploration', { held: 37, hold: 40 }, 'Marker 37/40', 'マーカー 37/40'], ['diplomacy', { k: 1, need: 2 }, 'Council 1/2', '評議会 1/2']];
  const ranked = (path, b, ...ns) => ({ ...g, result: { ...r, state: ns.includes(0) ? 'won' : 'lost', nations: ns, paths: path ? [{ path, nations: ns }] : [], ranks: r.ranks.map(x => (ns.includes(x.nation) ? { ...x, rank: 1, path, best: path ? { path, frac: 0.9, ...b } : null } : { ...x, rank: Math.max(2, x.rank) })) } });
  for (const [path, b, en, ja] of best) {
    assert.deepEqual(line(ranked(path, b, 3)), { en: `Time's up: Dunmar placed 1st (${en}). The game is over.`, ja: `時間切れ：ダンマールが1位です（${ja}）。ゲームは終わりました。` });
    // the same words as the result screen's line, there with "You" before the player's own nation
    for (const l of LANGS) for (const n of [0, 3]) { const x = ranked(path, b, n), f = on(l, x, () => G.warFirstWords(x.result, 0, G.TEXT[l])); assert.ok(line(x)[l].includes(f.what) && f.what, `${path} ${l}`); assert.ok(f.names.includes(l === 'en' ? ['Aster', 0, 0, 'Dunmar'][n] : ['アステル', 0, 0, 'ダンマール'][n])); }
  }
  assert.deepEqual(line(ranked('economy', { pct: 100 }, 2, 5)), { en: "Time's up: Cinder + Fjordal placed 1st (Great Work 100%). The game is over.", ja: '時間切れ：シンダー + フィヨルダルが1位です（大事業 100%）。ゲームは終わりました。' });
  assert.deepEqual(line(ranked(null, null, 0)), { en: "Time's up: Aster placed 1st. The game is over.", ja: '時間切れ：アステルが1位です。ゲームは終わりました。' });
  // the world's own ranking; and a win, which is told as before
  const first = r.ranks.find(x => x.rank === 1), own = on('en', g, () => G.warFirstWords(r, null, G.TEXT.en)); assert.equal(line(g).en, `Time's up: ${own.names} placed 1st (${own.what}). The game is over.`); assert.ok(first.path && own.what);
  assert.match(line({ ...g, result: { state: 'lost', bell: r.bell, nations: [3], paths: [{ path: 'economy', nations: [3] }] } }).en, /^Dunmar won: it completed its great work first\. The game is over\.$/);
});

test('the race: who has announced is ahead of who knows two techs, from its first turn on; no count waits for a cheaper tech, for there is none', async () => {
  const w = await quick(); await w.research(g => g.science.known[0] === 1);
  const g = w.g(), even = { ...g, science: { ...g.science, known: [1, 2, 0, 0, 3, 0], announced: [{ nation: 4, at: g.turn, from: g.turn, held: 0, hold: 10, winAt: g.turn + 10 }] } };
  assert.equal(G.warStripModel(even).rows.find(r => r.path === 'science').lead, 4);
  const cheaper = { ...g, science: { ...g.science, rules: { ...g.science.rules, discountBpsPerNation: 2_000 } } }; assert.deepEqual([g, cheaper].map(x => G.playerMayCut(G.scienceModel(x), 4)), [false, true]);
  // time up, science first in the ranking: the line under the title names the turns held
  const ranks = [{ nation: 4, rank: 1, path: 'science', best: { path: 'science', frac: 2.5 / 3, k: 3, need: 3, held: 5, hold: 10 } }]; assert.deepEqual(LANGS.map(l => on(l, g, () => G.warFirstWords({ ranks }, 0, G.TEXT[l])).what), ['Science: castle 5/10', '科学 城 5/10']);
});

/** The goal card on a stand-in page, no browser: as it draws itself from the world `live` (`FS`: the page's own state). `press(attr)`: its button with that mark pressed, its order sent to that world; `look()`: the world read again; `kept`: what it wrote for the next load. */
async function page(live, FS = null) {
  const kept = [];
  const keep = ['document', 'setInterval', 'requestAnimationFrame', 'getComputedStyle', 'matchMedia', 'MutationObserver', '__wyllsDemo', 'innerWidth', 'innerHeight', 'fetch'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]), put = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }), byId = new Map(), ticks = [];
  const box = { top: 0, bottom: 10, left: 0, right: 10, width: 10, height: 10 };
  const make = () => { const cls = new Set(), on_ = new Map(), vars = new Map(); let id = ''; const e = { nodeType: 1, dataset: {}, hidden: false, children: [], isConnected: true, innerHTML: '', textContent: '', scrollHeight: 300, clientHeight: 300, scrollTop: 0, get id() { return id; }, set id(v) { id = v; byId.set(v, e); },
    style: { setProperty: (k, v) => vars.set(k, v), getPropertyValue: k => vars.get(k) ?? '', removeProperty: k => vars.delete(k) }, classList: { add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), contains: c => cls.has(c), toggle: (c, want = !cls.has(c)) => { if (want) cls.add(c); else cls.delete(c); return !!want; } },
    setAttribute() {}, getAttribute: () => null, removeAttribute() {}, appendChild: c => c, append() {}, remove() {}, contains: () => false, closest: () => null, focus() {}, addEventListener: (k, f) => on_.set(k, [...(on_.get(k) ?? []), f]), removeEventListener() {}, send: (k, ev) => { for (const f of on_.get(k) ?? []) f(ev); }, querySelector: () => null, querySelectorAll: () => [], getClientRects: () => [1], getBoundingClientRect: () => box }; return e; };
  const doc = Object.assign(make(), { visibilityState: 'visible', activeElement: null, createElement: make, getElementById: k => byId.get(k) ?? null, elementFromPoint: () => null, elementsFromPoint: () => [], documentElement: make(), head: make(), body: make() });
  put('setInterval', f => { ticks.push(f); return 1; }); put('requestAnimationFrame', () => 1); put('getComputedStyle', () => ({ visibility: 'visible', display: 'block', opacity: '1', top: '0', marginTop: '0', marginBottom: '0' })); put('matchMedia', () => ({ matches: false, addEventListener() {} })); put('MutationObserver', undefined); put('innerWidth', 1366); put('innerHeight', 768);
  put('__wyllsDemo', { war: true, world: async () => live, section: { get: () => null, set: (k, v) => kept.push([k, structuredClone(v)]) } }); put('fetch', async (u, o) => ({ ok: true, json: async () => (await live.relay('POST', u, JSON.parse(o.body))).body }));
  G.startGoalHud(doc, { FS, read: async () => null });
  const card_ = byId.get('demo-goal'), rest = async () => { for (let k = 0; k < 6; k++) { for (const f of ticks) await f(); await new Promise(r => setTimeout(r, 5)); } };
  await rest();
  return { html: () => card_.innerHTML, look: rest, kept, async press(attr) { const b = new RegExp(`<button[^>]*${attr}[^>]*>`).exec(card_.innerHTML)[0], dataset = Object.fromEntries([...b.matchAll(/data-([a-z-]+)="([^"]*)"/g)].map(m => [m[1].replace(/-(.)/g, (_, c) => c.toUpperCase()), m[2]])); card_.send('click', { target: { closest: () => ({ dataset }) }, preventDefault() {}, stopPropagation() {} }); await rest(); }, done() { for (const [k, d] of keep) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}
test('the press itself: the card answers that the tech was learned, and the third time that this announces the win', async () => {
  const w = await quick(), answers = [];
  for (let k = 0; k < 3; k++) {
    w.until(g => g.science.village >= Math.min(...g.science.techs.filter(t => !t.known).map(t => t.cost - t.pledged)));
    setLang('en'); G.takeLateWords(lateWords); const c = await page(w.live); try { await c.press('data-dg="sci"'); answers.push(marked(c.html(), 'role="status"').at(-1)); } finally { c.done(); }
  }
  assert.equal(w.g().science.known[0], 3); assert.ok(answers.every(x => /learned/.test(x)), String(answers)); assert.deepEqual(answers.map(x => / You have announced your science\.$/.test(x)), [false, false, true], String(answers));
});

test('on the page: the guard in the own castle is said while the hold runs, and an announcement is kept for the next load, which does not tell it again', async () => {
  const w = await quick(); await w.research(g => g.science.known[0] === 2); const c = w.g().castles.find(x => x.nation === 0), at = `${c.p},${c.q}`, host = (faction, troops, tile = c.tile) => ({ state: 1, tile, faction, troops: troops * 1_000 });
  const FS = { provinces: new Map([[at, { bell: 1, province: { entries: [host(0, 300), host(0, 120), host(0, 900, c.tile + 1), host(3, 700)] } }]]), ui: {}, holdings: [] };
  // the own castle's guard: the player's troops on its tile; none, 0; another nation's castle, or a province not read: not known
  const g0 = w.g(), held = n => ({ ...g0, castles: g0.castles.map(x => (x.nation === 0 ? { ...x, holder: n } : x)) });
  assert.deepEqual([G.castleGuard(FS, g0), G.castleGuard({ provinces: new Map([[at, { province: { entries: [host(3, 700)] } }]]) }, g0), G.castleGuard(FS, held(3)), G.castleGuard({ provinces: new Map() }, g0), G.castleGuard(null, g0)], [420, 0, null, null, null]);
  setLang('en'); setTurnTerms(true); G.takeLateWords(lateWords); const p = await page(w.live, FS);
  try {
    const before = p.kept.length, ann = () => p.kept.at(-1)[1].science.announced; assert.ok(before > 0); assert.deepEqual(ann().filter(x => x.nation === 0), []);
    await w.research(g => g.science.known[0] === 3); await p.look();
    assert.ok(p.kept.length > before, 'nothing but the announcement is new: it is kept'); const a = w.row(0); assert.deepEqual(ann().find(x => x.nation === 0), { nation: 0, at: a.at, from: a.from });
    assert.match(marked(p.html(), 'data-dg-sci-own')[0], /On guard there now: 420 troops\.$/);
  } finally { p.done(); }
  // the next load compares with what was kept: an announcement of the turns between is told, one told before is not
  const g = w.g(), sec = x => G.restoredPrev(JSON.parse(JSON.stringify(G.toldRecord(x))), g), kinds = prev => alerts('en', prev, g).map(x => x.kind).filter(k => /^sci/.test(k));
  assert.deepEqual([kinds(sec(w.prev)), kinds(sec(g))], [['sciOwn'], []]);
  const old = G.toldRecord(w.prev); delete old.science; assert.deepEqual(kinds(G.restoredPrev(old, g)), [], 'kept by the page of before: nothing to compare with');
});

test('every sentence with a count says the same numbers in both languages', async () => {
  const g = (await quick()).g(), numbers = s => plain(s).match(/\d[\d,]*/g) ?? [], who = 'X';
  const said = { any: [3, 10], title: [3], rule: [3, 10, 42], ruleRoom: [3, 10], next: [[400, 1_100], false], nextLate: [10], give: [7], hold: [7, 10, g.posted + 60], there: [420], lost: [who, 10], past: [10, false], at: [7, 10, g.posted + 60], row: [7, 10], castle: [7, 10, true], alarm: [who, 7], won: [3, 10], wonTie: [who, 3, 10], gone: [who, 3, 10], chron: [who, 3, 10], stand: [3, 7, 10], own: [7, 10] };
  for (const [k, args] of Object.entries(said)) {
    const [en, ja] = LANGS.map(l => on(l, g, () => numbers(G.TEXT[l].war.sci[k](...args)))); assert.ok(en.length > 0, k);
    for (const n of new Set(en)) assert.ok(ja.filter(x => x === n).length >= en.filter(x => x === n).length, `${k}: ${n} — en ${en} · ja ${ja}`);
  }
  assert.deepEqual(LANGS.map(l => on(l, g, () => G.TEXT[l].war.sci.stand(3, 7, 10))), ['Science: 3/3 techs, castle held 7/10 turns', '科学：技術 3/3、城を 7/10 ターン守った']);
  // … and no other sentence of that table takes a count: a new one has to be named here
  assert.deepEqual(LANGS.map(l => Object.entries(G.TEXT[l].war.sci).filter(([k, v]) => typeof v === 'function' && !said[k]).map(([k]) => k)), [['nextLost', 'alarmShow'], ['nextLost', 'alarmShow']]);
});

test('whose castle it is, in Japanese: 「自分の」 is never said beside another nation\'s name, where it reads as that nation\'s own', async () => {
  const g = (await quick()).g(), who = 'シンダー', at = g.posted + 60, late = on('ja', g, () => G.TEXT.ja.sciSay), card = G.TEXT.ja.war.sci;
  const say = (t, k, ...args) => on('ja', g, () => t[k](...args));
  // the player's castle in another nation's hands, and armies on their way to it: the player's is 「あなたの」
  for (const s of [say(card, 'nextLost', who), say(card, 'lost', who, 10), say(late, 'ownLost', who, 10), say(card, 'next', [400, 1_100], false), say(card, 'next', [400, 1_100], true)]) assert.match(s, /あなたの旗の城/);
  // what another nation does with its own: 「自国の」
  for (const s of [say(card, 'ruleRoom', 3, 10), say(card, 'gone', who, 3, 10), say(card, 'chron', who, 3, 10), say(late, 'near', who, 2, 3, 10), say(late, 'rival', who, at), say(late, 'tookBack', who), say(late, 'gone', who, 10, false, false)]) assert.match(s, /自国の旗の城/);
  // … and no sentence of the two tables that names somebody else has 「自分の」 in it — but for the shared win, whose subject is the player's nation
  const named = [], args = [who, 3, 10, 7];
  for (const [t, keep] of [[card, ['wonTie']], [late, []]]) for (const [k, f] of Object.entries(t)) {
    if (typeof f !== 'function' || keep.includes(k) || !['who', 'n'].includes(String(f).match(/^\(?(\w+)/)?.[1])) continue; let s = ''; try { s = String(say(t, k, ...args)); } catch { continue; }
    if (s.includes(who)) { named.push(k); assert.doesNotMatch(s, /自分の/, k); }
  }
  assert.ok(named.length >= 12, String(named));
  // the row of the player's own castle while it is held: it counts for no path of castles, and that is all it says (science counts exactly it)
  const row = l => plain(on(l, g, () => G.castleRows(G.cardModel(g), G.TEXT[l])).match(/<li class="[^"]*" data-castle="0">[\s\S]*?<\/li>/)[0]);
  assert.ok(row('en').includes('your nation’s (not counted for the castle path)'), row('en')); assert.ok(row('ja').includes('自分の国の城（旗の城の道では数えません）'), row('ja'));
});

test('「あと7ターン」 and 「残り55ターン」 stay in one piece on a narrow line: a span round it in every line of the card, the text and the attributes as they are', async () => {
  assert.equal(G.keepTurns('<p title="あと7ターン">城まで、あと7ターン。あと約1,234ターン</p><b>あと 3 ターン</b>'), '<p title="あと7ターン">城まで、<span class="dg-keep">あと7ターン</span>。<span class="dg-keep">あと約1,234ターン</span></p><b><span class="dg-keep">あと 3 ターン</span></b>');
  assert.equal(G.keepTurns('<p>練習戦 · 残り55ターン</p><p>残り 5 ターン：いまから</p>'), '<p>練習戦 · <span class="dg-keep">残り55ターン</span></p><p><span class="dg-keep">残り 5 ターン</span>：いまから</p>');
  for (const s of ['<p>あとで見る</p>', '<p>残り3つ</p>', '<p>7ターン守る</p>', '<p>7 turns left</p>', '']) assert.equal(G.keepTurns(s), s);
  // the headline of the player's own announcement, and (laid over the record) the red strip of a rival's
  const w = await quick(); await w.research(g => g.science.announced.some(x => x.nation === 0)); w.turn();
  const g = w.g(), a = w.row(0), row = { ...g, castles: g.castles.map(c => (c.nation === 5 ? { ...c, holder: 5 } : c)), science: { ...g.science, announced: [{ ...a, nation: 5 }] } };
  assert.match(card('ja', g), /練習戦：他の5カ国はすべてAI · <span class="dg-keep">残り\d+ターン<\/span>/, 'the first line of the card, on every screen of the war');
  assert.match(head('ja', g), /data-dg-hold="\d+">城を守る：<span class="dg-keep">あと\d+ターン<\/span><\/span>/);
  assert.match(card('ja', row), /data-dg-sci-alarm="5"><span>フィヨルダルが科学で勝つまで、<span class="dg-keep">あと\d+ターン<\/span><\/span>/);
  assert.ok(!/dg-keep/.test(card('en', g) + card('en', row)));
  assert.match(CSS, /^#demo-goal\{overflow-anchor:none\}$/m, 'and the card does not creep while its lines change'); assert.match(CSS, /#demo-goal \.dg-keep\{white-space:nowrap\}/); assert.match(CSS, /#demo-goal :is\(\.dg-sci-alarm>span,header \.dg-hold,\.dg-war \.wf-lv\)\{word-break:keep-all;overflow-wrap:anywhere\}/);
});

test('Ember\'s "from turn 30 on" stays on the card once science is begun, until the announcement; nobody else has the line', async () => {
  const row = (g, l) => [...card(l, g).matchAll(/data-dg-best="([^"]*)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]), says = { en: 'From turn 30 on, keep all your troops in your own flag castle.', ja: 'ターン 30 からは、全部の兵で自分の旗の城を守ります。' };
  const make = async nation => { const w = await world(true, { nation }); w.until(g => g.science.village > 0); return w; }, w = await make(4), whole = row(w.g(), 'ja');
  assert.equal(whole.length, 1); assert.ok(whole[0][0] === 'start' && whole[0][1].includes(says.ja), 'nothing begun: the whole advice, the guard in it');
  await w.give(); const g = w.g(); assert.ok(g.science.known[4] === 0 && g.science.techs.some(t => t.pledged > 0), 'the premise: the first contribution, no tech yet'); for (const l of LANGS) assert.deepEqual(row(g, l), [['guard', says[l]]]);
  // laid over that record: with techs too; the announcement, the last turn for one, the castle lost, the end, a room: gone
  const c = g.castles.find(x => x.nation === 4), as = x => ({ ...g, ...x }), sc = x => ({ science: { ...g.science, ...x } }), ann = { nation: 4, at: g.turn, from: g.turn, held: 0, hold: HOLD, winAt: g.turn + HOLD }, T = n => ({ turn: g.posted + n, war: { ...g.war, left: 75 - n, T: n } });
  const two = sc({ known: g.science.known.map((k, n) => (n === 4 ? 2 : k)) }); for (const x of [two, T(30), T(65)]) assert.deepEqual(row(as(x), 'ja'), [['guard', says.ja]]);
  // … also when the techs are learned one after the other and nothing is given to the next one yet
  assert.deepEqual(row(as(sc({ known: g.science.known.map((k, n) => (n === 4 ? 1 : k)), techs: g.science.techs.map((t, k) => ({ ...t, known: k === 0, pledged: 0 })) })), 'ja'), [['guard', says.ja]]);
  for (const x of [sc({ known: two.science.known, announced: [ann] }), T(66), { castles: g.castles.map(y => (y === c ? { ...y, holder: 2 } : y)) }, { result: { state: 'lost', bell: g.turn, nations: [1], paths: [{ path: 'science', nations: [1] }] } }]) assert.deepEqual(row(as(x), 'ja').filter(r => r[0] === 'guard'), []);
  globalThis.__wyllsOnlineSeat = 4; assert.deepEqual(row(g, 'ja'), []); delete globalThis.__wyllsOnlineSeat;
  // another path begun and no science: not science's advice. And another nation's card has no such line
  const other = sc({ techs: g.science.techs.map(t => ({ ...t, pledged: 0 })) }); assert.deepEqual(row(as({ ...other, economy: { ...g.economy, sites: g.economy.sites.map(s => (s.nation === 4 ? { ...s, share: 0.2 } : s)) } }), 'ja'), []);
  const a = await make(0); await a.give(); assert.ok(a.g().science.techs.some(t => t.pledged > 0)); assert.deepEqual(row(a.g(), 'ja'), []);
});

test('whose guard is not idle (guardPost): the own flag castle, held, once the next tech announces in time or the announcement stands; the page is told', async () => {
  const w = await quick(), seat = N.seatOf(w.g(), 0), post = (x = {}) => on('en', { ...w.g(), ...x }, () => G.guardPost({ ...w.g(), ...x }));
  const known = n => ({ science: { ...w.g().science, known: w.g().science.known.map((k, i) => (i === 0 ? n : k)), announced: [] } }), held = by => ({ castles: w.g().castles.map(c => (c.nation === 0 ? { ...c, holder: by } : c)) }), at = T => ({ turn: w.g().posted + T, war: { ...w.g().war, left: 75 - T, T } });
  assert.deepEqual([0, 1, 2].map(n => post(known(n))), [null, null, seat]);
  assert.deepEqual([post({ ...known(2), ...held(3) }), post({ ...known(2), result: { state: 'lost', bell: 1, nations: [4], paths: [] } }), G.guardPost(null)], [null, null, null], 'another nation has it; the war is over; no record');
  // an announcement on turn 65 is the last that leaves ten turns
  assert.deepEqual([65, 66].map(T => post({ ...known(2), ...at(T) })), [seat, null]);
  // the older demo wins with the third tech itself: no castle decides it
  const old = await world(false); old.until(g => g.turn > 0 && !!g.science); const g1 = old.g(); assert.equal(G.guardPost({ ...g1, science: { ...g1.science, known: g1.science.known.map(() => 2) } }), null);
  // announced: until the end, also when the war is over first (the turns held count in the final ranking); lost: nobody guards it
  await w.research(g => g.science.announced.some(x => x.nation === 0)); w.turn(); assert.deepEqual([post(), post(at(74)), post(held(3))], [seat, seat, null]);
  // on the page: the goal card tells it, turn by turn
  const FS = { ui: {}, holdings: [], sample: { demo: {} }, provinces: new Map() }; setLang('en'); setTurnTerms(true); const p = await page(w.live, FS);
  try { assert.deepEqual(FS.demoGuard, seat); w.stand(0, 3, 9_000); await p.look(); assert.equal(FS.demoGuard, null); } finally { p.done(); }
});

test('Ember\'s guard is not idle while the card tells it to keep all its troops in its own castle: the very condition of that sentence, from the turn the sentence names', async () => {
  const make = async nation => { const w = await world({ science: { cost: 5 }, persona: { marchFrom: 99 } }, { nation }); w.stand(1, 2, 25_000); w.until(g => g.science.village > 0); return w; }, w = await make(4), bare = w.g(), seat = N.seatOf(bare, 4);
  const says = { en: /from turn (\d+) on,? keep all your troops in your own flag castle/i, ja: /ターン (\d+) からは、全部の兵で自分の旗の城を守ります/ }, told = (x, l) => says[l].exec(plain(card(l, x)))?.[1] ?? null, post = x => on('en', x, () => G.guardPost(x));
  const over = (g, T, holder) => ({ ...g, turn: g.posted + T, war: { ...g.war, left: 75 - T, T }, castles: g.castles.map(c => (c.nation === g.player ? { ...c, holder } : c)) });
  const sc = (known, pledged = 0) => ({ ...bare, science: { ...bare.science, known: bare.science.known.map((k, n) => (n === 4 ? known : k)), techs: bare.science.techs.map((t, k) => ({ ...t, known: k < known, pledged: k === known ? pledged : 0 })) } });
  const work = g => ({ ...g, economy: { ...g.economy, sites: g.economy.sites.map(x => (x.nation === 4 ? { ...x, share: 0.2 } : x)) } });
  const states = { 'nothing begun': sc(0), 'the first contribution': sc(0, 2), 'one tech': sc(1), 'one tech and more given': sc(1, 2), 'one tech and the great work': work(sc(1)), 'two techs': sc(2), 'the great work alone': work(sc(0)) };
  const seen = {}; for (const [k, g] of Object.entries(states)) for (const T of [1, 29, 30, 33, 46, 65, 66, 74]) for (const holder of [4, 2, null]) {
    const x = over(g, T, holder), said = LANGS.map(l => told(x, l)), at = `${k}, turn ${T}, the castle ${holder}'s`; assert.equal(said[0], said[1], at);
    // two techs: the next one announces, from the first turn on; else while the sentence stands, from the turn it names; never in vain
    const want = holder === 4 && T <= 65 && (k === 'two techs' || (said[0] !== null && T >= Number(said[0])));
    assert.deepEqual(post(x), want ? seat : null, at); (seen[k] ??= []).push(...(want ? [T] : []));
  }
  // … as it was found: turns 30 to 46 with one tech; and who goes another way is told nothing and keeps the button
  const all = [30, 33, 46, 65]; assert.deepEqual(seen, { 'nothing begun': all, 'the first contribution': all, 'one tech': all, 'one tech and more given': all, 'one tech and the great work': all, 'two techs': [1, 29, ...all], 'the great work alone': [] });
  // not another nation, not in a room, not before the words are on the page, not in the older demo
  const a = (await make(0)).g(), one = over(sc(1), 33, 4); assert.equal(post(over({ ...a, science: { ...a.science, known: a.science.known.map((k, n) => (n === 0 ? 1 : k)) } }, 33, 0)), null);
  globalThis.__wyllsOnlineSeat = 4; assert.equal(post(one), null); delete globalThis.__wyllsOnlineSeat; assert.deepEqual(post(one), seat);
  const { holdBells, ...rules } = one.science.rules; assert.ok(holdBells > 0); assert.equal(post({ ...one, science: { ...one.science, rules } }), null);
  // … nor before Join: the card gives no advice yet (the nation picker does), and there is nobody's guard
  const before = { ...one, posted: null }; assert.deepEqual(LANGS.map(l => [told(one, l), told(before, l), /dg-best/.test(card(l, before))]), LANGS.map(() => ['30', null, false])); assert.equal(post(before), null);
  // on the page, turn by turn: the same castle is told to the to-do list, the waiting panel, the guide and the golden button
  await w.research(g => g.science.known[4] === 1); w.until(g => g.turn - g.posted === 29); assert.deepEqual([w.g().result, w.g().science.known[4], w.holder(4)], [null, 1, 4], 'the premise');
  const FS = { ui: {}, holdings: [], sample: { demo: {} }, provinces: new Map() }; setLang('en'); setTurnTerms(true); const p = await page(w.live, FS);
  try { assert.equal(FS.demoGuard, null, 'turn 29'); w.turn(); await p.look(); assert.deepEqual(FS.demoGuard, seat, 'turn 30'); assert.ok(says.en.test(plain(p.html()))); } finally { p.done(); }
});

test('a phone shows one line: the first letters of each notice carry the news', async () => {
  const w = await world(true, { seed: 10 }), seen = {};
  w.until(g => { for (const l of LANGS) if (w.prev) for (const x of alerts(l, w.prev, structuredClone(g))) if (/^sci/.test(x.kind)) (seen[x.kind] ??= {})[l] ??= x; return !!g.result; }, 80);
  assert.deepEqual(Object.keys(seen).sort(), ['sciNear', 'sciRival']);
  const first = (l, s) => s.slice(0, l === 'en' ? 36 : 18);
  assert.equal(first('en', seen.sciNear.en.words), 'Warning: Ember knows 2 of 3 techs. W'); assert.equal(first('ja', seen.sciNear.ja.words), '警告：エンバーが技術を2つ覚えました'.slice(0, 18));
  assert.equal(first('en', seen.sciRival.en.words), 'Ember wins by science on turn 68 if '); assert.equal(first('ja', seen.sciRival.ja.words), 'エンバーが科学を発表：ターン 68 ');
  // … and it is a warning that leads to the castle
  assert.ok(G.WARNING(seen.sciRival.en.a) && seen.sciRival.en.castle && G.RIVAL_RACES.has('sciRival') && G.ASKS.has('sciRival'));
});

// ------------------------------------------------------------------ a rival

test('a rival\'s announcement: who, on which turn, the castle that stops it and the button to it; while the player holds that castle it cannot win', async () => {
  const w = await world(true, { seed: 10 }), before = []; w.until(g => { if ([24, 41, 57].includes(g.turn - g.posted)) before.push(structuredClone(g)); return g.science.announced.length > 0; });
  let g = w.g(); const a = w.row(4), c = g.castles.find(x => x.nation === 4), T = b => b - g.posted;
  assert.equal(T(a.at), 58, 'the premise: Ember, on turn 58');
  assert.deepEqual(told('en', w, 'sciRival'), ["Ember wins by science on turn 68 if it holds its own flag castle until then. Take Ember's flag castle to stop it."]); assert.deepEqual(told('ja', w, 'sciRival'), ['エンバーが科学を発表：ターン 68 まで自国の旗の城を守ると、エンバーの勝ちです。止めるには、エンバーの旗の城を取ります。']);
  const row = l => card(l, g).match(/<p class="dg-race dg-sci-alarm" data-dg-sci-alarm="4"[\s\S]*?<\/p>/)[0];
  // (seen on a phone 2026-12-30: "Ember wins by science in 10 turns …" and no button — a folded card cuts a race line off at its edge. The words are a part of their own that takes a second line)
  assert.match(row('en'), /data-dg-sci-alarm="4"><span>[^<]+<\/span> <button /); assert.match(CSS, /\.dg-race(\.dg-sci-alarm){3}\{display:flex;[^}]*white-space:normal/); assert.match(CSS, /\.dg-sci-alarm button\{flex:none;/);
  assert.match(plain(row('en')), /^Ember wins by science in 10 turns Its castle$/); assert.match(plain(row('ja')), /^エンバーが科学で勝つまで、あと10ターン その城へ$/);
  assert.match(row('en'), new RegExp(`<button[^>]*data-act="goto-pin"[^>]*data-p="${c.p}"[^>]*data-q="${c.q}"[^>]*data-tile="${c.tile}"`));
  assert.ok(marked(sci('en', g), 'data-dg-sci-rival')[0].startsWith('Ember wins by science on turn 68 if it holds its own flag castle until then.'));
  // (laid over the record: the other science nation announces too, two turns after it or two before) a line for each, who wins first on top
  const both = d => ({ ...g, castles: g.castles.map(x => (x.nation === 1 ? { ...x, holder: 1 } : x)), science: { ...g.science, announced: [...g.science.announced, { ...a, nation: 1, at: a.at + d, from: a.from + d, held: 0, winAt: a.winAt + d }] } }), rows = (l, d) => marked(card(l, both(d)).replace(/<button[\s\S]*?<\/button>/g, ''), 'data-dg-sci-alarm');
  assert.deepEqual([rows('en', 2), rows('en', -2)], [['Ember wins by science in 10 turns', 'Borealis wins by science in 12 turns'], ['Borealis wins by science in 8 turns', 'Ember wins by science in 10 turns']]);
  assert.deepEqual(rows('ja', 2), ['エンバーが科学で勝つまで、あと10ターン', 'ボレアリスが科学で勝つまで、あと12ターン']);
  // the war's banner, strip and map mark: on its castle, with the turns
  const st = V.livingStages(g, V.livingStages(w.prev, null)), ev = V.warEvents(w.prev, g, V.livingStages(w.prev, null), st).find(e => e.path === 'science' && e.nation === 4);
  assert.deepEqual([V.bannerWords(ev, { name, l: 'en' }), V.bannerWords(ev, { name, l: 'ja' })].map(b => [b.title, b.sub, b.tone]), [['Ember wins by science in 10 turns', 'Take its flag castle to stop it', 'check'], ['Emberが科学で勝利まであと10ターン', '止めるには、その国の旗の城を取ります', 'check']]);
  const r = V.threatRows(g).find(x => x.path === 'science'); assert.deepEqual([r.nation, r.level, r.left, r.late], [4, 'check', 10, false]);
  const seat = V.seatPoints(g)[4], mark = M.threatObjects(g, st, V.threatsNow(g)).find(o => o.path === 'science' && o.nation === 4); assert.deepEqual([mark.x, mark.y, mark.left], [seat.x, seat.y, 10]);
  // (the path art has put its library on a tile: the mark stands there until it announces, then on the castle that everything hangs on)
  const near = structuredClone(w.prev), lib = { p: c.p + 1, q: c.q, tile: 5, id: 'library_4' }, at = (x, s) => M.threatObjects(x, s, V.threatsNow(x)).find(o => o.path === 'science' && o.nation === 4);
  try { setPathLayer('test', [lib]); const was = at(near, V.livingStages(near, null)), now = at(g, st); assert.equal(was.level, 'near'); assert.notDeepEqual([was.x, was.y], [seat.x, seat.y], 'at its library'); assert.deepEqual([now.x, now.y], [seat.x, seat.y], 'at its castle'); } finally { setPathLayer('test', []); }
  // before it the race ranks this nation by the turn it can win at the soonest: the hold counted in, and that is the turn it came to
  const race = x => on('en', x, () => G.pathsOf(x, 4)).find(p => p.path === 'science'); assert.deepEqual(before.map(x => race(x).left ?? race(x).soon), before.map(x => a.winAt - x.turn)); assert.equal(before.length, 3);
  // the notice among others: before a nation that is one castle short; after it, and without what the player could do, once it cannot win any more; and it asks nothing the player cannot do
  const x = alerts('en', w.prev, g).find(y => y.kind === 'sciRival').a, two = { key: 'near:3:1', kind: 'near', nation: 3, k: 2, need: 3, left: null, bell: g.turn, castle: null }, lost = { ...x, past: true, out: true };
  const none = { hosts: 0, ready: false, restTurn: null, reserve: 0, troops: null, own: { sci: { k: 3, need: 3, held: 4, hold: 10 }, eco: null } }, words = (list, can) => on('en', g, () => G.alertsNotice(list, can));
  assert.deepEqual([words([two, x]).demoGoal, words([lost, two]).demoGoal, words([two, { ...x, kind: 'sciAgain' }]).demoGoal], ['sciRival+near', 'near+sciRival', 'sciAgain+near']);
  assert.match(words([x], { hosts: 1, ready: true }).words.en, /Take Ember's flag castle to stop it\.$/); assert.ok(!/Take Ember's flag castle/.test(words([x], none).words.en)); assert.match(words([x], none).words.en, /Your own race goes on: science: castle held 4\/10 turns\.$/); assert.ok(!/Your own race/.test(words([lost], none).words.en));
  // the chronicle: the tech, then what it means
  const said = pathEvents(w.prev, g).filter(e => e.words.en.startsWith('Ember')).map(e => [e.words.en, e.words.ja]); assert.deepEqual(said.at(-1), ['Ember announced its science', 'エンバーが科学を発表した']); assert.deepEqual(pathEvents(g, g), []);
  // the player takes that castle: the count is gone, and it cannot win while the player stays
  w.turn(); w.stand(4, 0, 9_000); g = w.g();
  assert.match(told('en', w, 'captured')[0], /While you hold it, Ember cannot win by science\.$/); assert.match(told('ja', w, 'captured')[0], /あなたが持っているあいだ、エンバーは科学で勝てません。$/);
  assert.deepEqual(marked(card('en', g), 'data-dg-sci-alarm'), []); assert.match(marked(sci('en', g), 'data-dg-sci-rival')[0], /You hold its flag castle: while you do, Ember cannot win by science\./);
  assert.equal(V.threatRows(g).find(x => x.path === 'science')?.level, 'near', 'near a win, not about to win'); assert.equal(V.livingStages(g, st).level.science[4], 'near', 'the map takes the mark back too');
  assert.equal(M.threatObjects(g, V.livingStages(g, st), V.threatsNow(g)).find(o => o.path === 'science' && o.nation === 4).prog, 'held 0/10', 'and says how long it has held, not "3/3"');
  // (the page: the place of a science mark is decided in one function, also for the checks and the stills; a banner's longer title breaks in the middle)
  // (a badge longer than its row — "Borealis held 9/10 · may win in the final ranking" on a phone — takes a second line inside the card)
  const hud = readFileSync(new URL('../demo/src/warvisuals-hud.mjs', import.meta.url), 'utf8'), lv = hud.match(/#demo-goal \.dg-war \.wf-lv\{[^}]*\}/)?.[0] ?? ''; assert.match(lv, /max-width:100%;box-sizing:border-box;/); assert.doesNotMatch(lv, /nowrap/);
  assert.match(hud, /where: \(axis, n\) => \{\n[^\n]*\n\s*if \(axis === 'science'\) \{ const lib = sciPoint\(g, n, seatPoints\(g\)\[n\]\);/); assert.match(hud, /#war-news \.wn-title\{font-size:18px;font-weight:800;text-wrap:balance\}/);
});

test('a partner one tech short of its announcement: the warning says that the alliance, or the truce, ends with it', async () => {
  const w = await world(true, { seed: 10 }); w.until(g => !!w.prev && g.science.known[4] === 2); const g = w.g(); assert.deepEqual([w.prev.science.known[4], g.science.announced], [1, []], 'the premise');
  const near = (l, ...pacts) => alerts(l, w.prev, { ...g, pact: { ...g.pact, pacts: pacts.map(([a, b, kind], id) => ({ id, a, b, kind, from: g.turn - 3, end: g.turn + 9, left: 9 })) } }).filter(x => x.kind === 'sciNear').map(x => x.words);
  const bare = { en: 'Warning: Ember knows 2 of 3 techs. With the next one it announces its science, and then wins by holding its own flag castle for 10 turns.', ja: '警告：エンバーが技術を2つ覚えました。3つ目で発表になり、そこから自国の旗の城を10ターン守るとエンバーの勝ちです。' };
  for (const l of LANGS) assert.deepEqual([near(l), near(l, [1, 4, 'ally'], [0, 3, 'ally'], [4, 5, 'truce'])], [[bare[l]], [bare[l]]], 'no pact with it, or only others have one');
  for (const [a, b] of [[0, 4], [4, 0]]) {
    assert.deepEqual([near('en', [1, 2, 'truce'], [a, b, 'ally']), near('ja', [a, b, 'ally'])], [[`${bare.en} Once it announces, your alliance with it ends.`], [`${bare.ja}発表すると、あなたとの同盟は終わります。`]]);
    assert.deepEqual([near('en', [a, b, 'truce']), near('ja', [a, b, 'truce'])], [[`${bare.en} Once it announces, your truce with it ends.`], [`${bare.ja}発表すると、あなたとの停戦は終わります。`]]);
  }
});

test('another nation takes the announced castle, and its nation takes it back: each said once, with what it means now', async () => {
  const w = await world({ persona: { marchFrom: 99 } }, { seed: 10 }); w.until(g => g.science.announced.some(x => x.nation === 4)); w.turn();
  w.stand(4, 2, 9_000); let g = w.g();
  assert.deepEqual(told('en', w, 'sciStop'), ['Ember lost its flag castle, and its count towards winning by science is gone. If it takes the castle back, its 10 turns start again.']); assert.deepEqual(told('ja', w, 'sciStop'), ['エンバーが自国の旗の城を失い、科学のために守ったターンは 0 に戻りました。取り返すと、また 1 ターン目から数えます。']);
  assert.ok(!G.WARNING(alerts('en', w.prev, g).find(x => x.kind === 'sciStop').a), 'good news is no warning');
  w.turn(); w.stand(4, 4, 25_000); g = w.g(); const T = w.row(4).winAt - g.posted;
  assert.deepEqual(told('en', w, 'sciAgain'), [`Ember took its flag castle back: it wins by science on turn ${T} if it holds it until then. Take Ember's flag castle to stop it.`]); assert.deepEqual(told('ja', w, 'sciAgain'), [`エンバーが旗の城を取り返しました：ターン ${T} まで守ると、科学でエンバーの勝ちです。止めるには、エンバーの旗の城を取ります。`]);
});

test('announced while another nation holds the castle, and a castle lost and taken back between two looks at the world: each said as it is', async () => {
  // a rival's: Cinder holds Ember's castle all along
  const r = await quick(); r.until(g => g.science.announced.some(x => x.nation === 4)); assert.deepEqual([r.row(4).from, r.holder(4)], [null, 2], 'the premise');
  assert.deepEqual(told('en', r, 'sciRival'), ['Ember announced its science. Cinder holds its flag castle, so no turns count for it now.']); assert.deepEqual(told('ja', r, 'sciRival'), ['エンバーが科学を発表しました。その旗の城はシンダーが持っているので、いまは数えていません。']);
  // the player's own: Dunmar takes the castle before the third tech is learned
  const w = await quick(); await w.research(g => g.science.known[0] === 2); w.stand(0, 3, 2_000); await w.research(g => g.science.announced.some(x => x.nation === 0));
  assert.deepEqual(told('en', w, 'sciOwn'), ['You have announced your science, but Dunmar holds your flag castle: take it back and hold it for 10 turns, and you win. From the next turn on you have no alliances or truces.']);
  assert.deepEqual(told('ja', w, 'sciOwn'), ['勝ちの発表です。ただ、あなたの旗の城はダンマールが持っています。取り返して10ターン守ると勝ちです。次のターンからは同盟も停戦もありません。']);
  // a page that looked away while the castle was lost and taken back: no castle changed hands for it, but the count is a new one
  w.stand(0, 0, 5_000); const was = w.g(); w.stand(0, 3, 12_000); w.stand(0, 0, 28_000); const g = w.g(), T = w.row(0).winAt - g.posted; assert.ok(w.row(0).from > was.science.announced.find(x => x.nation === 0).from, 'the premise');
  const own = l => alerts(l, was, g).filter(x => x.kind === 'sciOwn').map(x => x.words);
  assert.deepEqual(own('en'), [`Your flag castle was lost and taken back, so your count starts again: hold it until turn ${T} and you win.`]); assert.deepEqual(own('ja'), [`あなたの旗の城は一度取られ、取り返しました。また 1 ターン目から数えます。ターン ${T} まで守ると勝ちです。`]);
});

test('no time for ten turns: nothing says it wins; out of reach is said only when the ranking cannot name it either', async () => {
  // (seed 6: Ember announces on turn 62 and loses its castle on 73, Borealis on turn 66 — its hold would end on 76, and at the end it stands at 9 of 10)
  const w = await world(true, { seed: 6 }), seen = { open: 0, out: 0, after: 0 };
  w.until(g0 => {
    const g = structuredClone(g0), end = g.posted + 75;
    if (g.result || !g.science.announced.length) return !!g.result;
    for (const a of g.science.announced) {
      const past = (a.winAt ?? g.turn + HOLD) > end, line = l => marked(sci(l, g), 'data-dg-sci-rival').find(x => x.startsWith(on(l, g, () => (l === 'en' ? NAMES[a.nation] : ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'][a.nation]))));
      if (!past) continue;
      const out = outOfReach(g, a.nation, 'science'); seen[out ? 'out' : 'open']++;
      assert.ok(!/wins by science on turn|the result comes/.test(line('en')) && !/の勝ちです|結果が出ます/.test(line('ja')), `T${g.turn - g.posted}: ${line('en')} | ${line('ja')}`);
      assert.equal(/It cannot win this way\./.test(line('en')), out); assert.equal(/この道では勝てません/.test(line('ja')), out);
      assert.ok(!marked(card('en', g), `data-dg-sci-alarm="${a.nation}"`).length, 'no alarm for it');
      on('en', g, () => { const r = V.threatRows(g).find(x => x.path === 'science' && x.nation === a.nation); if (r) { assert.equal(r.late, true, `T${g.turn - g.posted}`); assert.ok(!/about to win/.test(M.stripBadge(r, { name, l: 'en' })), M.stripBadge(r, { name, l: 'en' })); } });
      // (the war is over, its result not there yet: the record counts on, the page does not)
      if (g.turn > end && a.held === HOLD) { seen.after++; assert.match(on('en', g, () => G.castleRows(G.cardModel(g), G.TEXT.en)), /science 9\/10 turns/); }
    }
    return false;
  }, 80);
  assert.ok(Object.values(seen).every(k => k > 0), JSON.stringify(seen));
  // time up: the ranking's words count the turns held
  const g = w.g(); assert.match(on('en', g, () => plain(G.standingsHtml(G.standingsModel(G.frozenRecord(g, G.endCastles(g, w.prev), w.prev.science)), G.TEXT.en))), /Borealis ?Science: 3\/3 techs, castle held 9\/10 turns/);
});

// ------------------------------------------------------------------ the next-step button

/** What the seat can order: only marches, by the hosts `ids` (the first is the strongest). */
const advice = (g, ids, ok = ids) => ({ turn: g.turn, left: 9, builds: [], queue: { free: false, turns: 3 }, train: { ok: false, n: 0, turns: 4, why: 'stores', res: 0 }, muster: { ok: false, n: 0 }, march: ok.length ? { ok: true, host: ok[0], turns: 0, why: null, hosts: ids.length } : { ok: false, host: ids[0], turns: 5, why: 'stamina', hosts: ids.length }, hosts: Object.fromEntries(ids.map(id => [id, ok.includes(id) ? { ok: true, turns: 0, why: null } : { ok: false, turns: 5, why: 'stamina' }])) });
const row = (id, at, troops) => ({ id, ...at, unit: 0, troops });
const steps = (g, page) => on('en', g, () => N.nextSteps(g, { joined: true, name, items: [], ...page }));
const VILLAGE = { p: 9, q: 9, tile: 3 };

test('the button, announced: guard the castle with a host that is there in time, never with one that guards it; lost, take it back', async () => {
  const w = await quick(); await w.research(g => g.science.announced.some(x => x.nation === 0)); w.turn();
  let g = w.g(); const a = w.row(0), seat = N.seatOf(g, 0), left = a.winAt - g.turn, home = row('7', VILLAGE, 300), there = row('8', seat, 500), near = () => g.turn + 3;
  const words = { en: `Guard your flag castle (${left} turns left)`, ja: `旗の城を守る（あと${left}ターン）` };
  // a host at home: its march to the castle, unsent
  let xs = steps(g, { advice: advice(g, ['7']), hosts: [home], atCastle: [], arrive: near });
  assert.deepEqual([xs[0].id, xs[0].kind, xs[0].label, xs[0].open], ['guard:held', 'urgent', words, { do: 'act', act: 'compose', data: { host: '7', stay: 'map' }, dest: seat }]);
  assert.ok(N.OPENERS.includes('compose') && N.OPENERS.includes('dest-quick') && !N.OPENERS.includes('march-send'));
  // it would come too late, no march reaches the castle, or the page cannot tell yet: not named; on the turn of the win itself it still counts
  for (const [turn, yes] of [[a.winAt - 1, true], [a.winAt, false], [Infinity, false], [null, false]]) assert.equal(steps(g, { advice: advice(g, ['7']), hosts: [home], atCastle: [], arrive: () => turn })[0].id === 'guard:held', yes, String(turn));
  // the only host stands in the castle: no step sends it away — not "1 host ready", not the guide's march —, and the button says what it does there
  const items = [{ kind: 'idle', short: '1 host ready' }], guide = { act: 'compose', data: { host: '8', stay: 'map' }, short: 'March' };
  xs = steps(g, { advice: advice(g, ['8']), hosts: [there], atCastle: ['8'], arrive: near, items, guide });
  assert.ok(!xs.some(s => s.open.data?.host === '8' || s.kind === 'guide' || s.sub === 'idle'), JSON.stringify(xs.map(s => s.id)));
  assert.equal(on('en', g, () => N.guideStoodDown(g, { joined: true, advice: advice(g, ['8']), atCastle: ['8'], guide })), true);
  assert.deepEqual([xs[0].id, xs[0].kind, xs[0].label, xs[0].target.camera], ['guard:watch', 'watch', words, seat]);
  // one there, one at home: the one at home goes, and "ready" speaks of it too
  xs = steps(g, { advice: advice(g, ['8', '7']), hosts: [there, home], atCastle: ['8'], arrive: near, items });
  assert.deepEqual([xs[0].open.data.host, xs.find(s => s.sub === 'idle').open.data.host], ['7', '7']);
  // … and without an announcement of the player's, a host in the castle is a host like any other — but for the turns when the next tech announces
  const before = { ...g, science: { ...g.science, announced: [] } }; assert.equal(steps(before, { advice: advice(before, ['8']), hosts: [], atCastle: [], items })[0].open.data.host, '8');
  xs = steps(before, { advice: advice(before, ['8']), hosts: [there], atCastle: ['8'], items, guide }); assert.ok(!xs.some(s => s.open.data?.host === '8' || s.kind === 'guide' || s.sub === 'guard'), JSON.stringify(xs.map(s => s.id)));
  xs = steps(before, { advice: advice(before, ['8', '7']), hosts: [there, home], atCastle: ['8'], items }); assert.equal(xs.find(s => s.sub === 'idle').open.data.host, '7');
  // the castle lost
  w.stand(0, 3, 9_000); g = w.g();
  xs = steps(g, { advice: advice(g, ['7']), hosts: [home], atCastle: [], arrive: near }); assert.deepEqual([xs[0].id, xs[0].label.en, xs[0].label.ja, xs[0].open.dest], ['guard:lost', 'Take your flag castle back', '旗の城を取り返す', seat]);
  // … with nobody who can march: what comes next, no promise
  assert.ok(!steps(g, { advice: advice(g, ['7'], []), hosts: [home], atCastle: [], arrive: near }).some(s => s.sub === 'guard'));
});

test('the button, announced and nobody to send: raise troops for the castle — after a loss, and while fewer stand in it than the largest army that comes —, and never "Put up a building" while it is held', async () => {
  const w = await quick(); await w.research(g => g.science.announced.some(x => x.nation === 0)); w.turn();
  const g = w.g(), a = w.row(0), seat = N.seatOf(g, 0), most = g.pact.siege[1], k = a.winAt - g.turn; w.stand(0, 3, 9_000); const lost = w.g(); assert.deepEqual([a.from === null, lost.science.announced[0].from], [false, null], 'the premise');
  // (a village with a free place and stores for 800 men, and no host: what the world itself says of such a one is laid over the test's own)
  const can = (x, o = {}) => ({ ...advice(x, []), march: { ok: false, host: null, turns: null, why: 'none', hosts: 0 }, train: { ok: true, n: 800, turns: 0, why: null, res: null }, builds: [{ item: 1, ok: true, turns: 0, why: null, res: null }], queue: { free: true, turns: 0 }, ...o });
  const ask = (x, o, page = {}) => steps(x, { advice: can(x, o), hosts: [], atCastle: [], arrive: () => x.turn + 3, home: VILLAGE, ...page }), first = (...args) => ask(...args)[0].id;
  const held = n => ({ en: `Guard your flag castle${n ? ` (${n} turn${n === 1 ? '' : 's'} left)` : ''}`, ja: `旗の城を守る${n ? `（あと${n}ターン）` : ''}` });
  // `other`: what the button says when there is nobody to raise, or no need. Held: how long still, before every to-do of the village; lost: the to-dos
  for (const [x, id, other, en, ja] of [[lost, 'guard:lost:troops', 'order:build', 'Raise troops to retake your castle', '兵を集めて旗の城を取り返す'], [g, 'guard:held:troops', 'guard:watch', `Get troops to your castle (${k} turns left)`, `兵を集めて旗の城を守る（あと${k}ターン）`]]) {
    const xs = ask(x); assert.deepEqual([xs[0].id, xs[0].kind, xs[0].label, xs[0].open], [id, 'urgent', { en, ja }, { do: 'act', act: 'next-army', data: { holding: 0 } }]);
    assert.ok(xs.some(s => s.id === 'order:build') && !xs.some(s => s.id === 'order:train') && !xs.some(s => s.id === 'guard:watch'), JSON.stringify(xs.map(s => s.id)));
    // men stand in the village already: the same step (its card forms them); nothing to pay them with: no such step
    assert.deepEqual([first(x, { train: can(x).muster, muster: { ok: true, n: 300, unit: 0 } }), first(x, { train: advice(x, []).train })], [id, other]);
    // being formed, or on its way there: waited for. A host on another road is no answer
    assert.deepEqual([first(x, { hosts: { 7: { ok: false, turns: 1, why: 'forming' } } }), first(x, {}, { coming: true }), first(x, { hosts: { 7: { ok: false, turns: 4, why: 'road' } } })], [other, other, id]);
    // no march reaches the castle from the village; what is not known yet counts as near
    assert.deepEqual([first(x, {}, { arrive: () => Infinity }), first(x, {}, { arrive: () => null }), first(x, {}, { arrive: null })], [other, id, id]);
  }
  // in time: formed on the next turn, then the march — for the hold before it ends, for a lost castle before the war does
  const at = left => { const x = structuredClone(g), y = x.science.announced[0]; y.from -= y.winAt - x.turn - left; y.winAt = x.turn + left; return x; }; assert.deepEqual([5, 4].map(n => first(at(n))), ['guard:held:troops', 'guard:watch']);
  const end = left => ({ ...lost, war: { ...lost.war, left, rules: { ...lost.war.rules, matchBells: lost.turn - lost.posted + left } } }); assert.deepEqual([5, 4].map(n => first(end(n))), ['guard:lost:troops', 'order:build']);
  // … then it says how long the castle is to be held, to the last turn, and the village's to-dos stand behind it (the count beside it tells of them)
  for (const n of [4, 1, 0]) { const xs = ask(at(n)); assert.deepEqual([xs[0].id, xs[0].kind, xs[0].label, xs[0].target.camera, xs[1].id], ['guard:watch', 'watch', held(n), seat, 'order:build']); assert.ok(N.moreOf(xs) > 0); }
  assert.equal(first(at(-1)), 'order:build', 'over: the result is on its way');
  // enough of them there: no more are asked for, and the guide waits behind it as well
  const guide = { act: 'village-build', data: {}, short: 'Build' }, there = (n, page) => first(g, { hosts: { 8: { ok: true, turns: 0, why: null } } }, { hosts: [row('8', seat, n)], atCastle: ['8'], ...page }); assert.deepEqual([there(most - 1), there(most), there(most, { guide })], ['guard:held:troops', 'guard:watch', 'guard:watch']);
  // (what the card says of the castle's troops is what counts: they may be the nation's and not this village's. Not read yet: the player's own hosts there)
  assert.deepEqual([most - 1, most, 0, null].map(n => first(g, { hosts: { 8: { ok: true, turns: 0, why: null } } }, { hosts: [row('8', seat, most)], atCastle: ['8'], there: n })), ['guard:held:troops', 'guard:watch', 'guard:held:troops', 'guard:watch']);
  // a march being written keeps its card; a host at home goes itself; without an announcement of the player's nothing of it is said
  assert.deepEqual(ask(g, { train: advice(g, []).train, hosts: { 7: { ok: true, turns: 0, why: null } } }, { hosts: [row('7', VILLAGE, 300)], arrive: () => Infinity, items: [{ kind: 'draft', short: 'Continue' }], draftHost: '7' }).slice(0, 2).map(s => s.sub), ['draft', 'guard']);
  assert.deepEqual(steps(lost, { advice: { ...can(lost), ...advice(lost, ['7']), train: can(lost).train }, hosts: [row('7', VILLAGE, 300)], atCastle: [], arrive: () => lost.turn + 3, home: VILLAGE }).filter(s => s.sub === 'guard' || s.id === 'order:train').map(s => s.id), ['guard:lost', 'order:train']);
  for (const x of [g, lost]) assert.ok(!ask({ ...x, science: { ...x.science, announced: [] } }).some(s => s.sub === 'guard'));
  // the hold has its own last turn: its steps stand as long as it lasts; the step after a loss goes behind the others in its turn, as every suggestion that is not followed
  const run = x => { const mem = {}, out = []; for (let t = 100; t < 108; t++) out.push(N.standDown(ask(x), mem, t)[0].id); return [...new Set(out)]; }; assert.deepEqual([run(g), run(at(4)), run(lost)], [['guard:held:troops'], ['guard:watch'], ['guard:lost:troops', 'order:build']]);
  // the world's own word on a village without a host (scripts/playtest's `opening-science`, world 5011: 800 men could be trained on every turn after the loss)
  const real = w.live.advice(adviceOf); assert.ok(real.train.ok || real.muster.ok, 'the premise'); assert.equal(steps(lost, { advice: { ...real, hosts: {} }, hosts: [], atCastle: [], home: VILLAGE })[0].id, 'guard:lost:troops');
});

test('the button, a rival announced: a march on its castle by the strongest host that is there in time; who comes first is first', async () => {
  const w = await world(true, { seed: 10 }); w.until(g => g.science.announced.length > 0); w.turn();
  const g = w.g(), a = w.row(4), seat = N.seatOf(g, 4), strong = row('7', VILLAGE, 900), weak = row('8', { ...VILLAGE, tile: 5 }, 300), far = h => (h.id === '7' ? a.winAt + 2 : a.winAt - 1);
  let xs = steps(g, { advice: advice(g, ['7', '8']), hosts: [strong, weak], arrive: far });
  assert.deepEqual([xs[0].id, xs[0].sub, xs[0].label.en, xs[0].label.ja, xs[0].open.data.host, xs[0].open.dest], ['threat:4:science', 'threat', 'Stop Ember: march on its castle', 'Emberを止める：旗の城へ進軍', '8', seat]);
  assert.equal(steps(g, { advice: advice(g, ['7', '8']), hosts: [strong, weak], arrive: () => g.turn + 3 })[0].open.data.host, '7');
  assert.ok(!steps(g, { advice: advice(g, ['7', '8']), hosts: [strong, weak], arrive: () => a.winAt }).some(s => s.sub === 'threat' && s.nation === 4), 'no turn left to write the order: not raised');
  // (laid over: the war ends one turn before its ten are up)
  const over = { ...g, war: { ...g.war, left: a.winAt - 1 - g.turn, rules: { ...g.war.rules, matchBells: a.winAt - 1 - g.posted } } }; assert.ok(!steps(over, { advice: advice(g, ['7', '8']), hosts: [strong, weak], arrive: () => g.turn + 3 }).some(s => s.id === 'threat:4:science'), 'it cannot win in time: no march to stop it');
  // the player has announced as well (laid over the record), and a third nation holds the marker: the win that comes first is answered first, on the same turn the rival's
  const marker = { p: g.exploration.marker.p, q: g.exploration.marker.q, tile: g.exploration.marker.tile }, keep = g.exploration.rules.holdBells;
  const both = (mine, held) => ({ ...g, castles: g.castles.map(c => (c.nation === 0 ? { ...c, holder: 0 } : c)), science: { ...g.science, known: [3, ...g.science.known.slice(1)], announced: [...g.science.announced, { nation: 0, at: g.turn, from: mine - HOLD, held: Math.max(0, g.turn - mine + HOLD), hold: HOLD, winAt: mine }] },
    exploration: { ...g.exploration, holder: 3, since: g.turn - held, held } });
  const order = x => steps(x, { advice: advice(x, ['7']), hosts: [strong], atCastle: [], arrive: () => x.turn + 3 }).filter(s => ['guard', 'threat'].includes(s.sub)).map(s => s.id);
  assert.deepEqual(order(both(a.winAt - 2, keep - 4)), ['threat:3:exploration', 'guard:held', 'threat:4:science']); assert.deepEqual(order(both(a.winAt, 0)), ['threat:4:science', 'guard:held']);
  xs = steps(both(a.winAt - 2, keep - 4), { advice: advice(g, ['7']), hosts: [strong], atCastle: [], arrive: () => g.turn + 3 }); assert.deepEqual([xs[0].label.en, xs[0].label.ja, xs[0].open.dest], ['Stop Dunmar: march on the marker', 'Dunmarを止める：未踏の印へ進軍', marker]);
  // … who has not announced answers the marker as before: with an ally, or not at all
  const other = { ...both(a.winAt, keep - 4), science: g.science }; assert.ok(!steps(other, { advice: advice(g, ['7']), hosts: [strong], arrive: () => g.turn + 3 }).some(s => s.id === 'threat:3:exploration' && s.open.act === 'compose'));
});

test('the turn a march arrives on is the march card\'s own: never sooner than the world\'s fastest way there; a place no march reaches, and what is not known yet, are told apart', async () => {
  const K = kernel(); let reached = 0;
  for (const nation of [0, 1, 4]) {
    const { live } = await world(true, { seed: 1, nation }), g = live.goal(), me = live.summary().me, season = live.herald('/h/season').body, home = { p: me.village[0], q: me.village[1], tile: me.tile };
    const { arrival } = createMarch({ live, K, rings: season.rings.map(r => ({ ring: r.d, seed: r.seed })), genesis: season.genesisTs, seat: nation, ways: createPaths({ live, seat: nation, posted: g.posted }) }), s = { turn: live.turn(), me: { marches: [] } };
    const FS = { kernel: K, season: { minLead: 2, maxLead: 72 }, clock: { genesisTs: season.genesisTs }, chain: { now: () => live.now(), rate: 50 }, nowBell: live.turn(), record: season, provinces: new Map(), holdings: [], citizen: { faction: nation } };
    let plans = 0; const at = arrivalsOf(FS, undefined), host = { ...home, unit: 0, id: '1', holding: null };
    for (const c of g.castles) {
      const world_ = arrival(home, c, 0, s), page = at(host, { p: c.p, q: c.q, tile: c.tile }); plans++;
      // (the card's planner keeps the program's limit of four provinces, which the fastest way may break: up to two turns longer)
      assert.ok(Number.isInteger(page) && page >= (world_ ?? 0) && page <= (world_ ?? Infinity) + 2, `${NAMES[nation]} → ${NAMES[c.nation]}: ${page} for ${world_}`); reached++;
    }
    assert.ok(plans === 6);
    // the page has no rules module yet: not known, asked for once, and answered from then on
    let loads = 0; const late = arrivalsOf({ ...FS, kernel: null }, { load: async () => { loads++; return K; } }), own = g.castles.find(c => c.nation === nation), to = { p: own.p, q: own.q, tile: own.tile };
    assert.deepEqual([late(host, to), late(host, to), loads], [null, null, 1]); await new Promise(r => setImmediate(r)); assert.equal(late(host, to), at(host, to));
  }
  assert.equal(reached, 18, 'every castle is one march away from every village tried');
  // no route: never; one plan a turn for a host and a place
  let asked = 0; const FS = { kernel: K, season: { minLead: 2, maxLead: 40 }, clock: { genesisTs: 0 }, chain: { now: () => 6_000, rate: 50 }, nowBell: 10, record: { rings: [] }, provinces: new Map() }, h = { p: 0, q: 0, tile: 0, unit: 0 }, no = arrivalsOf(FS, { plan: () => { asked++; return { ok: false, code: 'Path' }; } });
  assert.deepEqual([no(h, VILLAGE), no(h, VILLAGE), asked], [Infinity, Infinity, 1]); FS.nowBell = 11; no(h, VILLAGE); assert.equal(asked, 2);
  // a village that knows Roads marches faster, on the march card as here: without it a march that is there in time would not be named
  const knows = (techs, nation = 0) => ({ researchMask: { techs, nation, rebased: false } }), turnOf = (holding, secs) => arrivalsOf({ ...FS, citizen: { faction: 0 } }, { plan: () => ({ ok: true, route: { secs } }) })({ ...h, holding }, VILLAGE), long = 14_400, short = roadsSecs(1 << 3, long);
  assert.ok(turnOf(knows(1 << 3), long) < turnOf(knows(0), long), 'sooner'); assert.equal(turnOf(knows(1 << 3), long), turnOf(knows(0), short), 'by what the march card takes off'); assert.equal(turnOf(knows(1 << 3, 2), long), turnOf(knows(0), long), 'a village taken from another nation: without that nation\'s techs');
  assert.equal(arrivalsOf(FS, { plan: () => { throw new Error('x'); } })(h, VILLAGE), null); assert.equal(arrivalsOf(FS, { plan: () => ({ ok: false, code: 'PlannerBudget' }) })(h, VILLAGE), null, 'the search gave up: not known, never "no way"');
});

// ------------------------------------------------------------------ the moment, the pacts, the classic demo

test('the moment of the player\'s own announcement: the banner tells what to do now, and the light falls on that castle too', async () => {
  const w = await quick(); await w.research(g => g.science.announced.some(x => x.nation === 0));
  const beat = S.scienceBeats(w.prev, w.g()).find(b => b.kind === 'complete'), c = w.g().castles.find(x => x.nation === 0); assert.deepEqual([beat.hold, beat.castle], [10, { p: c.p, q: c.q, tile: c.tile }]);
  // (the band itself, as the effects layer is asked for it; laid over: the same announcement with nine turns of the war left)
  const band = (l, b) => { setLang(l); let args = null; S.playBeat({ play: (k, o) => { if (k === 'banner') args = o; return []; }, sound() {} }, b, {}); return args && [args.title, args.sub]; };
  assert.deepEqual([band('en', beat), band('ja', beat)], [['Science announced', 'Hold your own flag castle for 10 turns and you win'], ['科学を発表', '自分の旗の城を10ターン守ると勝ち']]);
  const lit = b => { const calls = []; S.playBeat({ play: (k, o) => calls.push([k, o]), sound() {} }, b, { home: { p: 9, q: 9, tile: 1 } }); return calls.filter(([, o]) => o.p === c.p && o.q === c.q && o.tile === c.tile).map(([k]) => k); };
  assert.deepEqual([lit(beat), lit({ ...beat, castle: undefined })], [['ripple', 'flash'], []], 'the light on the castle itself');
  const short = left => { const g = w.g(); g.posted = g.turn - 75 + left; return S.scienceBeats({ ...w.prev, posted: g.posted }, g).find(b => b.kind === 'complete'); };
  assert.equal(short(10).late, undefined, 'ten turns left are enough');
  assert.deepEqual([band('en', short(9)), band('ja', short(9))], [['Science announced', 'The war ends before the 10 turns are up'], ['科学を発表', '10ターン守る前に戦争が終わります']]);
});

test('a pact that ended with an announcement is told so — on the strip and in the result\'s story —, and an offer that did is no news', async () => {
  const w = await world(true, { seed: 11 }); w.until(g => g.science.announced.some(x => x.nation === 1)); const g = w.g(), at = w.row(1).at;
  assert.ok(g.pact.log.some(x => x.kind === 'expire' && x.bell === at && x.offer !== undefined && x.a === 1 && x.b === 0), 'the premise: Borealis had an offer to the player open');
  const strip = (l, x) => on(l, x, () => plain(stripRowHtml(x, { name, l })));
  assert.ok(!/has run out|期限/.test(strip('en', { ...g, pact: { ...g.pact, log: g.pact.log.filter(x => x.bell === at) } })));
  // (laid over the record: a pact of the player's that ended on that turn, by the rival's announcement and by the player's own)
  const ended = (by, on = at) => ({ ...g, science: { ...g.science, announced: [{ nation: by, at: on, from: on, held: 0, hold: 10, winAt: on + 10 }] }, pact: { ...g.pact, pacts: [], offers: [], log: [{ kind: 'expire', bell: at, a: 0, b: 3, pact: 9, what: 'ally' }] } });
  assert.match(strip('en', ended(3)), /Dunmar announced its science: its pact with you has ended/); assert.match(strip('ja', ended(3)), /Dunmarが科学を発表し、協定は終わりました/);
  assert.match(strip('en', ended(0, at - 1)), /Your announcement ended the pact with Dunmar/); assert.match(strip('ja', ended(0, at - 1)), /科学を発表したので、Dunmarとの協定は終わりました/);
  assert.match(strip('en', ended(0)), /The pact with Dunmar ran out/, 'it ran out as the turn began, before the player pressed');
  // what was still open with who announces — an offer to answer, one waiting for its answer, an alliance to extend — is asked and waited for no more; a third nation's announcement changes nothing
  const early = (await world()).turn().turn().g(), open = by => ({ ...early, science: { ...early.science, announced: by === null ? [] : [{ nation: by, at: early.turn, from: early.turn, held: 0, hold: 10, winAt: early.turn + 10 }] },
    pact: { ...early.pact, log: [], offers: [{ id: 71, from: 4, to: 0, kind: 'truce', left: 3, expires: early.turn + 3 }, { id: 72, from: 0, to: 4, kind: 'truce', left: 3, expires: early.turn + 3 }], pacts: [{ id: 73, a: 0, b: 4, kind: 'ally', left: 2, end: early.turn + 2, extend: [] }] } });
  const asks = x => [[...on('en', x, () => stripRowHtml(x, { name, l: 'en' })).matchAll(/data-wp="(accept|decline|extend)"|wp-(wait)/g)].map(m => m[1] ?? m[2]).sort(), on('en', x, () => N.nextSteps(x, { joined: true, name, items: [] })).filter(s => ['offer', 'extend'].includes(s.sub)).map(s => s.id)];
  for (const by of [null, 5]) assert.deepEqual(asks(open(by)), [['accept', 'decline', 'extend', 'wait'], ['offer:71', 'extend:73']], String(by)); for (const by of [0, 4]) assert.deepEqual(asks(open(by)), [[], []], String(by));
  // (the player has said yes to going on already, and waits for the other side's yes: that is over too)
  const yes = by => { const x = open(by); x.pact.pacts[0].extend = [0]; return /data-wp-yes="73"/.test(on('en', x, () => stripRowHtml(x, { name, l: 'en' }))); }; assert.deepEqual([null, 5, 0, 4].map(yes), [true, true, false, false]);
  // … and as it goes with the player's own press, in the middle of a turn: no answer and no question from then on, the pact itself ends with that turn
  const v = await quick(), mine = () => v.live.goal().pact.pacts.filter(x => x.a === 0 || x.b === 0);
  for (let k = 0; k < 60 && !v.row(0); k++) {
    const s = v.live.goal().science, o = v.live.goal().pact.offers.find(x => x.to === 0);
    if (o && !mine().length) await v.live.relay('POST', '/gw/f/sample/pact', { op: 'accept', offer: o.id });
    // (the last tech once it has a pact, and right after it offered a truce to a third nation)
    const pact = body => v.live.relay('POST', '/gw/f/sample/pact', body), last = s.known[0] === 2 && s.village >= Math.min(...s.techs.filter(t => !t.known).map(t => t.cost - t.pledged));
    if (last && mine().length) for (const to of [1, 2, 3, 4, 5]) if ((await pact({ op: 'offer', to, kind: 'truce' })).body?.ok) break;
    if (!last || mine().length) await v.give();
    if (!v.row(0)) v.turn();
  }
  let x = v.g(); assert.ok(x.science.announced.some(y => y.nation === 0 && y.at === x.turn) && mine().length > 0 && x.pact.offers.some(o => o.to === 0 || o.from === 0), 'the premise: just announced, a pact and an offer still in the record');
  assert.ok(!/data-wp="(accept|decline|extend)"|wp-wait|data-wp-ask/.test(on('en', x, () => stripRowHtml(x, { name, l: 'en' })))); assert.ok(!on('en', x, () => N.nextSteps(x, { joined: true, name, items: [] })).some(s => s.sub === 'offer' || s.sub === 'extend' || s.kind === 'pact'));
  const partner = NAMES[mine()[0].a === 0 ? mine()[0].b : mine()[0].a]; v.turn(); x = v.g(); assert.equal(mine().length, 0);
  assert.ok(strip('en', x).includes(`Your announcement ended the pact with ${partner}`), strip('en', x));
  assert.match(readFileSync(new URL('../demo/src/warresult-hud.mjs', import.meta.url), 'utf8'), /timelineModel\(\{[^}]*, announced: g\.science\?\.announced \?\? \[\] \}\)/, 'the result screen hands the announcements on');
  const story = (announced, l) => eventText(timelineModel({ me: 0, posted: g.posted, announced, log: [{ kind: 'expire', bell: at, a: 4, b: 5, pact: 1, what: 'ally', share: 20 }] })[0], l, name);
  assert.equal(story([{ nation: 5, at }], 'en'), 'Fjordal announced its science: its alliance with Ember ended (the 20% share ended)'); assert.equal(story([{ nation: 4, at }], 'ja'), 'Emberが科学を発表し、Fjordalとの同盟が終了（取り分20%は終了）');
  assert.equal(story([{ nation: 5, at: at - 1 }], 'en'), story([{ nation: 5, at }], 'en'), 'a person\'s own press: the pact ends with that turn'); assert.equal(story([{ nation: 5, at: at - 2 }], 'en'), "Ember and Fjordal's alliance ran out (the 20% share ended)");
});

test('without the War nothing is announced: the older demo\'s card, notices and button say what they said', async () => {
  const w = await world(false); let sees = 0;
  w.until(g0 => {
    const g = structuredClone(g0); if (!w.prev || (g.turn % 6 && !g.result)) return !!g.result; sees++;
    setTurnTerms(false);
    for (const l of LANGS) { setLang(l); const h = G.cardHtml(G.cardModel(g), G.TEXT[l]); assert.ok(!/data-dg-sci-risk|data-dg-sci-next|data-dg-sci-own|data-dg-sci-alarm|data-dg-hold|announce|発表/.test(h), h.match(/.{40}(announce|発表|data-dg-hold).{40}/)?.[0]); for (const a of G.goalAlerts(w.prev, g)) assert.ok(!['sciOwn', 'sciRival', 'sciAgain', 'sciStop'].includes(a.kind)); }
    assert.ok(S.scienceBeats(w.prev, g).every(b => b.hold === undefined)); return !!g.result;
  }, 400);
  assert.ok(sees > 5);
});
