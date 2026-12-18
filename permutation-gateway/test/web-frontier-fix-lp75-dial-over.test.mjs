// fix-lp75 — loop-play75 LP75-4 / D-loop-play75-3, owner question Q-LP75-4 ★(a) (awaiting r0ze's answer; draft PR):
//   after the walletless demo's result the turn dial kept counting under the result dialog (an idle game: turn ~160 →
//   762 two hours later) while the goal card said every count stood as at the result. Once the result is in
//   (`FS.demoEnded`, demo/src/goalhud.mjs), the dial stands at the result's turn and says 「終了」 / "Game over" in place
//   of the time left; its ring stops draining and never turns urgent. The world itself goes on (orders still go through).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ST from '../../permutation-server/web/frontier/seasonterms.mjs';
import * as APP from '../../permutation-server/web/frontier/app.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
const text = m => [].concat(m).join('').replace(/<[^>]+>/g, '');

test('LP75-4: after the result the dial stands at the result\'s turn and says "Game Over" / 「ゲーム終了」 ("Over" / 「終了」 large) (EN/JA)', () => {
  const { overChip, dialMarkup, chipText, dialParts } = APP;
  assert.equal(typeof overChip, 'function', 'app.mjs overChip');
  try {
    ST.setTermsPace(() => 50);
    const live = { bell: 762, secondsLeft: 400, beforeGenesis: false, ended: false };
    const chip = overChip(live, { state: 'lost', bell: 160 });
    assert.deepEqual(chip, { ...live, bell: 160, over: true });
    setLang('en');
    assert.equal(chipText(chip), 'Turn 160 · Game Over');
    assert.deepEqual(dialParts(chip), { label: 'Turn', num: '160', left: 'Over' });
    const en = [].concat(dialMarkup(chip)).join('');
    assert.match(en, /<span class="dial-word">Game<\/span><span class="visually-hidden"> <\/span><span class="dial-left">Over<\/span>$/, '"Game" small beside "Over", as "left" beside the time');
    assert.doesNotMatch(en, /dial-real|real time/, 'no real-time tail on a stopped dial');
    assert.equal(text(en), 'Turn 160 · Game Over', 'the element still reads chipText');
    setLang('ja');
    assert.equal(chipText(chip), 'ターン 160 · ゲーム終了');
    assert.equal(dialParts(chip).left, '終了');
    const ja = [].concat(dialMarkup(chip)).join('');
    assert.match(ja, /<span class="dial-word">ゲーム<\/span><span class="dial-left">終了<\/span>$/, '「ゲーム」 small beside 「終了」, as 「残り」 beside the time');
    assert.equal(text(ja), 'ターン 160 · ゲーム終了');
    // no result, before the start, no clock: as they were
    assert.equal(overChip(live, null), live);
    const pre = { bell: null, secondsLeft: 9, beforeGenesis: true, ended: false };
    assert.equal(overChip(pre, { state: 'won', bell: 1 }), pre);
    assert.equal(overChip(null, { state: 'won', bell: 1 }), null);
    // a result bell not known (an old save): the turn as it is, still over
    assert.deepEqual(overChip(live, { state: 'won' }), { ...live, over: true });
  } finally { ST.setTermsPace(() => 1); setLang('ja'); }
});

test('LP75-4: the page applies it from FS.demoEnded only in the demo, and stops the ring', () => {
  assert.match(app, /import \{ FLAG, withFlag, restoreFlags, demoEnded \} from '\.\/onboarding\.mjs';/);
  // (war-turn-dial: the chip passes through matchChip — the demo's war says its match turn, matchturn.mjs; `turn` is the
  //  world's own fmtNum(chip.bell) on every other page)
  assert.match(app, /\n  const over = FS\.clock && demoEnded\(FS\) \? overChip\(stoppedChip\(matchChip\(bellChip\(FS\.clock, now\)\), FS\.worldEnded\), FS\.demoEnded\) : null;\n  if \(chip\) setHtmlIfChanged\(chip, over \? dialMarkup\(over\) : dialMarkup\(FS\.clock \? stoppedChip\(matchChip\(bellChip\(FS\.clock, now\)\), FS\.worldEnded\) : null\)\);/);
  assert.match(app, /\n  const mt = chipMatch\(chip\), turn = mt\?\.state === 'on' \? mt\.text : fmtNum\(chip\.bell\);\n(?:  if \(mt\?\.state[^\n]*\n){2}  if \(chip\.over\) return \{ label: L`ターン`, num: turn, left: L`終了` \};\n  return \{ label: L`ターン`, num: turn, left: chip\.stopped \? worldEndedWord/);
  // (verify-war-turn-dial: `wait` — before the war's first village the ring stands empty and calm too; web-frontier-war-turn-dial)
  assert.match(app, /const over = !!demoEnded\(FS\);\n(?:    \/\/[^\n]*\n)*    const wait = [^\n]*\n    const urgency = over \|\| wait \? 'calm' : m\.urgency;\n    if \(pill\.dataset\.urgency !== urgency\) pill\.dataset\.urgency = urgency;\n    \$\('bell-fill'\)\?\.style\.setProperty\('--f', over \? '0\.000' : wait \? '1\.000' : m\.frac\.toFixed\(3\)\);/);
  // the words a size smaller while over (they ran under the ring on the 72 px phone dial — browser check)
  assert.match(app, /if \(\(pill\.dataset\.over \?\? ''\) !== \(over \? '1' : ''\)\) pill\.dataset\.over = over \? '1' : '';/);
  assert.match(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'), /\n\.dial\[data-over="1"\] \.dial-text:has\(\.dial-word\) \.dial-left \{ font-size: 10\.5px; \} \.dial\[data-over="1"\] \.dial-word \{ font-size: 7\.5px; \}\n/);
  // (a phone: 「終了」 / "Over" alone on the dial, the small word visually hidden — still read by a screen reader)
  assert.match(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'), /\n@media \(max-width: 759px\) \{ \.dial\[data-over="1"\] \.dial-word \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\); white-space: nowrap; \} \}\n/);
  // demoEnded is null outside the demo (FS.sample.demo) — the live and local pages' dial is unchanged
  assert.match(readFileSync(new URL('../../permutation-server/web/frontier/onboarding.mjs', import.meta.url), 'utf8'), /const s = FS\?\.sample\?\.demo \? FS\.demoEnded\?\.state : null;/);
});

test('LP75-4: PLAY-DEMO says the dial stops after the result (EN/JA)', () => {
  const doc = f => readFileSync(new URL(`../../docs/frontier/${f}`, import.meta.url), 'utf8').replace(/\s*\n\s*/g, ' ');
  assert.match(doc('PLAY-DEMO.md'), /The turn dial stops too: it shows the result's turn and "Game Over" \(on a phone "Over"\) in place of the time left, and its ring no longer drains/);
  assert.match(doc('PLAY-DEMO.ja.md').replace(/ (?=[^\x00-\x7f])|(?<=[^\x00-\x7f]) /g, ''), /ターンの時計も止まります：結果が出たターンを出し、残り時間のかわりに「ゲーム終了」（スマートフォンでは「終了」）と出て、まわりの輪も減らなくなります/);
});

// (verify-pr604) The dial is a button: its card ("Turn N · Next turn in m:ss", hud/dialcard.mjs) read the live clock, so
// after the result a dial at "Turn 151 · Game Over" opened a card at "Turn 159 · Next turn in 3:20".
test('LP75-4 (verify-pr604): the card under the dial says what the dial says after the result — the result\'s turn and "Game Over", no time left (EN/JA)', async () => {
  const dialcard = await import('../../permutation-server/web/frontier/hud/dialcard.mjs');
  const live = { bell: 159, secondsLeft: 200, beforeGenesis: false, ended: false };
  const chip = APP.overChip(live, { state: 'lost', bell: 151 });
  try {
    setLang('en');
    const en = String(dialcard.renderDialCard(chip, []));
    assert.match(en, /<strong>Turn 151<\/strong><span class="dial-pop-left">Game Over<\/span>/);
    assert.doesNotMatch(en, /data-dial-left|Next turn in|159|3:20/);
    setLang('ja');
    const ja = String(dialcard.renderDialCard(chip, []));
    assert.match(ja, /<strong>ターン 151<\/strong><span class="dial-pop-left">ゲーム終了<\/span>/);
    assert.doesNotMatch(ja, /data-dial-left|次のターンまで|159/);
    // (goal-card-end-turn 2026-12-17, owner r0ze 20:36 Q-GCT-3 (a): the card lists nothing from after the end turn — the
    //  "next turn" part is gone after the result; the end turn's own list stays, web-frontier-goal-card-end-turn.test.mjs.
    //  Was: "the list under the head stays", 次のターンであなたに届くものは、いまはありません。)
    assert.doesNotMatch(ja, /次のターンで/);
    // no result: the card as it was
    assert.match(String(dialcard.renderDialCard(live, [])), /<strong>ターン 159<\/strong><span class="dial-pop-left">次のターンまで <span class="num" data-dial-left>3:20<\/span><\/span>/);
  } finally { setLang('ja'); }
  // the guide says so (EN/JA)
  const doc = f => readFileSync(new URL(`../../docs/frontier/${f}`, import.meta.url), 'utf8').replace(/\s*\n\s*/g, ' ');
  assert.match(doc('PLAY-DEMO.md'), /The card that opens when you press the dial says the same \("Turn N · Game Over"\)\. The world itself goes on: your village still fills its stores\. From the result on a new turn passes quietly: no "A new turn" banner, no turn chime and no tick in its last 30 seconds — only the brass ripple on the map \(fix-vpr604, owner Q-VPR604-1 \(a\)\)\./);
  assert.match(doc('PLAY-DEMO.ja.md').replace(/ (?=[^\x00-\x7f])|(?<=[^\x00-\x7f]) /g, ''), /時計を押して開くカードも同じ表示（「ターンN·ゲーム終了」）です。世界そのものは続き、あなたの村の倉庫はたまり続けます。結果が出たあとのターンは静かに進みます：「新しいターン」の帯も、ターンの鐘も、最後の30秒の音も出ず、地図の真鍮色の波紋だけです（fix-vpr604、オーナーQ-VPR604-1 \(a\)）。/);
  // the page gives the card the dial's own chip, in the demo only (demoEnded)
  assert.match(app, /\n  const chipNow = FS\.clock \? matchChip\(bellChip\(FS\.clock, now\)\) : null;\n  const card = dialcard\.renderDialCard\(demoEnded\(FS\) \? overChip\(chipNow, FS\.demoEnded\) : chipNow, items, list\), markup = String\(card\);\n/);
});
