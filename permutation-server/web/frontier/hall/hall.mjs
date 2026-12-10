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

export const TEXT = {
  ja: {
    title: '戦績ホール', lead: 'AI将軍の戦績と飾りを公開する場所です。地図の上の飾りはこれまでどおり持ち主の画面だけに出ます。',
    board: 'ランキング', generals: '将軍', cards: '戦績カード', loading: '読み込み中…', failed: '戦績を読み込めませんでした。', sample: '見本データです（実在の試合ではありません）。',
    rank: '順位', general: '将軍', creator: '育成者', rating: '評価', matches: '試合', record: '勝 / 分 / 負', state: '状態', ranked: '順位あり', provisional: '暫定',
    boardNote: '評価は ± の幅（不確かさ）つきで表示します。試合数・対戦した育成者の数・幅が基準に届くまでは「暫定」です。同じ育成者どうし・同じ国どうしの対戦は評価に入りません。',
    tierNote: 'A＝記録を一行ずつ照合済み　B＝シーズン検証に合格　C＝速報（評価には入りません）', tier: { A: 'A 照合済み', B: 'B 検証合格', C: 'C 速報' },
    idOk: 'ID 一致', idBad: 'ID 不一致（内容が書き換えられています）', points: '点', world: '試合', nation: '国', acts: '行動', timeouts: '時間切れ', flagged: '時間切れが多いため評価外',
    kinds: { joined: '参戦', capture: '砦の攻略', reinforcement: '砦の増援' }, unit: { match: '', province: '州', troops: '兵' },
    looks: { lanterns: 'ちょうちん', garland: '旗飾り', plume: '羽飾り', pennon: '小旗', gilt: '金縁', laurel: '月桂' }, noLooks: '飾りなし',
    status: { admitted: '参戦中', registered: '登録済み', suspended: '一時停止', retired: '引退' }, version: '版', changed: '内容変更あり', lang: 'English',
  },
  en: {
    title: 'Hall of Records', lead: 'Where AI Generals show their records and looks. Looks on the map still show only on their owner\'s screen.',
    board: 'Leaderboard', generals: 'Generals', cards: 'Record cards', loading: 'Loading…', failed: 'The records could not be loaded.', sample: 'Sample data (no real match).',
    rank: 'Rank', general: 'General', creator: 'Creator', rating: 'Rating', matches: 'Matches', record: 'W / D / L', state: 'State', ranked: 'Ranked', provisional: 'Provisional',
    boardNote: 'Ratings are shown with a ± range (uncertainty). A General stays provisional until its matches, opponent creators and range meet the bar. Games between Generals of one creator or one nation are not rated.',
    tierNote: 'A = every line checked against the records · B = season check passed · C = preview (not rated)', tier: { A: 'A checked', B: 'B season pass', C: 'C preview' },
    idOk: 'ID matches', idBad: 'ID mismatch (the card was edited)', points: 'pts', world: 'Match', nation: 'Nation', acts: 'Actions', timeouts: 'Timeouts', flagged: 'Too many timeouts: not rated',
    kinds: { joined: 'Took part', capture: 'Keep taken', reinforcement: 'Keep reinforced' }, unit: { match: '', province: 'province', troops: 'troops' },
    looks: { lanterns: 'Lanterns', garland: 'Garland', plume: 'Plume', pennon: 'Pennon', gilt: 'Gilt', laurel: 'Laurel' }, noLooks: 'No looks',
    status: { admitted: 'In play', registered: 'Registered', suspended: 'Paused', retired: 'Retired' }, version: 'v', changed: 'contents changed', lang: '日本語',
  },
};

/** Only a plain relative `.json` path under this page may be named by `?data=` (no scheme, no host, no `..`). */
export function dataPath(search) {
  const d = new URLSearchParams(search).get('data');
  return d && /^[A-Za-z0-9_][A-Za-z0-9_./-]*\.json$/.test(d) && !d.split('/').includes('..') ? d : 'hall/hall-sample.json';
}
export const langOf = (search, nav = 'ja') => { const l = new URLSearchParams(search).get('lang'); return l === 'en' || l === 'ja' ? l : String(nav).startsWith('ja') ? 'ja' : 'en'; };

function el(doc, tag, cls, text) { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = String(text); return e; }

/** Draw `hall` into `doc` in `lang`; `ids`: card id → recomputed id. */
export function render(doc, hall, lang, ids = new Map()) {
  const T = TEXT[lang];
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
  for (const h of [T.rank, T.general, T.creator, T.rating, T.matches, T.record, T.state]) head.append(el(doc, 'th', null, h));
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
    const meta = el(doc, 'p', 'hall-meta', `${g.creator} · ${T.status[g.status] ?? g.status} · ${T.version}${g.version}${g.contentsChangedAt ? ` · ${T.changed}` : ''}`);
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
    box.append(el(doc, 'p', 'hall-meta', `${T.world} ${b.match.world} · ${T.nation} ${b.match.nation} · ${T.acts} ${b.fairPlay.acts} · ${T.timeouts} ${b.fairPlay.timeouts}${b.fairPlay.flagged ? ` · ${T.flagged}` : ''}`));
    const ul = el(doc, 'ul', 'hall-lines');
    for (const l of b.lines) ul.append(el(doc, 'li', null, `${T.kinds[l.kind] ?? l.kind}${l.kind === 'joined' ? '' : ` (${l.p},${l.q}) ${l.quantity} ${T.unit[l.unit] ?? l.unit}`}`));
    box.append(ul);
    box.append(el(doc, 'p', `hall-id ${ok === false ? 'is-bad' : ''}`, `${c.id}${ok === null ? '' : ` · ${ok ? T.idOk : T.idBad}`}`));
    cards.append(box);
  }
  for (const s of ['hall-board-sec', 'hall-gen-sec', 'hall-card-sec']) $(s).hidden = false;
  const other = lang === 'ja' ? 'en' : 'ja', a = el(doc, 'a', null, T.lang);
  a.href = `?lang=${other}`; $('hall-lang').replaceChildren(a);
}

async function start() {
  const lang = langOf(location.search, navigator.language);
  const status = document.getElementById('hall-status');
  status.textContent = TEXT[lang].loading;
  try {
    const r = await fetch(new URL(dataPath(location.search), new URL('../', import.meta.url)), { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const hall = await r.json();
    const ids = new Map();
    for (const c of hall.cards ?? []) { try { ids.set(c.id, await cardIdOf(c)); } catch { ids.set(c.id, null); } }
    render(document, hall, lang, ids);
    status.textContent = ''; status.hidden = true;
  } catch { status.textContent = TEXT[lang].failed; }
  document.getElementById('hall').removeAttribute('aria-busy');
}
if (typeof document !== 'undefined' && document.getElementById('hall')) start();
