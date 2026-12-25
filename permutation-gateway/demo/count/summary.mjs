#!/usr/bin/env node
// Print the play-count summary. Uses the same env vars as api/play.js.
//   node summary.mjs [--days 14]
import { parseArgs } from 'node:util';
import { handle } from './api/play.js';

const { values } = parseArgs({ options: { days: { type: 'string', default: '14' } } });
const out = await handle({ method: 'GET', url: `/api/play?days=${values.days}` });
console.log(out.body);
if (!JSON.parse(out.body).configured) process.exitCode = 0;
