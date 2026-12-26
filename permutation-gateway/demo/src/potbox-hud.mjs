// The WAR's PRIZE BOX and the PRIZE FLOW on the page (Pot PR 4, spec ch.6 Pot PR 4; the amount is the prize Wylls puts up,
// owner r0ze 2026-12-15 22:39 — no entry, nobody pays in). In the war's lazy chunk only (started by warvisuals-hud.mjs; the
// result screen's flow by warresult-hud.mjs): the first load carries only goalhud.mjs's one hook. VISUAL ONLY — reads the
// goal record (potbox.mjs, pure), writes nothing.
//
//   the box     the war card's prize line (pothud.mjs, eager: "Prize from Wylls: 100 Demo USDC") gets a second line from
//               here: who is on course to receive the prize and what the standing alliances' shares would move —
//               goalhud.mjs asks `__wyllsPotBox.courseHtml(lang)` when it writes the card (so it follows each turn).
//   the flow    the result screen's prize row: the prize → its winners → each share → its ally → everyone's final amount,
//               one step every FLOW_STEP_MS; "Skip" (its own, and the result screen's) shows the end at once; reduced
//               motion (the page's setting / prefers-reduced-motion) shows the end at once, without the coins' travel.
// Filming mode (?film=1, pothud.mjs filmOn): "PRIZE", no currency word.
import { potCourse, courseHtml, flowModel, flowHtml } from './potbox.mjs';
import { filmOn } from './pothud.mjs';

/** One step of the flow (ms): ~4–6 s in all for a pot with a share or two. */
export const FLOW_STEP_MS = 900;

export const POTBOX_CSS = `
#demo-goal .dg-pot-course{font-weight:600;color:#f3e4b0;border-bottom:1px solid rgba(201,162,74,.3);font-size:calc(var(--t1) * .95)}
#demo-goal .dg-pot[data-film="1"]:not(.dg-pot-course){letter-spacing:.02em}
.pf{margin:6px 0 2px;padding:8px 10px;border:1.5px solid #c9a24a;border-radius:10px;background:rgba(201,162,74,.10);font-variant-numeric:tabular-nums}
.pf-title{display:flex;align-items:center;justify-content:space-between;margin:0 0 6px;font-weight:800}
.pf-skip{font-size:12px;padding:2px 10px;min-height:26px}
.pf[data-pf-done="1"] .pf-skip{display:none}
.pf-row{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;margin:3px 0}
.pf-group{display:inline-flex;flex-wrap:wrap;gap:4px 8px}
.pf-pot{display:inline-flex;align-items:center;padding:3px 10px;border-radius:14px;background:#1d2a26;color:#ffd24d;font-weight:800;border:2px solid #c9a24a}
.pf-who{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:12px;background:#fffaf0;border:1px solid #c9a24a;color:#1d2a26}
.pf-who b{font-weight:800}
.pf-flag{display:inline-block;width:11px;height:11px;border-radius:2px;border:1px solid rgba(0,0,0,.4)}
.pf-arrow{position:relative;display:inline-flex;align-items:center;min-width:64px;height:22px}
.pf-line{position:absolute;left:0;right:8px;top:50%;border-top:2px solid #7d6428}
.pf-arrow::after{content:'';position:absolute;right:0;top:50%;margin-top:-5px;border:5px solid transparent;border-left:8px solid #7d6428;border-right:0}
.pf-arrow em{position:relative;margin:-18px auto 0;font-style:normal;font-size:11px;font-weight:700;color:#5a4410;background:#f6efdc;padding:0 3px;white-space:nowrap}
.pf-coin{position:absolute;left:0;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:#ffd24d;border:1.5px solid #7d6428;opacity:0}
.pf-label{font-weight:700;margin-right:2px}
.pf [data-pf-step]{opacity:.18;transition:opacity .35s ease-out}
.pf [data-pf-step].pf-on{opacity:1}
.pf:not(.pf-still) .pf-arrow.pf-on .pf-coin{animation:pf-run .8s ease-in-out 1 both}
@keyframes pf-run{0%{left:0;opacity:1}85%{opacity:1}100%{left:calc(100% - 18px);opacity:0}}
.pf.pf-still [data-pf-step]{transition:none}
@media (prefers-reduced-motion:reduce){.pf [data-pf-step]{transition:none}.pf .pf-arrow.pf-on .pf-coin{animation:none}}
`;

/**
 * Light the flow `el` (flowHtml's markup) step by step: `start(then)`; `stop()` shows the end at once (Skip). `still`:
 * reduced motion — the end at once, no coin travels. → `{start, stop, done()}`.
 */
export function flowRun(el, { still = false, step = FLOW_STEP_MS, setT = setTimeout, clearT = clearTimeout } = {}) {
  const steps = Number(el?.dataset?.pfSteps) || 0, timers = [];
  let done = !el, then = null;
  const light = k => { for (const x of el.querySelectorAll(`[data-pf-step="${k}"]`)) x.classList.add('pf-on'); };
  const finish = () => {
    if (done) return; done = true;
    for (const x of timers) clearT(x);
    for (let k = 0; k < steps; k++) light(k);
    el.dataset.pfDone = '1';
    // (verify-pot-stack-4-6) the flow's own Skip LEAVES the page at the end, as the Mask-Off's Skip does (warresult-hud.mjs):
    // hidden by style alone it stayed in the result screen's Tab ring (goalhud.mjs resultKeys: every button not disabled), and
    // a Tab onto a hidden button moves nothing — from "Keep looking" the ring stood still. The focus it held goes to "Keep looking".
    const skip = el.querySelector?.('[data-pf="skip"]');
    if (skip) {
      const doc = el.ownerDocument, had = !!doc && doc.activeElement === skip;
      skip.remove?.();
      if (had) doc.querySelector?.('#demo-result [data-dr="look"]')?.focus?.({ preventScroll: true });
    }
    const n = then; then = null; n?.();
  };
  el?.addEventListener?.('click', e => { if (e.target?.closest?.('[data-pf="skip"]')) { e.preventDefault(); finish(); } });
  return {
    start(next) {
      then = next ?? null;
      if (!el) return;
      if (still) { el.classList.add('pf-still'); finish(); return; }
      light(0);
      for (let k = 1; k < steps; k++) timers.push(setT(() => light(k), k * step));
      timers.push(setT(finish, steps * step));
    },
    stop: finish,
    done: () => done,
  };
}

/** The box's and the flow's style, once per page. */
export function potCss(doc = globalThis.document) {
  if (!doc || doc.getElementById('pot-box-style')) return;
  const style = doc.createElement('style');
  style.id = 'pot-box-style'; style.textContent = POTBOX_CSS; doc.head.appendChild(style);
}

/**
 * Start the box's hook (once): `deps` = `{goal, name, lang}` — `goal()` the record the war's visuals read last (warvisuals-
 * hud.mjs), `name(n)` a nation's name, `lang()` the page's language. Sets `__wyllsPotBox` = `{courseHtml(l), course(),
 * flowHtml(pot, l), flowRun}` (goalhud.mjs and warresult-hud.mjs ask it; the checks read `course()`).
 */
export function startPotBox(doc = globalThis.document, deps = {}) {
  if (!doc || globalThis.__wyllsPotBox) return globalThis.__wyllsPotBox ?? null;
  potCss(doc);
  const film = filmOn(doc.defaultView?.location?.search ?? globalThis.location?.search ?? '');
  const name = n => deps.name?.(n) ?? String(n);
  const goal = () => { try { return deps.goal?.() ?? null; } catch { return null; } };
  const handle = {
    film,
    course: () => potCourse(goal()),
    courseHtml: l => { const g = goal(); return g?.war ? courseHtml(potCourse(g), { l, name, me: g.player, film }) : ''; },
    flowHtml: (pot, l, { me = null, fill = [] } = {}) => flowHtml(flowModel(pot), { l, name, me, film, fill }),
    flowRun,
  };
  globalThis.__wyllsPotBox = handle;
  return handle;
}
