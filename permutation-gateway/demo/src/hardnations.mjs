// "Hard for a first game": two nations say so in the nation picker of a War played alone, on their flag before anything is
// pressed and in their card once they are looked at or pressed. Words alone: no rule, number or order knows of them.
//
// WHY THESE TWO. Under the rules this file came with, a scripted first-timer won 4 of 100 matches with Borealis or Cinder and
// 24 of 100 with the other four (2,400 matches, 2026-12-30), and nothing on the page said so. WHEN A RULE CHANGES, measure
// again and change HARD: the words are true for as long as the numbers are.
//
// A CHUNK OF ITS OWN, fetched only in the War (page-app.mjs), and a style sheet alone. A span in the flag would not do: the
// list of flags is `data-stable` (screens/join.mjs; app.mjs keepState keeps the SAME nodes over a redraw while their markup is
// the same), and with a span in it every redraw would make all six flags anew, under the finger that is pressing one.
// Not in a room of several people, not in the classic demo; the worlds' own pages never load this file.

/** The nations that are hard for a first game (faction numbers: 1 Borealis, 2 Cinder). */
export const HARD = Object.freeze([1, 2]);

/** `full`: the words. `small`: the same on a flag that is too narrow for them (a phone's stands at 107-117 px). */
export const TEXT = Object.freeze({
  en: Object.freeze({ full: 'Hard for a first game', small: 'Hard first game' }),
  ja: Object.freeze({ full: 'はじめての人には難しい国', small: '初心者には難しい' }),
});

const any = attr => `:is(${HARD.map(n => `[${attr}="${n}"]`).join(',')})`;
const FLAG = any('data-f'), LI = `#panel .banners>li:has(>${FLAG})`, ON_FLAG = `${LI}::after`, IN_CARD = `#panel .nc-item${any('data-n')} .nc-name::after`;
const CINDER = `#panel .nc-item[data-n="2"]`; // its doctrine takes two lines on a phone: the card is full
const lifted = (state, up) => `#panel .banners>li:has(>${FLAG}${state})::after{transform:translateY(${up}px)}`;
const words = l => `--hard:"${TEXT[l].full}";--hard-small:"${TEXT[l].small}";--hard-said:"${TEXT[l].full}${l === 'ja' ? '。' : '.'}"`;

/** The style sheet, whole. Every selector of it that draws anything names a nation of HARD. */
export const CSS = `
#panel{${words('en')}}
#panel:lang(ja){${words('ja')}}
/* a note, not a prize: dark, because gold is what the page paints on what it recommends */
${ON_FLAG},${IN_CARD}{content:var(--hard);box-sizing:border-box;padding:0 6px;border:1px solid #b9854a;border-radius:4px;background:#1d1109;color:#ffd9a3;font:700 var(--t1)/1.3 var(--ui);letter-spacing:0;white-space:nowrap}
/* for whoever hears the page: part of the flag's own name, at every width */
#panel .banners>li>${FLAG} .bn-name::after{content:var(--hard-said);position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
/* on the flag: at its foot, under the doctrine. It takes no height, lets every press through, and goes up and dims with the flag by the flag's own rules (people/leaders.css .bn-figure does the same) */
${ON_FLAG}{content:var(--on-flag,var(--hard));position:absolute;left:50%;bottom:4px;translate:-50% 0;pointer-events:none;transition:transform var(--out),opacity var(--out)}
/* (it stands beside the button and is no part of it: not read there once more, where the browser knows how to say that) */
@supports (content:"a" / ""){${ON_FLAG}{content:var(--on-flag,var(--hard)) / ""}}
${lifted(':is(:hover,:focus-visible)', -5)}
${lifted(':active', -2)}
${lifted('[aria-pressed="true"]', -10)}
#panel .banners:has([aria-pressed="true"])>li:has(>${FLAG}[aria-pressed="false"]:not(:hover):not(:focus-visible))::after{opacity:.8}
/* (the page's own rule for less motion is written on *, which a drawn-in line is not) */
@media (prefers-reduced-motion:reduce){${ON_FLAG}{transition:none}}
/* (with a mouse, the words of the nation under it rise over the flags' feet, frontier.css .nc-item z-index 1: the line stays in front, or it would be cut in half all the while a player compares) */
@media (min-width:760px){${ON_FLAG}{z-index:2}}
/* in the card: beside the name */
${IN_CARD}{display:inline-block;margin-left:8px;vertical-align:2px}
@media (max-width:1199px){${ON_FLAG}{font-size:var(--t0)}}
@media (max-width:999px){#panel .banners{--on-flag:var(--hard-small)}}
@media (min-width:480px) and (max-width:759px){#panel .banners{--on-flag:var(--hard)}}
@media (max-width:759px){
${ON_FLAG}{bottom:2px;padding:0 3px}
${lifted(':is(:hover,:focus-visible)', -2)}
${lifted('[aria-pressed="true"]', -4)}
${IN_CARD}{
/* a phone's card keeps 78 px for its words (frontier.css .nc-what). Borealis' three lines leave room for one more, under the name. Cinder's four leave none: beside its name, in smaller type, and where the line is too short for that (English at 360 px) not at all, the flag above it says it. So the sheet stays exactly as high as it was */
display:block;width:max-content;max-width:100%;margin:0 0 1px;line-height:14px}
${CINDER} .nc-name{height:1.3em;overflow:hidden}
${CINDER} .nc-name::after{display:inline-block;margin:0 0 0 6px;padding:0 3px;font-size:var(--t0)}
}
/* (English flags are a line higher, "Wardens of Stone", and at 360x640 their feet stand under the card: the words keep clear of it) */
@media (max-width:479px){${LI}:lang(en)::after{bottom:8px}}
@media (max-width:399px){${CINDER}:lang(en) .nc-name::after{content:var(--hard-small)}}
@media (max-width:389px){${CINDER}:lang(ja) .nc-name::after{content:var(--hard-small)}}
/* a low window held sideways: the flags are a name high and have no room for it; the card has, beside the name */
@media (orientation:landscape) and (max-height:500px){
${ON_FLAG}{display:none}
${CINDER} .nc-name{height:auto}
${IN_CARD}{display:inline-block;margin:0 0 0 8px;padding:0 6px;font-size:var(--t1);line-height:1.3}
}
`;

/** Puts the words on the page, once. → the style element, or null: not a War, or a room of several people. */
export function startHardNations(doc = globalThis.document, demo = globalThis.__wyllsDemo) {
  if (!doc?.head || demo?.war !== true || demo.online) return null;
  const had = doc.getElementById('hard-nations'); if (had) return had;
  const el = doc.createElement('style'); el.id = 'hard-nations'; el.textContent = CSS;
  doc.head.appendChild(el);
  return el;
}
