// node --import <here>/hook.mjs --test <check>.screen.mjs   the same screen check, unchanged, in Playwright's WebKit (the engine of Safari).
// Nothing in the repository is changed: the loader hands the check a `chromium` that starts WebKit (pw.mjs) and names the page wylls.localhost.
import { register } from 'node:module';
register('./loader.mjs', import.meta.url);
