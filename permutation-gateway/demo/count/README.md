# Play counts

A small counter for the browser demo at `https://r0ze998.github.io/wylls/`. The Pages build posts two events when `PLAY_COUNT_URL` is set (`.github/workflows/pages-demo.yml` sets it to `https://wylls-site.vercel.app/api/play`):

- `start` — a war started
- `finish` — the player reached the result / Mask-Off screen

Each event is `{event, id, ref, ts, lang}`. `id` is a random value in `localStorage` (`wylls-play-id`). `ref` is the first `?ref=` on that browser (`wylls-play-ref`). The page uses `sendBeacon` (then `XMLHttpRequest`), never `fetch`, and ignores failures. A build without `PLAY_COUNT_URL` sends nothing and writes nothing.

The public site's source is not in this repository (see the note in the pull request). Put `api/play.js` in that Vercel project as `api/play.js`, or deploy this directory as the `wylls-site` project.

## Env vars

Set one pair on the Vercel project. Vercel KV / the Upstash integration sets the first pair.

| Pair | URL | Token |
|---|---|---|
| Vercel KV | `KV_REST_API_URL` | `KV_REST_API_TOKEN` |
| Upstash REST | `UPSTASH_REDIS_REST_URL` | `UPSTASH_REDIS_REST_TOKEN` |

If neither pair is set, `POST` returns `{ok:true, stored:false}` and `GET` returns `{ok:true, configured:false, days:[]}`. Nothing is written.

## Read the counts

`GET /api/play?days=14` (also `node summary.mjs --days 14` with the env vars in the environment). Per day, newest first: unique browsers that started, unique browsers that finished, and the same split by `ref`. An empty ref is `-`. Browser ids are not in the response. The day is the server's UTC day. `ts` and `lang` are accepted and not stored. Sets expire after 400 days.
