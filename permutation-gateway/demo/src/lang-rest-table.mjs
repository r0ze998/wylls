// first-load-trim: the lazy part of the old server pages' English dictionaries (src/langsplit.mjs). In this source file it
// is empty — unbundled, every dictionary is whole in lang.mjs —; demo/build.mjs writes the demo bundle's copy: the keys
// the game page never asks for, by dictionary ({ lobby: { 'Japanese key': 'English' }, … }), and the chunk's mark.
export const mark = '__wyllsLangRest';
export default {};
