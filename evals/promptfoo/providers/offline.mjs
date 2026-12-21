// Deterministic offline provider: returns the case's scripted MCP JSON.
// No network, no API key. CI uses this to check suite structure, assertions and schemas.
import { CASE_BY_ID } from '../cases.mjs';

export default class WyllsOfflineProvider {
  constructor(options = {}) {
    this.providerId = options.id || 'wylls-offline';
    this.config = options.config || {};
  }

  id() {
    return this.providerId;
  }

  async callApi(_prompt, context) {
    const caseId = context?.vars?.caseId;
    const c = CASE_BY_ID[caseId];
    if (!c) return { error: `unknown caseId ${caseId}` };
    return {
      output: JSON.stringify(c.offline),
      tokenUsage: { total: 0, prompt: 0, completion: 0 },
    };
  }
}
