// Where a line of Japanese may not break. Language data, like the dictionaries beside it, and no text to show: these words
// are looked for in a text and never put into one (test/web-lang-ja-lines.test.mjs holds the file to that). The page's
// modules write Japanese only as text to translate, L`…` (test/web-lang.test.mjs), so what they need to know about its
// words stands here, once.
//
// Japanese may break after any letter. `word-break: auto-phrase` (people/leaders.css, `.village-read`) ends a line between
// two phrases, and for a sentence that is enough. It is not where the column is narrower than a phrase, which then runs out
// of it (a phone's five buttons, the seven units side by side), and a few words it parts itself. English has none of these
// words and comes back as it is.
import { html } from '../util.mjs';

/**
 * The words that broke in the narrow columns: 「あと 3 ター｜ン」, 「休｜息」, 「（1.5｜倍）」, 「72 ターンで奪｜取」. None is wider than a
 * phone's button (six letters), and between two of them the line may still break. A longer word stands before one it begins with.
 */
const HELD = /[\d,]+ (?:ターン後?|つ)|[\d.]+倍|\d+(?:時間|分|秒|日)|受け取る|動かせま(?:せん|す)|(?:空き|増やせ|でき|あり|い)ません|終わり|ません|より|長い|しましょう|仕上がり|いちばん|編成中|ターン|となり|ひとつ|あいだ|はじめ|ほかに|調べて|いない|待って|います|空きます|まだ|まで|から|です|マス|その|では|行き先に?|先に|訓練で(?=次)|一隊へ|(?:食料|木材|石材|鉱石|科学|建設|同時|戦争|昇格|一度|城壁|工事|決着|段階|確定|控え|訓練|休息|体力|進軍|探索|結果|軍勢|近接|射撃|騎兵|上位|強い|時間|半分|奪取|済み)/g;
/** A text for such a column: those words held whole by U+2060 between their letters (no width, not drawn), and a number with its unit by U+00A0. Anything but a text passes. */
export const whole = s => (typeof s === 'string' ? s.replace(HELD, w => [...w.replace(' ', '\u00a0')].join('\u2060')) : s);

/** The same words held by a span, for a text that is read back from the page (a button's reason: app.mjs refuseInPlace says it and looks up its English): there it stays as it was written. */
export const wholeSpans = s => (typeof s === 'string' ? s.split(new RegExp(`(${HELD.source})`)).map((x, i) => (i % 2 ? html`<span class="nowrap">${x}</span>` : x)) : s);

/** A sentence under `auto-phrase`, with the words that rule parts (「と / なりの」, 「落と / して」, 「そろ / うまで」, 「3 / 回」) each in one piece. By a span: a joiner would move the phrases around it. */
export const unparted = s => String(s).split(/(となりの|落として|そろうまで|\d+ 回)/).map((x, i) => (i % 2 ? html`<span class="nowrap">${x}</span>` : x));

/** A milestone's title may break after its 「：」 and between 「シンダー方面・」 and 「第104輪の州」 (U+200B), and not inside those (a phone's lines ended 「シンダー方」 and 「第」). */
export const titleLines = s => s.replace('：', '：\u200b').replace(/第(?=\d)/, '第\u2060').replace(/方面・(.+輪の)州/, '方\u2060面・\u200b$1\u2060州');

/** Where a province's name may go to a second line: how many of its letters stand before the ring (「フィヨルダル方面・」, "Fjordal side, "); 0 for a name of its coordinates alone. */
export const sideEnd = name => { const m = /・|, /.exec(name); return m ? m.index + m[0].length : 0; };
