// English for the live page's own parts that the walletless demo never loads (web/frontier/devnetnotice.mjs). Japanese
// is the source language, inline in the module. Not one of lang.mjs's eager groups: the module that uses these keys merges
// them at its own load (lang.mjs addEnglish), so the demo's first-load dictionaries are unchanged (v1-devnet-notice).
export default {
  // (owner Q-OPS-1 (a) 2026-12-19, reports/v1-ops-prep.md §6.1: the short test-network notice, three facts only)
  'この世界は、テスト用ネットワーク（Solana devnet）で動いている試験運用版です。ゲームの中の物・記録・テスト用 SOL にお金としての価値はなく、換金も賞金もありません。世界は予告なく止まったり、最初からやり直しになったりすることがあります。':
    'This world is a trial that runs on a test network (Solana devnet). Things, records and test SOL in it have no money value: nothing can be cashed out and there are no prizes. The world may stop or start over without notice.',
  // (the same facts for a guest who came from the walletless demo: no crypto words in a guest's lines — item 25-2, r0ze 2026-12-07)
  'この世界は、テスト用の試験運用版です。ゲームの中の物や記録にお金としての価値はなく、換金も賞金もありません。世界は予告なく止まったり、最初からやり直しになったりすることがあります。':
    'This world is a test trial. Things and records in it have no money value: nothing can be cashed out and there are no prizes. The world may stop or start over without notice.',
  'テスト用の世界について': 'About this test world',
  // (launch lane 9: the two draft pages, terms.html and privacy.html)
  '利用規約（下書き）': 'Terms (draft)',
  'プライバシー（下書き）': 'Privacy (draft)',
  // (for screen readers: the words on the link, then what it does)
  '利用規約（下書き）、新しいタブで開きます': 'Terms (draft), opens in a new tab',
  'プライバシー（下書き）、新しいタブで開きます': 'Privacy (draft), opens in a new tab',
};
