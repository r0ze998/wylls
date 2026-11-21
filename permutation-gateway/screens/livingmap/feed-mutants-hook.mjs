// Living map (workstream 07): registers feed-mutants-load.mjs (node --import <this file>). See feed-mutants.mjs.
import { register } from 'node:module';
register('./feed-mutants-load.mjs', import.meta.url);
