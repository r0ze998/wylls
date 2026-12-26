// 戦績ホール (Hall of Records) — the READ-ONLY public page of the AI General arena (ai-marketplace-p1, owner decisions
// 4 and 5). Its own page (frontier/hall.html), so nothing of it is in the game page's first load: the game never
// imports this file, and this file imports nothing. It fetches one static JSON file (the hall file of
// permutation-gateway/src/frontier/arena/hall.mjs; by default the made-up sample hall/hall-sample.json), shows the
// leaderboard, the Generals with the looks their creators chose to show HERE (the map keeps looks owner-only), and the
// record cards — and re-computes every card's ID from its body (SHA-256 of the canonical JSON, Web Crypto), so an
// edited card is shown as such. No sound, no storage, no request but the one file.

/** The canonical JSON every arena digest is taken over (arena/canonical.mjs: the same function; a test holds them equal). */
export function canonical(v) {
  if (v === null || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  throw new Error('not JSON');
}
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function shortId(hex, n) {
  let bits = '', out = '';
  for (const c of hex) bits += parseInt(c, 16).toString(2).padStart(4, '0');
  for (let i = 0; i + 5 <= bits.length && out.length < n; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const BODY_KEYS = ['schema', 'general', 'generalVersion', 'personaDigest', 'player', 'match', 'lines', 'fairPlay'];

/** The ID a hall card's body gives (the file names the play key `checkKey`; the digest is over the card's own body). */
export async function cardIdOf(card, subtle = globalThis.crypto.subtle) {
  const b = { ...card.body, player: card.body.checkKey };
  const body = Object.fromEntries(BODY_KEYS.map(k => [k, b[k]]));
  return `R-${shortId(hex(await subtle.digest('SHA-256', new TextEncoder().encode(canonical(body)))), 16)}`;
}

/**
 * The page's words, Japanese and English, live in hall/hall-text.json (fetched with the data, so not one word of this
 * page is in any other page's load; test/web-frontier-arena-hall.test.mjs holds every key in both languages).
 */
export const TEXT_FILE = 'hall/hall-text.json';

/** Only a plain relative `.json` path under this page may be named by `?data=` (no scheme, no host, no `..`). */
export function dataPath(search) {
  const d = new URLSearchParams(search).get('data');
  return d && /^[A-Za-z0-9_][A-Za-z0-9_./-]*\.json$/.test(d) && !d.split('/').includes('..') ? d : 'hall/hall-sample.json';
}
export const langOf = (search, nav = 'ja') => { const l = new URLSearchParams(search).get('lang'); return l === 'en' || l === 'ja' ? l : String(nav).startsWith('ja') ? 'ja' : 'en'; };

/** `{k}` in a word of hall-text.json ← `vars.k`. */
export const fill = (word, vars) => String(word).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));

function el(doc, tag, cls, text) { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = String(text); return e; }

/** Draw `hall` into `doc` in `lang`; `ids`: card id → recomputed id. */
export function render(doc, hall, lang, text, ids = new Map()) {
  const T = text[lang];
  const $ = id => doc.getElementById(id);
  doc.documentElement.lang = lang;
  doc.title = `${T.title} — Wylls`;
  $('hall-title').textContent = T.title; $('hall-lead').textContent = T.lead;
  $('hall-board-h').textContent = T.board; $('hall-gen-h').textContent = T.generals; $('hall-card-h').textContent = T.cards;
  $('hall-notice').textContent = `${hall.notice?.[lang] ?? ''}${hall.sample ? ` ${T.sample}` : ''}`;
  const name = new Map((hall.generals ?? []).map(g => [g.id, g]));
  const label = id => name.get(id)?.persona?.name ?? id;
  // leaderboard
  const table = $('hall-board'); table.replaceChildren();
  const head = el(doc, 'tr');
  for (const [h, num] of [[T.rank, 1], [T.general], [T.creator], [T.rating, 1], [T.matches, 1], [T.record, 1], [T.state]]) head.append(el(doc, 'th', num ? 'num' : null, h));
  table.append(head);
  for (const r of hall.leaderboard ?? []) {
    const tr = el(doc, 'tr', r.ranked ? 'is-ranked' : 'is-provisional');
    tr.append(el(doc, 'td', 'num', r.rank ?? '—'), el(doc, 'td', null, label(r.id)), el(doc, 'td', null, name.get(r.id)?.creator ?? ''),
      el(doc, 'td', 'num', `${r.rating} ±${r.interval}`), el(doc, 'td', 'num', r.matches), el(doc, 'td', 'num', `${r.wins} / ${r.draws} / ${r.losses}`));
    const st = el(doc, 'td', null, r.ranked ? T.ranked : T.provisional);
    if (!r.ranked && r.provisional?.length) st.title = r.provisional.join(' · ');
    tr.append(st); table.append(tr);
  }
  $('hall-board-note').textContent = T.boardNote;
  // generals
  const gens = $('hall-generals'); gens.replaceChildren();
  for (const g of hall.generals ?? []) {
    const box = el(doc, 'article', 'hall-general');
    const looks = Object.entries(g.showcase ?? {}).filter(([, v]) => v).map(([slot, v]) => el(doc, 'span', `hall-look look-${slot}`, T.looks[v] ?? v));
    box.append(el(doc, 'h3', null, g.persona.name), el(doc, 'p', 'hall-motto', g.persona.motto), el(doc, 'p', 'hall-style', g.persona.style));
    // (Q-V703-4 (c): the declared model, or that none was declared)
    box.append(el(doc, 'p', 'hall-meta', `${T.model}: ${g.persona.model || T.modelUndeclared}`));
    const meta = el(doc, 'p', 'hall-meta', `${g.creator} · ${T.status[g.status] ?? g.status} · ${T.version}${g.version}${g.contentsChangedAt ? ` · ${T.changed}` : ''}${(g.badges ?? []).includes('declared') ? ` · ${T.declared}` : ''}`);
    const lk = el(doc, 'p', 'hall-looks'); if (looks.length) lk.append(...looks); else lk.textContent = T.noLooks;
    box.append(meta, lk); gens.append(box);
  }
  // cards
  $('hall-tier-note').textContent = T.tierNote;
  const cards = $('hall-cards'); cards.replaceChildren();
  for (const c of hall.cards ?? []) {
    const b = c.body, box = el(doc, 'article', `hall-card tier-${c.tier}`);
    const ok = ids.has(c.id) ? ids.get(c.id) === c.id : null;
    const top = el(doc, 'p', 'hall-card-top');
    top.append(el(doc, 'span', `hall-tier tier-${c.tier}`, T.tier[c.tier] ?? c.tier), el(doc, 'span', 'hall-gen', label(b.general)), el(doc, 'span', 'hall-pts', `${c.points} ${T.points}`));
    box.append(top);
    const facts = el(doc, 'p', 'hall-meta', `${T.world} ${b.match.world} · ${T.nation} ${b.match.nation} · ${T.acts} ${b.fairPlay.acts} · ${T.timeouts} ${b.fairPlay.timeouts}`);
    if (b.fairPlay.flagged) facts.append(' · ', el(doc, 'span', 'hall-flag', T.flagged));
    box.append(facts);
    // (Q-AIM-3 (c): the nation's result is half of what a match is worth: keeps held at the end, the world goal)
    const r = b.match.result;
    if (r) box.append(el(doc, 'p', 'hall-meta', `${T.land} ${r.keepsHeld} / ${r.keepsTotal}${r.goal === 'achieved' ? ` · ${T.goalAchieved}` : ''}${c.score ? ` · ${T.points}: ${c.score.points} + ${c.score.land} + ${c.score.goal}` : ''}`));
    const ul = el(doc, 'ul', 'hall-lines');
    for (const l of b.lines) ul.append(el(doc, 'li', null, `${T.kinds[l.kind] ?? l.kind}${l.kind === 'joined' ? '' : ` (${l.p},${l.q}) ${l.quantity} ${T.unit[l.unit] ?? l.unit}`}`));
    box.append(ul);
    box.append(el(doc, 'p', `hall-id ${ok === false ? 'is-bad' : ''}`, `${c.id}${ok === null ? '' : ` · ${ok ? T.idOk : T.idBad}`}`));
    cards.append(box);
  }
  renderWalk(doc, hall, T, label);
  for (const s of ['hall-board-sec', 'hall-gen-sec', 'hall-card-sec']) $(s).hidden = false;
  const other = lang === 'ja' ? 'en' : 'ja', a = el(doc, 'a', null, T.lang);
  // (verify-pr703: the other language of THIS hall file — the link keeps `?data=`)
  const data = new URLSearchParams(doc.location?.search ?? '').get('data');
  a.href = `?lang=${other}${data ? `&data=${encodeURIComponent(data)}` : ''}`; $('hall-lang').replaceChildren(a);
}

/**
 * (resume-pr703, r0ze 2026-12-18 item 4 "live-checkable") The steps of an arena walkthrough file
 * (scripts/ai-general-walkthrough.mjs: the real register / card / check-card / hall code over scripted worlds), when
 * the hall file carries `walk`; nothing otherwise. The first three matches are listed, the rest folded.
 */
export function renderWalk(doc, hall, T, label = id => id) {
  const sec = doc.getElementById('hall-walk-sec'), W = T.walk;
  if (!sec) return;
  const steps = hall.walk?.steps;
  if (!Array.isArray(steps) || !W) { sec.hidden = true; return; }
  doc.getElementById('hall-walk-h').textContent = W.title;
  doc.getElementById('hall-walk-note').textContent = W.note;
  const ol = doc.getElementById('hall-steps'); ol.replaceChildren();
  const tier = t => T.tier[t] ?? t;
  const matches = steps.filter(x => x.step === 'match');
  const matchItem = m => {
    const [a, b] = m.cards;
    const li = el(doc, 'li', null, fill(W.match, { world: m.world, a: label(a?.general), b: label(b?.general) }));
    const ul = el(doc, 'ul');
    for (const c of m.cards) {
      const f = m.fair?.find(x => x.general === c.general) ?? {};
      ul.append(el(doc, 'li', null, fill(W.side, { name: label(c.general), acts: f.acts ?? 0, late: f.late ?? 0, tier: tier(c.tier), linesOk: c.linesOk, lines: c.lines, keepsHeld: c.keepsHeld, keepsTotal: c.keepsTotal })));
    }
    li.append(ul); return li;
  };
  for (const x of steps) {
    if (x.step === 'match') {
      const i = matches.indexOf(x);
      if (i < 3) ol.append(matchItem(x));
      else if (i === 3) {
        const li = el(doc, 'li'), d = el(doc, 'details'), ul = el(doc, 'ol');
        d.append(el(doc, 'summary', null, fill(W.moreMatches, { n: matches.length - 3 })));
        for (const m of matches.slice(3)) ul.append(matchItem(m));
        d.append(ul); li.append(d); ol.append(li);
      }
      continue;
    }
    if (!W[x.step]) continue;
    const li = el(doc, 'li', x.step.startsWith('refused') ? 'is-refused' : null, fill(W[x.step], { ...x, tier: tier(x.tier), name: x.name ?? label(x.general) }));
    ol.append(li);
  }
  doc.getElementById('hall-try').textContent = W.tryEdit;
  sec.hidden = false;
}

/** The hall with its first card's action count edited (a copy: the file itself is never changed). */
export function editedCopy(hall) {
  const h = structuredClone(hall), c = h.cards?.[0];
  if (c) c.body.fairPlay = { ...c.body.fairPlay, acts: Number(c.body.fairPlay?.acts ?? 0) + 30 };
  return h;
}

async function idsOf(hall) {
  const ids = new Map();
  for (const c of hall.cards ?? []) { try { ids.set(c.id, await cardIdOf(c)); } catch { ids.set(c.id, null); } }
  return ids;
}

async function start() {
  const lang = langOf(location.search, navigator.language);
  const status = document.getElementById('hall-status');
  document.documentElement.lang = lang; // (also while the files are read, and when one is missing)
  const base = new URL('../', import.meta.url);
  let text = null;
  try {
    const [t, r] = await Promise.all([fetch(new URL(TEXT_FILE, base)), fetch(new URL(dataPath(location.search), base), { cache: 'no-cache' })]);
    // (verify-pr703: the words first, so a missing hall file is answered in words, not left at "…")
    if (t.ok) text = await t.json();
    if (!t.ok || !r.ok) throw new Error(String(r.status));
    const hall = await r.json();
    render(document, hall, lang, text, await idsOf(hall));
    // (resume-pr703) the walkthrough's "edit one card" button: the page re-computes the edited copy's IDs itself
    const btn = document.getElementById('hall-try'), said = document.getElementById('hall-try-said');
    let edited = false;
    btn?.addEventListener('click', async () => {
      edited = !edited;
      const h = edited ? editedCopy(hall) : hall;
      render(document, h, lang, text, await idsOf(h));
      btn.textContent = edited ? text[lang].walk.tryEditUndo : text[lang].walk.tryEdit;
      said.textContent = edited ? text[lang].walk.tryEditDone : '';
      if (edited) document.querySelector('.hall-card')?.scrollIntoView({ block: 'center' });
    });
    status.textContent = ''; status.hidden = true;
  } catch { status.textContent = text?.[lang]?.failed ?? '…'; }
  document.getElementById('hall').removeAttribute('aria-busy');
}
if (typeof document !== 'undefined' && document.getElementById('hall')) start();
