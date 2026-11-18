// Living map (workstream 07): the page's side of the showcase's script (director.mjs), served by serve.mjs as
// /__lm/director-page.mjs and run before app.mjs when the server was started with --script.
//
// 1. The march book. A sealed march's road is known only to the browser that sealed it: the page keeps it in its march
//    book (frontier/marchbook.mjs, in localStorage). The script sends the viewer's marches from the world's side, so
//    it hands the page the book entries of those marches (GET /__lm/book.json, written in the page's own format). This
//    adds the ones the book does not hold yet; it never changes an entry the page has.
// 2. A tag that says what this is: the orders on this page are given by a script, not by the person looking.
// Nothing here touches a key: the entries carry no seal key (marchbook.mjs refuses such fields) and nothing is signed.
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
