// recs-a11y (owner Q-LP54-1 (b), loop-play54; WCAG 2.2 SC 2.4.1 Bypass Blocks): skip links for keyboard players. LP54
// played whole games by keyboard: from the goal card the Village tab took 33–50 Tabs, a science game 3,846–4,856, and
// the page had no skip link (and the canvas's H / M keys leave no letters for the tabs: option (c) was not chosen).
// Two links stand first in the page's Tab order, hidden until focused (the GOV.UK / WebAIM pattern:
// https://design-system.service.gov.uk/components/skip-link/, https://webaim.org/techniques/skipnav/):
//   "Skip to the goal card" / 「目標のカードへ移る」 → the goal card (#demo-goal), which then holds the focus (tabindex -1):
//      the next Tab goes into it;
//   "Skip to the village tabs" / 「村のタブへ移る」 → the dock's Village tab (there once the player holds a village).
// A link whose place is not on the page yet (before joining: no card, no Village tab) is hidden, so the first Tab never
// lands on a link that goes nowhere. Nothing of the game is read or changed.
import { lang } from '../../../permutation-server/web/lang.mjs';

const TEXT = {
  en: { nav: 'Skip links', goal: 'Skip to the goal card', tabs: 'Skip to the village tabs' },
  ja: { nav: 'スキップリンク', goal: '目標のカードへ移る', tabs: '村のタブへ移る' },
};
const T = () => TEXT[lang() === 'en' ? 'en' : 'ja'];

const CSS = `
#demo-skip a{position:fixed;left:8px;top:8px;z-index:2147482000;padding:10px 14px;border-radius:6px;background:#10221f;color:#f0d48a;font:700 var(--t2,14px)/1.2 var(--ui,system-ui,sans-serif);text-decoration:underline;transform:translateY(calc(-100% - 16px))}
#demo-skip a:focus{transform:none;outline:3px solid #f0d48a;outline-offset:2px;box-shadow:0 0 0 7px rgba(8,18,16,.8)}
#demo-skip a[hidden]{display:none}
@media (prefers-reduced-motion: no-preference){#demo-skip a{transition:transform .12s ease-out}}
`;

/** Where each link goes now (the element to focus), or null when it is not on the page / not shown. Pure but for `doc`. */
export function skipTarget(doc, which) {
  const shown = el => !!el && !el.hidden && !el.closest?.('[hidden], [inert]') && (!el.getClientRects || el.getClientRects().length > 0);
  if (which === 'goal') { const c = doc.getElementById('demo-goal'); return shown(c) ? c : null; }
  const tabs = [...doc.querySelectorAll('#tabs [data-act="tab"]')].filter(shown);
  return tabs.find(b => b.dataset.tab === 'holding') ?? null;
}

/** Move the focus to a link's place: → whether it took it. */
export function skipTo(doc, which) {
  const to = skipTarget(doc, which);
  if (!to) return false;
  if (which === 'goal' && to.getAttribute('tabindex') == null) to.setAttribute('tabindex', '-1');
  to.focus({ preventScroll: false });
  return doc.activeElement === to;
}

export function startSkipLinks(doc = globalThis.document) {
  if (!doc?.body || doc.getElementById('demo-skip')) return;
  const style = doc.createElement('style');
  style.id = 'demo-skip-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const nav = doc.createElement('nav');
  nav.id = 'demo-skip';
  nav.innerHTML = '<a href="#demo-goal" data-skip="goal" hidden></a><a href="#tabs" data-skip="tabs" hidden></a>';
  doc.body.prepend(nav);
  nav.addEventListener('click', e => {
    const a = e.target.closest?.('[data-skip]');
    if (!a) return;
    e.preventDefault();
    skipTo(doc, a.dataset.skip);
  });
  // (the words follow the page's language; a link is shown only while its place is there — checked each second; a link
  //  that holds the focus is not hidden under it)
  const sync = () => {
    const t = T();
    if (nav.getAttribute('aria-label') !== t.nav) nav.setAttribute('aria-label', t.nav);
    for (const a of nav.querySelectorAll('[data-skip]')) {
      const say = t[a.dataset.skip], off = !skipTarget(doc, a.dataset.skip);
      if (a.textContent !== say) a.textContent = say;
      if (a.hidden !== off && doc.activeElement !== a) a.hidden = off;
    }
  };
  sync();
  setInterval(sync, 1000);
}
