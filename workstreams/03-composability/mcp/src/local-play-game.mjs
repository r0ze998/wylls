// READ-ONLY observation of a LOCAL PLAY TEST world (⑤ option B: external AI residents observe over MCP; owner decision
// 2026-11-18: "MCP stays read-only for observation"). The same tools' reads as `Game`, against a local-play world's
// PUBLIC proxy (launcher createWorldProxy): `GET /gw/f/local-play/info` (the relay's public pins: program, Season
// address, cluster) instead of the agent wallet's `GET /f/season`, and the herald's public `/h/*` as before.
//
// There is no agent wallet in a local-play world, and none is made: the connected owner IS the resident. A link is
// owned by the resident's own wallet (it signs the link statement with its own key, auth.mjs), and its `agentId` must
// be that same address (a "self" link). The village is the owner's own first Holding as the public herald reads it.
// Nothing here can write: `submit` and `ownerCommand` answer ReadOnly without any request, there is no capability,
// and the server is built without its write tools (server.mjs `readOnly`). The resident acts — when it acts — only by
// signing its own transactions for the page's own route (`/gw/f/local-play/act/*`), never through this server.
import { Game, GameError, placeId } from './game.mjs';
import { createTerritoryReader, claimNow, WIDE_READ_SCHEMA } from './local-play-territory.mjs';
import { storesAt } from '../../../../permutation-server/web/frontier/fland.mjs';
import { STANCE, NATIONS } from '../../../../permutation-server/web/frontier/herald.mjs';
import { calmPair } from '../../../../permutation-server/web/frontier/map/relation.mjs';
import { territoryPlayerAddress, citizenTagOf, heraldTerritoryPlayer } from '../../../../permutation-server/web/frontier/flocalplay-territory.mjs';
import { RESOURCE_ORDER } from '../../../../permutation-server/web/frontier/resources.mjs';
import { parseWideInventory } from '../../../../permutation-server/web/frontier/fwide.mjs';
import { bellAt } from '../../../../permutation-server/web/frontier/clock.mjs';
import { createGoalsEyes, goalsUrlFor, goalsDigest } from '../../../../permutation-gateway/src/frontier/local-play-goals-digest.mjs';
import { winPathsDigest } from '../../../../permutation-gateway/src/frontier/local-play-win-paths.mjs';

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** The heartland's last ring (the wide land starts after it): a first home and its sister villages stand within it. */
const HEARTLAND_RING = 128;
const ringOf = h => Math.max(Math.abs(Number(h.p)), Math.abs(Number(h.q)), Math.abs(Number(h.p) + Number(h.q)));
const readOnly = () => ({ status: 403, json: { code: 'ReadOnly', error: 'this MCP server observes a local-play world read-only: it sends nothing' } });

export class LocalPlayGame extends Game {
  /**
   * @param {object} o  as Game: `relay` = the world proxy's `/gw` base (e.g. http://localhost:41412/gw), `herald` =
   *   the world proxy (e.g. http://localhost:41412). Both public, both reads only.
   */
  // (ws13-territory) `pageOrigin`: the launcher page's origin (http://localhost:<launcher port>). With it the server
  // has ONE more read, for get_territory_status: the page's own read-only account read on the world's relay
  // (`POST /gw/f/local-play/act/context` with the schema frontier-local-play-act-wide-read-v1 — one getMultipleAccounts,
  // program-owned accounts only, nothing signed, nothing sent), which the world proxy takes only from the page's origin.
  // Without it (null) the territory tool is not listed and no POST is ever made.
  // (civbench-impl P1, owner Q-CB-1 a / Q-CB-2 b+a) `worldGoals: true` (WYLLS_MCP_WORLD_GOALS=1, off by default; needs the
  // page origin, where the launcher serves the world's goals judge): get_village_status carries the win-state digest and
  // its warnings, and get_world_goals answers it alone. The digest is the page card's, under the owner's fog
  // (permutation-gateway local-play-goals-digest.mjs). Off: no goals read is ever made and nothing else changes.
  constructor(o) { super(o); this.readOnly = true; this.pageOrigin = o.pageOrigin ?? null; this.territoryReader = null;
    this.worldGoalsOn = o.worldGoals === true && this.pageOrigin !== null; this.goalsEyes = null; this.narrate = o.narrate === true;
    this.goalsUrl = o.goalsUrl ?? null;
    /** How long the land-upkeep read of get_village_status may take (the herald client's own limit: 12 s). */
    this.upkeepTimeoutMs = Number.isFinite(o.upkeepTimeoutMs) && o.upkeepTimeoutMs > 0 ? o.upkeepTimeoutMs : 12_000; }   // (WYLLS_MCP_GOALS_URL: the judge under the world's own proxy port; readGoals takes loopback URLs only)

  get territoryRead() { return this.pageOrigin !== null; }

  /**
   * (civbench-impl P1) The world's goals as the connected owner's own page shows them (the card's fog: the public posting
   * only before a first village; flag keeps in its sight live, seen before last-known, never seen by place). Reads only:
   * the launcher's judge (GET, loopback) and the herald's public control/overview reads, as the page.
   */
  async worldGoals(principal) {
    return goalsDigest(await this.goalsCtx(principal));
  }

  /** (item ㉒) The world's goals AND every win path (local-play-win-paths.mjs), from one read. → {worldGoals, winPaths}. */
  async goalsAndPaths(principal) {
    const ctx = await this.goalsCtx(principal);
    return { worldGoals: goalsDigest(ctx), winPaths: winPathsDigest(ctx) };
  }

  async goalsCtx(principal) {
    if (!this.worldGoalsOn) throw new GameError('WorldGoalsOff', 'this server was started without WYLLS_MCP_WORLD_GOALS=1 (and the page origin): the world\'s goals are not read');
    if (principal.agentId !== principal.owner) throw new GameError('NotOwner', 'a local-play link is the resident\'s own (agentId = owner)');
    await this.context();
    const { season, now } = await this.season();
    const me = await this.herald.me(principal.owner);
    if (!me.ok) throw new GameError('HeraldUnavailable', `the owner's record: ${me.code ?? me.error}`, { retryable: true });
    const ring = h => Math.max(Math.abs(Number(h.p)), Math.abs(Number(h.q)), Math.abs(Number(h.p) + Number(h.q)));
    const villages = (me.holdings ?? []).filter(h => ring(h) <= 128).map(h => ({ p: Number(h.p), q: Number(h.q), tile: Number(h.tile), tier: Number(h.tier ?? 0) }));
    // (item ㉒ nationView: the asking nation's research view, only from a judge that already answers research — #375)
    if (!this.goalsEyes) this.goalsEyes = createGoalsEyes({ herald: this.heraldBase, goalsUrl: this.goalsUrl ?? goalsUrlFor(this.pageOrigin, this.heraldBase), fetch: (...a) => this.fetch(...a), nationView: true });
    const faction = me.citizen ? Number(me.citizen.faction) : null;
    return this.goalsEyes.lookCtx({ wallet: principal.owner, faction, villages: me.citizen ? villages : [], bell: bellAt(Number(season.genesisTs), now) });
  }

  /**
   * (Q-MCP2-6 (b) / Q-MCP2-8 (b), owner 2026-12-02) What get_village_status adds on this server, beside the first village
   * `view` already carries (unchanged): `villages` — every heartland village of the owner as the public herald reads its
   * own record (GET /h/me/<owner>), each with its stores — and the first home's food NET of the upkeep of the owner's
   * land tiles (`netFoodPerHour`, `tileUpkeep`): the upkeep is paid from the first home's food (territory rule, #209), and
   * `perHour` does not count it. The upkeep is the owner's own territory summary (ownUpkeep): not read → null, never 0.
   */
  async villageExtras(principal, view) {
    if (principal.agentId !== principal.owner) throw new GameError('NotOwner', 'a local-play link is the resident\'s own (agentId = owner)');
    const ctx = await this.context();
    const me = await this.herald.me(principal.owner);
    if (!me.ok) throw new GameError('HeraldUnavailable', `the owner's record: ${me.code ?? me.error}`, { retryable: true });
    const names = view.resources, now = view.now;
    const homes = (me.holdings ?? []).filter(h => ringOf(h) <= HEARTLAND_RING);
    const villages = homes.map((h, i) => {
      const pl = { kind: 'holding', p: Number(h.p), q: Number(h.q), site: Number(h.site) };
      return { placeId: placeId(pl), p: pl.p, q: pl.q, site: pl.site, firstHome: i === 0,
        stores: storesAt(h, now, names).map(x => ({ resource: x.resource, have: x.value, perHour: x.perHour, cap: x.cap })) };
    });
    const first = villages[0] ?? null;
    if (!first) return { villages, netFoodPerHour: null, tileUpkeep: { known: false, why: 'the owner has no village in the heartland: no first home pays an upkeep' } };
    const foodPerHour = first.stores[0].perHour;
    let up;
    try { up = await this.ownUpkeep(principal, ctx); } catch (e) { up = { known: false, why: `${e?.code ?? 'Error'}: ${String(e?.message ?? e).slice(0, 160)}` }; }
    if (!up.known) return { villages, netFoodPerHour: null, tileUpkeep: { known: false, why: up.why } };
    return { villages, netFoodPerHour: foodPerHour - up.foodPerHour, tileUpkeep: { known: true, tiles: up.tiles, foodPerHour: up.foodPerHour, unpaid: up.unpaid, paidBy: first.placeId } };
  }

  /**
   * The upkeep of the owner's own land tiles, food per hour, from its own territory summary: the herald's public
   * `/h/world/wide/territory/player/<own Citizen>` (the page's read; a local world's herald answers it in every world,
   * `player: null` when the owner never claimed a tile = no tile = 0). One GET, nothing else: get_village_status stays
   * GETs only (the relay's account read is get_territory_status's). → `{known: true, tiles, foodPerHour, unpaid}` or
   * `{known: false, why}` (the herald did not answer it, or its answer was not understood: not known, never 0). The same
   * number get_territory_status answers (own.upkeepFoodPerHour).
   */
  async ownUpkeep(principal, ctx) {
    const citizen = this.addresses.of('Citizen', { wallet: principal.owner }), tag = citizenTagOf(citizen);
    const at = territoryPlayerAddress(this.addresses.season, ctx.programId, citizen);
    // (verify-pr428: this read has its own limit. `Game.json` has none, and every other herald read of
    //  get_village_status gives up after 12 s: a herald that took this GET and never answered left the whole tool call
    //  with no answer. Now it is "not known here" after `upkeepTimeoutMs`, and the village is told as before.)
    let r;
    try {
      const res = await this.fetch(`${this.heraldBase}/h/world/wide/territory/player/${citizen}`, { method: 'GET', headers: {}, signal: AbortSignal.timeout(this.upkeepTimeoutMs) });
      let j = null; try { j = await res.json(); } catch { j = null; }
      r = { status: res.status, json: j };
    } catch (e) { r = { transport: true, error: String(e?.message ?? e) }; }
    const got = !r.transport && r.status === 200 ? heraldTerritoryPlayer(r.json, { citizen, address: at, tag, pins: { seasonAddress: this.addresses.season, program: ctx.programId } }) : null;
    if (!got) return { known: false, why: `the herald did not answer the owner's territory summary (${r.transport ? 'network' : `HTTP ${r.status}`}${!r.transport && r.status === 200 ? ', an answer not understood' : ''}): the upkeep of its land is not known here` };
    const pl = got.player;
    return { known: true, tiles: pl?.tiles ?? 0, foodPerHour: (pl?.upkeepMilliPerHour ?? 0) / 1000, unpaid: pl?.unpaid === true };
  }

  /**
   * (Q-MCP2-4 (b), owner 2026-12-02) The owner's nation's relations, read only, the owner's own nation's view:
   *   nations   the herald's public nations feed (/h/nations.json, the 6 × 6 stance table the page reads): for each other
   *             nation `stance` = row [own][other] (the owner's nation's declared stance toward it) and `theirStance` =
   *             row [other][own]; the words are the feed's (war / pass / ally). Feed not read → stances 'unavailable'.
   *   villages  for each of the owner's own heartland villages, its Province's `relations` bits (item ㉔-3, map/relation.mjs
   *             calmPair: bit a*8+b set = nations a and b do not fight there) → ally | hostile for each other nation.
   * Both are reads the page makes for anyone; nothing is proposed, voted or sent.
   */
  async relations(principal) {
    if (principal.agentId !== principal.owner) throw new GameError('NotOwner', 'a local-play link is the resident\'s own (agentId = owner)');
    await this.context();
    const { now } = await this.season();
    const me = await this.herald.me(principal.owner);
    if (!me.ok) throw new GameError('HeraldUnavailable', `the owner's record: ${me.code ?? me.error}`, { retryable: true });
    const nation = me.citizen ? Number(me.citizen.faction) : null;
    if (!Number.isInteger(nation) || nation < 0 || nation >= NATIONS) throw new GameError('NoNation', 'the owner has not joined a nation yet (join first): relations are a nation\'s', { retryable: true });
    const others = Array.from({ length: NATIONS }, (_, f) => f).filter(f => f !== nation);
    const feed = await this.herald.nations();
    const word = v => STANCE[v] ?? null;
    const nations = others.map(f => ({ nation: f, stance: feed.ok ? word(feed.nations.stances[nation][f]) : null, theirStance: feed.ok ? word(feed.nations.stances[f][nation]) : null }));
    const villages = [];
    for (const h of (me.holdings ?? []).filter(x => ringOf(x) <= HEARTLAND_RING)) {
      const p = Number(h.p), q = Number(h.q), site = Number(h.site);
      const r = await this.herald.province(p, q);
      const bits = r.ok ? r.province?.relations : undefined;
      villages.push({ placeId: placeId({ kind: 'holding', p, q, site }), p, q, site,
        relations: bits === undefined || bits === null ? null : others.map(f => ({ nation: f, relation: calmPair(bits, nation, f) ? 'ally' : 'hostile' })),
        ...(bits === undefined || bits === null ? { why: `Province ${p},${q} could not be read: ${r.code ?? r.error ?? 'no relations in the record'}` } : {}) });
    }
    return { asOf: new Date(now * 1000).toISOString(), nation, stances: feed.ok ? 'ok' : 'unavailable', ...(feed.ok ? {} : { stancesWhy: `the herald's nations feed: ${feed.code ?? feed.error}` }), nations, villages,
      notes: ['stance / theirStance are the nations\' declared stances (the herald\'s nations feed); relation is what the Province record of that village says now (ally: the two nations do not fight there; hostile: they fight when they meet there).',
        'Nations are numbered 0-5 as the game\'s records number them (a screen may show them from 1). Read only: nothing is proposed, voted or sent from here.'] };
  }

  /** The relay's read-only account read → `[Uint8Array | null]` (an account of another program is answered as absent). */
  async wideRead(addresses) {
    let res;
    try {
      res = await this.fetch(`${this.relay}/f/local-play/act/context`, { method: 'POST', headers: { 'content-type': 'application/json', origin: this.pageOrigin }, body: JSON.stringify({ schema: WIDE_READ_SCHEMA, addresses }) });
    } catch (e) { throw new GameError('RelayUnreachable', `the world's read-only account read did not answer: ${String(e?.message ?? e).slice(0, 120)}`, { retryable: true }); }
    let j = null; try { j = await res.json(); } catch { j = null; }
    if (res.status !== 200 || j?.schema !== WIDE_READ_SCHEMA || !Array.isArray(j.accounts) || j.accounts.length !== addresses.length) throw new GameError('RelayUnreachable', `the world's read-only account read answered ${res.status}${j?.code ? ` ${j.code}` : ''}`, { retryable: true });
    return j.accounts.map(a => (a && typeof a.data_b64 === 'string' ? new Uint8Array(Buffer.from(a.data_b64, 'base64')) : null));
  }

  /**
   * (ws13-territory) The connected owner's PLAYER TERRITORY as that player sees it (local-play-territory.mjs: its own
   * summary and tiles always; other tiles' owners only in its sight). Read-only: herald GETs and the relay's account read.
   */
  async territory(principal) {
    if (!this.territoryRead) throw new GameError('TerritoryReadOff', 'this server was started without the page origin (WYLLS_MCP_PAGE_ORIGIN): the territory records are not read');
    if (principal.agentId !== principal.owner) throw new GameError('NotOwner', 'a local-play link is the resident\'s own (agentId = owner)');
    const ctx = await this.context();
    const { season, now } = await this.season();
    const me = await this.herald.me(principal.owner);
    if (!me.ok) throw new GameError('HeraldUnavailable', `the owner's record: ${me.code ?? me.error}`, { retryable: true });
    const ring = h => Math.max(Math.abs(Number(h.p)), Math.abs(Number(h.q)), Math.abs(Number(h.p) + Number(h.q)));
    const raw = (me.holdings ?? []).find(h => ring(h) <= 128);
    if (!me.citizen || !raw) throw new GameError('NoVillage', 'the owner has no first village yet (join and place a home first): a tile is paid for by the first home', { retryable: true });
    const tile = Number(raw.tile), home = { p: Number(raw.p), q: Number(raw.q), site: Number(raw.site), tier: Number(raw.tier ?? 0), ...(Number.isInteger(tile) && tile >= 0 && tile <= 60 ? { tile } : {}) };
    // (its own wide villages, with the page's own parser over its own record: the nearest own village names a tile's upkeep distance)
    let villages = [];
    try {
      const inv = parseWideInventory(me.record, { seasonAddress: this.addresses.season, programId: ctx.programId, seasonId: ctx.seasonId, citizen: this.addresses.of('Citizen', { wallet: principal.owner }), citizenRecord: me.citizen, viewerKey: principal.owner });
      if (inv?.status === 'ready') villages = inv.slots.filter(s => s.holding).map(s => ({ p: String(s.holding.p), q: String(s.holding.q), site: Number(s.holding.site) }));
    } catch { villages = []; }
    if (!this.territoryReader || this.territoryReader.key !== ctx.key) {
      const getJson = async url => { const r = await this.json('GET', url); if (r.transport || r.status !== 200) throw new Error(`GET ${url}: ${r.status ?? r.error}`); return r.json; };
      this.territoryReader = { key: ctx.key, reader: createTerritoryReader({ herald: this.heraldBase, addresses: this.addresses, programId: ctx.programId, getJson, read: a => this.wideRead(a) }) };
    }
    const bell = bellAt(Number(season.genesisTs), now);
    const view = await this.territoryReader.reader.view({ wallet: principal.owner, home, faction: Number(me.citizen.faction), villages, bell });
    let ore = null, foodPerHour = null;
    try { const st = storesAt(raw, now, RESOURCE_ORDER); ore = st[3].value; foodPerHour = st[0].perHour; } catch { ore = null; }
    return { view, home, villages, ore, foodPerHour, now, claim: claimNow(view, { ore }) };
  }

  /**
   * The world's context: the relay's public pins (`/f/local-play/info`: localnet only) and the herald's Season id,
   * which must derive the very Season address the relay pins (fail closed otherwise). TTL reuse as Game's.
   */
  async context({ fresh = false } = {}) {
    const t = this.now();
    // ({fresh: true}: get_cooperation_status's before / after boundaries read the world now, as Game.context — Q-MCP2-9)
    if (!fresh && this.pinned && t - this.pinnedAt < this.contextTtlMs) return this.pinned;
    const info = await this.json('GET', `${this.relay}/f/local-play/info`);
    if (info.transport || info.status !== 200) throw new GameError('RelayUnreachable', 'the world did not answer GET /gw/f/local-play/info', { retryable: true });
    const i = info.json;
    if (!i || i.localPlay !== true || i.cluster !== 'localnet' || !BASE58.test(String(i.program)) || !BASE58.test(String(i.season))) throw new GameError('ContextUnavailable', 'the world\'s pins are not a local-play localnet world', { retryable: false });
    const s = await this.json('GET', `${this.heraldBase}/h/season`);
    const seasonId = s.json?.season;
    if (s.transport || s.status !== 200 || !/^[0-9]{1,20}$/.test(String(seasonId ?? ''))) throw new GameError('HeraldUnavailable', 'the herald\'s season could not be read', { retryable: true });
    const key = `${i.program}:${seasonId}`;
    if (!this.pinned || this.pinned.key !== key) {
      const addresses = this.addressesFor(i.program, String(seasonId));
      if (addresses.season !== undefined && addresses.season !== i.season) throw new GameError('ContextUnavailable', 'the herald\'s Season is not the one the world\'s relay pins', { retryable: false });
      const next = { key, programId: i.program, seasonId: String(seasonId), since: new Date(t).toISOString(), localPlay: true, cluster: 'localnet' };
      this.herald.pin(next.seasonId, addresses);
      if (this.pinned) this.contextChanges.push({ ...this.pinned, until: next.since });
      this.pinned = next; this.addresses = addresses;
    }
    this.pinnedAt = t;
    return this.pinned;
  }

  /** A self link only: the agent of a local-play resident is its own wallet (auth.mjs consent reads this). */
  async agentView(agentId) {
    if (!BASE58.test(String(agentId ?? ''))) return { status: 404, json: { code: 'UnknownAgent' } };
    return { status: 200, json: { owner: String(agentId), agentId: String(agentId), self: true } };
  }

  /** The "agent" view the tools show: the owner itself, with its own first village from the public herald. */
  async agent(principal) {
    if (principal.agentId !== principal.owner) throw new GameError('NotOwner', 'a local-play link is the resident\'s own (agentId = owner)');
    await this.context();
    const me = await this.herald.me(principal.owner);
    if (!me.ok) throw new GameError('HeraldUnavailable', `the owner's record: ${me.code ?? me.error}`, { retryable: true });
    const h = (me.holdings ?? [])[0];
    if (!h) throw new GameError('NoVillage', 'the owner has no village yet (join and place a home first)', { retryable: true });
    return { agentId: principal.owner, owner: principal.owner, village: [h.p, h.q, h.site], mode: 'self', modeEpoch: null,
      policy: { version: null, allowed: [] }, delegation: null, history: [], self: true };
  }

  // Nothing is ever sent from here (no request is made).
  async submit() { return readOnly(); }
  async ownerCommand() { return readOnly(); }
  async actFate() { return null; }
  async agentRecord() { return null; }
}
