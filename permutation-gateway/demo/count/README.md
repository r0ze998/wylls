# Play counts

A small counter for the browser demo at `https://r0ze998.github.io/wylls/`. The Pages build posts two events when `PLAY_COUNT_URL` is set (`.github/workflows/pages-demo.yml` sets it to `https://wylls-site.vercel.app/api/play`):

- `start` — a war started
- `finish` — the player reached the result / Mask-Off screen

Each event is `{event, id, ref, ts, lang}`. `id` is a random value in `localStorage` (`wylls-play-id`). `ref` is the first `?ref=` on that browser (`wylls-play-ref`). The page uses `sendBeacon` (then `XMLHttpRequest`), never `fetch`, and ignores failures. A build without `PLAY_COUNT_URL` sends nothing and writes nothing.

The public site's source is not in this repository. `https://wylls-site.vercel.app/` already serves that site, and `/api/play` is not on it. Add `api/play.js` to that project as `api/play.js`. Deploying this directory as the whole project would replace the site that is already there.

## Env vars

Set one pair on the Vercel project. Vercel KV / the Upstash integration sets the first pair.

| Pair | URL | Token |
|---|---|---|
| Vercel KV | `KV_REST_API_URL` | `KV_REST_API_TOKEN` |
| Upstash REST | `UPSTASH_REDIS_REST_URL` | `UPSTASH_REDIS_REST_TOKEN` |

If neither pair is set, `POST` returns `{ok:true, stored:false}` and `GET` returns `{ok:true, configured:false, players:null, finishers:null, days:[]}`. Nothing is written.

## Read the counts

`GET /api/play?days=14` (also `node summary.mjs --days 14` with the env vars in the environment). `players` is the cumulative number of distinct browsers that have started a war, on every stored day, not only the `days` window. `finishers` is the same for the result screen. `days`, newest first, is unique browsers that started and finished on that UTC day, split by `ref`. An empty ref is `-`. Summing `days[].start` counts a browser again on each day; use `players` for the cumulative total. Browser ids are not in the response. `ts` and `lang` are accepted and not stored. The per-day sets expire after 400 days. The cumulative sets are kept.
