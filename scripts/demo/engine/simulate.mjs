// A free dry-run of the resident's own promise log. Uses the mock provider and commit.mjs.
// No world, no network, no key. The lines match runner.mjs (decide / act / commit).
import { modelProvider, mockComplete } from '../../../workstreams/13-citizens/resident/local/model.mjs';
import { expire, take, landed, openView } from '../../../workstreams/13-citizens/resident/local/commit.mjs';

const ORDERS = ['Join', 'PlaceHome', 'Harvest', 'Build', 'Train', 'Muster'];

export async function simulateResident({ model = 'mock', nation = 0, turns = 12, maxCalls = 150 } = {}) {
  const lines = [];
  const log = (step, extra) => lines.push({ step, ...extra });
  const st = {};
  const provider = modelProvider({ complete: mockComplete(), name: 'ws13-mock (no model, no charge)', charges: false, maxCalls });
  const candidates = [
    { id: 'harvest:0', held: false, score: 1, order: { name: 'Harvest', fields: {} }, why: 'harvest' },
    { id: 'train:0', held: false, score: 0.9, order: { name: 'Train', fields: { count: 100 } }, why: 'train' },
  ];
  log('start', { nation, provider: 'mock', model, charge: false });
  for (let bell = 1; bell <= turns; bell++) {
    for (const m of expire(st, bell)) log('commit', { what: 'missed', bell, id: m.id, order: m.order, dueTurn: m.dueTurn });
    const answer = await provider.ask({ candidates, obs: { bell, faction: nation, commitments: openView(st, bell) } });
    const taken = take(st, answer, { bell, orders: ORDERS });
    for (const m of taken.made) log('commit', { what: 'made', bell, id: m.id, order: m.order, dueTurn: m.dueTurn });
    const cand = candidates.find(c => c.id === answer.choice);
    if (!cand) log('decide', { bell, choice: 'wait', why: answer.why, by: provider.name });
    else {
      log('decide', { bell, choice: cand.id, order: cand.order.name, fields: cand.order.fields, why: answer.why, by: provider.name });
      log('act', { bell, order: cand.order.name, fields: cand.order.fields, outcome: 'landed' });
      const kept = landed(st, cand.order, bell);
      if (kept) log('commit', { what: 'kept', bell, id: kept.id, order: kept.order, lag: kept.lag });
    }
  }
  return { model, nation, lines };
}
