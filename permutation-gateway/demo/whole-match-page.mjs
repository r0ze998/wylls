// What the whole-match browser player (whole-match-play.mjs) does INSIDE the page: it reads what a person can see and
// press, and presses it. Both functions are handed to Playwright's addInitScript, so each is self-contained (no import,
// no name from outside).

/**
 * Before the page's own scripts: the game's sound, music and bell off (the browser itself runs with --mute-audio), and a
 * stand-in for WebCrypto's keys. No key is made, imported or used in this browser and nothing is signed: the page's helper
 * gets placeholders, a "signature" is 64 zero bytes, and a check says yes — enough for the page's own controls to work.
 */
export function quietPage() {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage: the browser is mute anyway */ }
  document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
  const S = globalThis.SubtleCrypto?.prototype;
  if (!S) return;
  const no = () => Promise.reject(new DOMException('no keys in this run', 'NotSupportedError'));
  const ed = a => /ed25519/i.test(typeof a === 'string' ? a : a?.name ?? '');
  const digest = S.digest;
  for (const k of ['generateKey', 'deriveKey', 'deriveBits', 'exportKey', 'wrapKey', 'unwrapKey']) S[k] = no;
  S.importKey = (format, data, alg) => (ed(alg) ? Promise.resolve({ stand: 'in', type: format === 'raw' ? 'public' : 'private' }) : no());
  S.sign = () => Promise.resolve(new ArrayBuffer(64));
  S.verify = () => Promise.resolve(true);
  // (the SHA-512 of 32 bytes is how the helper would derive a key: a made-up mix instead, so an address is only a name)
  S.digest = function (alg, data) {
    const v = new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);
    if ((typeof alg === 'string' ? alg : alg?.name) !== 'SHA-512' || v.length !== 32) return digest.call(this, alg, data);
    const o = new Uint8Array(64); let x = 2166136261;
    for (let i = 0; i < 64; i++) { x = Math.imul(x ^ v[i % 32] ^ i, 16777619) >>> 0; o[i] = x & 255; }
    return Promise.resolve(o.buffer);
  };
}

/** `globalThis.__wm`: the player's eyes and hand. */
export function playerEyes() {
  const CONTROLS = 'button,a[href],summary,select,input,[role="button"],[role="menuitem"],[role="tab"],[data-act],[data-wp],[data-dg]';
  // (controls that leave the match or the page: never pressed)
  const LEAVES = '[data-demo-reset],[data-war-new],[data-war-same],a[href],[data-act="lang"],[data-lang],select,input,[data-act="connect"],[data-act="intro-open"]';
  const one = t => String(t ?? '').replace(/\s+/g, ' ').trim();
  const name = e => (e.dataset.act ? e.dataset.act : e.dataset.wp ? `wp:${e.dataset.wp}` : e.dataset.dg ? `dg:${e.dataset.dg}` : e.id ? `#${e.id}` : e.className && typeof e.className === 'string' ? `.${e.className.split(' ')[0]}` : e.tagName.toLowerCase());
  const text = e => one(e.innerText || e.getAttribute('aria-label') || e.title).slice(0, 60);
  const off = e => e.disabled || e.getAttribute('aria-disabled') === 'true';
  const MIN = 8;

  /**
   * How a person meets this element: 'seen' (on screen, nothing over it), 'scroll' (scroll its list to it), 'cut' (its card
   * does not show it and cannot be scrolled to it), 'covered' (something is over it), 'none' (not drawn; `folded`: what
   * hides it).
   */
  function meet(e) {
    if (!e.isConnected || !e.getClientRects().length || (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))) return { how: 'none' };
    let r = e.getBoundingClientRect(), b = { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }, scroll = false;
    if (r.width < 2 || r.height < 2) return { how: 'none' };
    const meetBox = q => ({ x0: Math.max(b.x0, q.x0), y0: Math.max(b.y0, q.y0), x1: Math.min(b.x1, q.x1), y1: Math.min(b.y1, q.y1) });
    const small = q => q.x1 - q.x0 < MIN || q.y1 - q.y0 < MIN;
    for (let a = e, p = e.parentElement; p; a = p, p = p.parentElement) {
      if (getComputedStyle(a).position === 'fixed') break;
      const c = getComputedStyle(p), clips = [c.overflowX, c.overflowY].some(o => o !== 'visible');
      if (!clips || p === document.body || p === document.documentElement) continue;
      const pr = p.getBoundingClientRect(), q = { x0: pr.left, y0: pr.top, x1: pr.right, y1: pr.bottom }, m = meetBox(q);
      if (!small(m)) { b = m; continue; }
      const canY = /auto|scroll/.test(c.overflowY) && p.scrollHeight > p.clientHeight + 1, canX = /auto|scroll/.test(c.overflowX) && p.scrollWidth > p.clientWidth + 1;
      if (!canY && !canX) return { how: 'cut', by: name(p) };
      scroll = true; b = q;   // (scrolled to, it would stand somewhere in the list's own window)
    }
    const v = meetBox({ x0: 0, y0: 0, x1: innerWidth, y1: innerHeight });
    if (small(v) || (scroll && v.y1 - v.y0 < 24)) return { how: 'cut', by: 'the screen' };
    if (scroll) return { how: 'scroll' };
    const x = (v.x0 + v.x1) / 2, y = (v.y0 + v.y1) / 2, h = document.elementFromPoint(x, y);
    if (h && (h === e || e.contains(h) || h.contains(e))) return { how: 'seen', x, y };
    return { how: 'covered', by: h ? name(h.closest('button,[id],[class]') ?? h) : '?' };
  }

  /** What keeps a control that is in the page from being drawn: the outermost box that hides it. */
  function folded(e) {
    let by = null;
    for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) by = p; }
    return by ? name(by) : 'its card';
  }

  let refs = [];
  /**
   * Every control in the page's body that is drawn: `{i, act, text, how, by, off, leaves}` — and, of the kinds in `wants`,
   * the ones the page holds but does not draw (how: 'folded').
   */
  function controls(wants = null) {
    refs = [];
    const out = [];
    for (const e of document.querySelectorAll(CONTROLS)) {
      const m = meet(e);
      if (m.how === 'none') { if (wants?.includes(name(e))) { refs.push(e); out.push({ i: refs.length - 1, act: name(e), text: one(e.textContent).slice(0, 60), how: 'folded', by: folded(e), ...(off(e) ? { off: true } : {}) }); } continue; }
      refs.push(e);
      out.push({ i: refs.length - 1, act: name(e), text: text(e), how: m.how, ...(m.by ? { by: m.by } : {}), ...(off(e) ? { off: true } : {}), ...(e.matches(LEAVES) ? { leaves: true } : {}) });
    }
    return out;
  }

  const digitless = t => t.replace(/[0-9０-９]+/g, '#');
  /** The page as a person would describe it, without its running numbers: what a press is measured against. */
  function sight() {
    const parts = [];
    for (const e of document.querySelectorAll('body *')) {
      if (e.childElementCount && ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
      if (e.closest('script,style,#war-next')) continue;
      if (!e.getClientRects().length || (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))) continue;
      const t = digitless(one(e.innerText ?? e.textContent)).slice(0, 80);
      if (t) parts.push(t);
    }
    const on = [...document.querySelectorAll('[aria-pressed="true"],[aria-expanded="true"],[aria-selected="true"],[aria-checked="true"],details[open]')].map(name).sort();
    const a = document.activeElement, v = globalThis.__wyllsMap?.cam?.view ?? null;
    return { text: parts, on: on.join(' '), focus: a && a !== document.body ? `${name(a)} ${digitless(text(a))}` : '', cam: v ? [v.x, v.y, v.zoom].map(n => Math.round(n * 100)).join(',') : '' };
  }
  /** What has reached the world so far (the page's own once-a-turn catch-up request is no order). */
  function sent() {
    const log = globalThis.__wyllsDemo.log;
    const posts = log.requests.filter(r => r.method === 'POST' && r.path !== '/gw/f/nudge');
    return { posts: posts.length, last: posts.slice(-3).map(r => r.path), errors: log.errors.length };
  }
  /** What the world answered to the orders since the `from`-th: how many there are now, and the ones it refused. */
  async function answers(from) {
    const all = (await globalThis.__wyllsDemo.world()).orders ?? [];
    return { n: all.length, refused: all.slice(from ?? 0).filter(x => !x.ok).map(x => `${x.name}:${x.code}`) };
  }
  /** The notices that stand on the screen, as they read. */
  const notices = () => [...document.querySelectorAll('.toast .toast-text')].filter(e => e.getClientRects().length).map(e => one(e.innerText).slice(0, 160));
  /** The next-step button: what it says and whether it can be pressed. */
  function prompt() {
    const b = document.getElementById('war-next');
    if (!b) return null;
    const m = b.hidden ? { how: 'none' } : meet(b), s = globalThis.__wyllsNext?.steps?.() ?? [];
    return { id: s[0]?.id ?? b.dataset.nbId ?? null, kind: s[0]?.kind ?? b.dataset.nbKind ?? null, sub: s[0]?.sub ?? null, label: s[0]?.label?.en ?? '', how: m.how, ...(m.by ? { by: m.by } : {}), more: s.slice(1).filter(x => x.kind !== 'watch').length };
  }
  /** The place of a control of the last `controls()` list to press, scrolled to first. */
  function spot(i) {
    const e = refs[i];
    if (!e?.isConnected) return null;
    let m = meet(e);
    if (m.how === 'scroll') { e.scrollIntoView({ block: 'center', inline: 'nearest' }); m = meet(e); }
    return m.how === 'seen' ? { x: m.x, y: m.y } : { how: m.how, by: m.by ?? null };
  }
  const focused = () => { const a = document.activeElement, i = refs.indexOf(a); return a && a !== document.body && i >= 0 ? i : null; };

  /** Whether the open card asks for a place on the map. */
  const asksMap = () => [...document.querySelectorAll('#hand-pop, #hand, .order-body, #panel')].some(e => e.getClientRects().length && /Press the destination tile|行き先のマスを押/.test(e.innerText ?? ''));

  async function world() {
    const live = await globalThis.__wyllsDemo.world(), g = live.goal(), s = live.summary(), r = g.result;
    return { T: Number.isInteger(g.posted) ? g.turn - g.posted : null, joined: !!s.me, orders: live.orders?.length ?? null,
      result: r ? { T: r.bell - g.posted, state: r.state, winners: r.nations ?? [], paths: (r.paths ?? []).map(p => p.path), timeout: !!r.timeout, ranks: (r.ranks ?? []).map(x => ({ nation: x.nation, rank: x.rank, path: x.path ?? null, frac: +(x.frac ?? 0).toFixed(3), tiles: x.tiles ?? null })) } : null,
      me: s.me ? { hosts: s.me.hosts?.length ?? 0, marches: s.me.marches?.length ?? 0, queue: s.me.queue?.length ?? 0, reserve: (s.me.reserve ?? []).reduce((a, b) => a + b, 0), tier: s.me.tier } : null };
  }
  globalThis.__wm = { controls, sight, sent, answers, notices, prompt, spot, focused, asksMap, world };
}
