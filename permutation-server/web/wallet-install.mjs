// Where to get a wallet when none is installed (wallet.mjs re-exports it). On its own, with no import: a screen that only
// lists these links (frontier/screens/join.mjs) reads nothing else of wallet.mjs.
export const INSTALL = Object.freeze([
  { name: 'Phantom', url: 'https://phantom.com/download' },
  { name: 'Solflare', url: 'https://solflare.com/download' },
  { name: 'Backpack', url: 'https://backpack.app/downloads' },
]);
