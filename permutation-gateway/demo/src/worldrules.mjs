// What a saved world is made again from (lane 6 of the launch work, 2026-12-29). build.mjs bundles this file for its hash and for
// nothing else: no page loads it. The hash, with the two files the world is completed from (demo-mapchanges.js, demo-pacts.js), the
// parts of boot.mjs between its `world-rules` marks and the world's three times, is the number a save is known by (`world` in save.mjs).
// So a change of the rules starts the saved games over, as it must, and a repair of the page's own script round the world — how it is
// saved, how the page's reads are answered — takes nobody's game away. Until then the number was the hash of the whole script.
export { createLive } from '../../screens/liveworld.mjs';
export { viewer } from '../../screens/world.mjs';
// (what each answer of the replay is compared by: another digest is another format)
export { digest } from './save.mjs';
