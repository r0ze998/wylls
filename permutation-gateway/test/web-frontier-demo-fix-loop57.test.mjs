// fix-loop57 (reports/loop-play57.md nit-1): the player's own science "You: science 1/3, about N turns" read ~10 turns long
// for the rest of the turn in which a rival learned a tech first (k1 EN "about 18" → 28/29 → 17; k4 JA 「約18–19」 → 29 → 18,
// both at t116). The record's cost of that tech drops only from the next turn (demoscience.mjs othersOf: the first learners
// do not discount on their own bell), but goalhud ownSciJudged kept the record's price for every later turn of its forward
// play unless a learn AFTER `at` was played. Now, from the turn after `at`, the player's price is read from knownBy (+ the
// learns played), which is the price the judge applies then. The rivals' counts are not touched. Keyless: the record shape
// is loop-play57 k4's (evidence/loop-play57/logs/sciw-k4.json t115–t117); the seeded grade is reports/fix-loop57.md.
// nit-3: #462 puts the keyboard's focus on the drawer's body (#panel-body, tabindex -1) when the pressed control leaves
// (Join, a Build): a plain div, so a screen reader read its whole text as the name of an unnamed group (k5: "Go to the
// hamlet of Mibourne Next: Guide 5/6: …"). Now, while the focus rests there, it is role=group aria-labelledby the drawer's
// title (#panel's own aria-labelledby, "First village" / 「最初の村」); a part by its own heading. Taken back on blur. The
// browser half (CDP accessibility tree, EN/JA) is evidence/fix-loop57/scripts/ax57.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../demo/src/goalhud.mjs';
import * as S from '../screens/demoscience.mjs';
import { landFocus, morphHtml } from '../../permutation-server/web/frontier/hud/kbfocus.mjs';
import { readFileSync } from 'node:fs';

const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const FAVOURS = ['diplomacy', 'science', 'science', 'territory', 'science', 'territory'];
// loop-play57 k4: Cinder (2) researching from 44 at 14 an hour, tech 0 known (learned 79), 28/23/23 pledged on 1/2/3
const rec = ({ turn, at, cost1 }) => {
  const knownBy = i => at.map((x, n) => (Number.isInteger(x[i]) ? n : null)).filter(n => n !== null);
  const pledged = [59, 28, 23, 23];
  return {
    v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 600, posted: 43, player: 2,
    castles: [], progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null, favours: FAVOURS, paths: ['territory', 'science'],
    science: { rules: RULES, start: 44, at, known: at.map(a => a.filter(Number.isInteger).length), village: 0, perHour: 14,
      techs: [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: i === 0 ? 36 : i === 1 ? cost1 : 60, pledged: pledged[i], known: i === 0, first: null, knownBy: knownBy(i) })) },
  };
};
const before = [[null, null, null, null], [80, null, null, null], [79, null, null, null], [null, null, null, null], [80, null, null, null], [null, null, null, null]];
const learn116 = before.map((x, n) => (n === 1 || n === 4 ? [80, 116, null, null] : [...x]));

test('premise (demoscience.mjs): a tech learned first in turn L costs the others its full price for the rest of L, cheaper from L + 1', () => {
  const st = S.createScience();
  st.start = 44;
  for (const n of [1, 4]) { st.nations[n].pledged[1] = 60; st.nations[n].known |= 2; st.nations[n].learnedAt[1] = 116; }
  assert.equal(S.recordOf(st, 2, 116).techs[1].cost, 60, 'on the learn bell: not yet cheaper');
  assert.deepEqual(S.recordOf(st, 2, 116).techs[1].knownBy, [1, 4], '…but already in knownBy');
  assert.equal(S.recordOf(st, 2, 117).techs[1].cost, 36, 'from the next turn: −20 % per nation');
});

test('nit-1: the own science count holds across the turn a rival learns a tech first (k4 t116: 134/135, was 144/145)', () => {
  const t115 = H.ownSciJudged(rec({ turn: 115, at: before, cost1: 60 }));
  const t116 = H.ownSciJudged(rec({ turn: 116, at: learn116, cost1: 60 }));   // the record of t116 after the npc step
  const t117 = H.ownSciJudged(rec({ turn: 117, at: learn116, cost1: 36 }));   // the next turn: the record's cost dropped
  assert.ok(Math.abs(t116 - t115) <= 1 && Math.abs(t116 - t117) <= 1, `t115 ${t115} · t116 ${t116} · t117 ${t117} (main: t116 read 10 turns later)`);
  const p = H.pathsOf(rec({ turn: 116, at: learn116, cost1: 60 }), 2, 116).find(x => x.path === 'science');
  assert.ok(p.left <= 20, `t116 "about ${p.left} turns" (main: about 29)`);
});


/** A tiny DOM: #panel (aria-labelledby="panel-title") > h2#panel-title + div#panel-body; a div takes the focus only with
 *  a tabindex; blur listeners fire when the focus moves on. */
function drawer() {
  const doc = {};
  const node = (tag, attrs = {}, kids = []) => {
    const n = { tagName: tag, attrs: new Map(Object.entries(attrs)), dataset: {}, kids: [], parentElement: null, ownerDocument: doc, ls: [],
      get id() { return this.attrs.get('id') ?? ''; },
      get isConnected() { let p = this; while (p.parentElement) p = p.parentElement; return p === doc.root; },
      contains(x) { for (let p = x; p; p = p.parentElement) if (p === this) return true; return false; },
      all() { return this.kids.flatMap(k => [k, ...k.all()]); },
      querySelectorAll(sel) { return this.all().filter(k => sel === '*' || k.tagName === sel); },
      querySelector(sel) {
        if (sel.startsWith('#')) return this.all().find(k => k.id === sel.slice(1)) ?? null;
        const tags = [...sel.matchAll(/(h[2-4])\[id\]/g)].map(m => m[1].toUpperCase());
        return this.all().find(k => tags.includes(k.tagName) && k.id) ?? null;
      },
      matches() { return this.tagName === 'BUTTON'; },
      closest(sel) { const m = /^\[([\w-]+)\]$/.exec(sel); for (let p = this; p; p = p.parentElement) if (m && p.attrs.has(m[1])) return p; return null; },
      getClientRects() { return this.isConnected ? [1] : []; },
      getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
      setAttribute(k, v) { this.attrs.set(k, String(v)); },
      removeAttribute(k) { this.attrs.delete(k); },
      addEventListener(t, f) { this.ls.push([t, f]); },
      focus() {
        if (!(this.isConnected && (this.tagName === 'BUTTON' || this.attrs.has('tabindex')))) return;
        const was = doc.activeElement; doc.activeElement = this;
        if (was && was !== this) { const b = was.ls.filter(([t]) => t === 'blur'); was.ls = was.ls.filter(([t]) => t !== 'blur'); for (const [, f] of b) f(); }
      },
    };
    for (const k of kids) { k.parentElement = n; n.kids.push(k); }
    return n;
  };
  const body = node('DIV', { id: 'panel-body' }), title = node('H2', { id: 'panel-title' });
  const panel = node('SECTION', { id: 'panel', 'aria-labelledby': 'panel-title' }, [title, body]);
  doc.root = node('HTML'); doc.body = node('BODY', {}, [panel]); doc.body.parentElement = doc.root; doc.root.kids.push(doc.body);
  doc.activeElement = doc.body;
  return { doc, body, node };
}

test('nit-3: the drawer body the focus lands on is a group named by the drawer\'s title while it rests there (not its whole text)', () => {
  const { doc, body, node } = drawer();
  // after Join: the pressed "Join" left with the join sheet; the First village card has a heading of its own lower down
  const gone = node('BUTTON', { 'data-act': 'join' });
  const card = node('SECTION', { id: 'hp-build', 'aria-labelledby': 'hp-build-h' }, [node('H3', { id: 'hp-build-h' }), node('BUTTON', { 'data-act': 'build' })]);
  card.parentElement = body; body.kids.push(card);
  const r = landFocus(body, { key: 'BUTTON|act=join|#||', ids: [], el: gone }, doc);
  assert.equal(r.how, 'body');
  assert.equal(doc.activeElement, body);
  assert.equal(body.getAttribute('role'), 'group', 'a role that may be named (ARIA 1.2: a generic div may not)');
  assert.equal(body.getAttribute('aria-labelledby'), 'panel-title', 'named by the drawer\'s own title — not by the card heading inside it, not by its text');
  assert.equal(body.getAttribute('tabindex'), '-1');
  // the focus moves on (one Tab into the card): the body is a plain div again
  card.kids[1].focus();
  for (const k of ['role', 'aria-labelledby', 'tabindex']) assert.equal(body.getAttribute(k), null, `${k} taken back on blur`);
  assert.equal(body.dataset.kbName, undefined);
});

test('nit-3: a part the focus rests on is named by its own heading; a part that has a name keeps it', () => {
  const { doc, body, node } = drawer();
  const head = node('H3', { id: 'v-train-h' }), part = node('DIV', { id: 'v-train' }, [head]);
  part.parentElement = body; body.kids.push(part);
  const gone = node('BUTTON', { type: 'submit' });
  assert.equal(landFocus(body, { key: null, ids: ['v-train'], el: gone }, doc).how, 'part');
  assert.equal(part.getAttribute('role'), 'group');
  assert.equal(part.getAttribute('aria-labelledby'), 'v-train-h');
  // the build card already is a region named by its head: nothing added, nothing taken away later
  const { doc: d2, body: b2, node: n2 } = drawer();
  const card = n2('SECTION', { id: 'hp-build', 'aria-labelledby': 'hp-build-h' }, [n2('H3', { id: 'hp-build-h' })]);
  card.parentElement = b2; b2.kids.push(card);
  assert.equal(landFocus(b2, { key: null, ids: ['hp-build'], el: n2('BUTTON') }, d2).how, 'part');
  assert.equal(card.getAttribute('role'), null);
  assert.equal(card.getAttribute('aria-labelledby'), 'hp-build-h');
});

test('nit-3: kbfocus keeps the given name across a same-view patch (morphHtml) while the focus rests', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/hud/kbfocus.mjs', import.meta.url), 'utf8');
  assert.match(src, /KEEP_NAME = new Set\(\['role', 'aria-labelledby', 'data-kb-name'\]\)/);
  assert.match(src, /\(named && KEEP_NAME\.has\(name\)\)/);
  assert.equal(typeof morphHtml, 'function');
});
