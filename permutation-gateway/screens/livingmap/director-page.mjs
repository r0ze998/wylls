// Living map (workstream 07): the page's side of the showcase's script (director.mjs), served by serve.mjs as
// /__lm/director-page.mjs and run before app.mjs when the server was started with --script.
//
// 1. The march book. A sealed march's road is known only to the browser that sealed it: the page keeps it in its march
//    book (frontier/marchbook.mjs, in localStorage). The script sends the viewer's marches from the world's side, so
//    it hands the page the book entries of those marches (GET /__lm/book.json, written in the page's own format). This
//    adds the ones the book does not hold yet; it never changes an entry the page has.
//    A world that is started again is another world, with the same season and the same wallet: the book the page kept
//    of the last run would be read as this one's — a march of turn 97 stood on the board of turn 42, and the marches
//    of the new run were not drawn (the photographs taken for checkpoint 1). So the book of an earlier run is put away
//    before the page reads it: serve.mjs names the run and the book's key in the two lines below as it serves this
//    file, and the run the book belongs to is kept beside it. In this world every entry of the book is the script's
//    (the viewer has no key and seals nothing), so nothing of a person's is lost.
// 2. A tag that says what this is: the orders on this page are given by a script, not by the person looking.
// Nothing here touches a key: the entries carry no seal key (marchbook.mjs refuses such fields) and nothing is signed.
const RUN = "__LM_RUN__";
const BOOK_KEY = "__LM_BOOK_KEY__";
try {
  // (served as a plain file, the two names are still the placeholders: nothing is put away)
  if (!RUN.startsWith('__LM') && !BOOK_KEY.startsWith('__LM') && BOOK_KEY && localStorage.getItem('lm-run') !== RUN) {
    localStorage.removeItem(BOOK_KEY);
    localStorage.setItem('lm-run', RUN);
  }
} catch { /* storage is closed: the page keeps no book either */ }

const same = (a, b) => String(a.host) === String(b.host) && a.transitSlot === b.transitSlot && a.arriveBell === b.arriveBell;

async function pull() {
  try {
    const r = await fetch('/__lm/book.json', { cache: 'no-store' });
    if (!r.ok) return;
    const { key, entries } = await r.json();
    if (typeof key !== 'string' || !Array.isArray(entries)) return;
    let have = [];
    try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); if (Array.isArray(v)) have = v; } catch { have = []; }
    const fresh = entries.filter(e => !have.some(x => same(x, e)));
    if (fresh.length) localStorage.setItem(key, JSON.stringify([...have, ...fresh]));
  } catch { /* the server is gone, or storage is closed: nothing to add */ }
}

function tag() {
  if (document.getElementById('lm-script-tag')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = '/__lm/director.css';
  document.head.append(link);
  const el = document.createElement('div');
  el.id = 'lm-script-tag';
  el.setAttribute('role', 'note');
  let lang = 'ja';
  try { lang = localStorage.getItem('ps-lang') === 'en' ? 'en' : 'ja'; } catch { lang = 'ja'; }
  el.textContent = lang === 'en' ? 'Sample replay: a script gives this village\'s orders' : '見本の再生：この村の命令は台本が入れています';
  document.body.append(el);
}

pull();
setInterval(pull, 1500);
if (document.body) tag(); else document.addEventListener('DOMContentLoaded', tag, { once: true });
