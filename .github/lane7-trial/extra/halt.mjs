// halt.mjs   how wide Chrome says a Japanese line is that ends with a full-width closing bracket, at every width around its own
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
const b = await chromium.launch(muted({ headless: true })), page = await b.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
await page.setContent('<!doctype html><html lang="ja"><body></body></html>');
const rows = await page.evaluate(() => ['この村あての依頼を読み込めませんでした（HTTP503）', 'この村あての依頼を読み込めませんでしたHTTP503'].flatMap(text => ['', 'word-break: auto-phrase', 'text-spacing-trim: space-all'].map(css => {
  const p = document.createElement('p'); p.style.cssText = `font: 400 15px system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; margin: 0; width: max-content; ${css}`; p.textContent = text; document.body.append(p);
  const full = p.getBoundingClientRect().width, g = document.createRange(), at = []; g.selectNodeContents(p);
  for (let w = Math.ceil(full) + 1; w > full - 12; w--) { p.style.width = `${w}px`; const r = [...g.getClientRects()]; at.push(`${w}: ${r.length} line(s), scrollWidth ${p.scrollWidth}, words end at ${Math.max(...r.map(x => x.right)).toFixed(1)}`); }
  p.remove(); return `${text.slice(-9)} [${css || 'as it is'}] full ${full.toFixed(1)}\n   ${at.join('\n   ')}`;
})));
console.log(rows.join('\n')); await b.close();
