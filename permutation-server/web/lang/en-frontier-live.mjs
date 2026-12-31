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
  // (launch-lane7, 2026-12-30: the nation card, screens/join.mjs `backSays`, `backKeys`, `offKeys`, in the states that only this page has: who used a key app of their own here before and comes back
  //  without it, or with it by the demo's link, and an app that cannot be used from a page)
  '前に使っていた {0} が、いまは見つかりません。': 'You used {0} here before. It is not found now.',
  '前に使っていた {0} が、いまは devnet になっていません。': 'You used {0} here before. It is not on devnet now.',
  '前に使っていた {0} が、いまはこのページから使えません。': 'You used {0} here before. It cannot be used from this page now.',
  '前に {0} を使っていました。': 'You used {0} here before.',
  '{0} を開いてから、ページを読み込み直してください。': 'Open {0}, then reload the page.',
  'devnet に切り替えてから、ページを読み込み直してください。': 'Switch it to devnet, then reload the page.',
  '{0} を使わずに新しく始める': 'Begin anew without {0}',
  '前の村があれば、新しく始めても消えません。ただし、このブラウザには、そこへ戻るボタンがなくなります。': 'If you had a village, beginning anew does not remove it, but this browser then has no button back to it.',
  '{0}は、このページからは使えません': '{0} cannot be used from this page',
};
