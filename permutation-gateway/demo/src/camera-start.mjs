// The walletless demo's camera is the REGIONAL one (owner r0ze 2026-12-13 10:38, Civ 7 style): the farthest zoom out is a
// region of the battlefield that fills the screen, the pan stays over the six nations' battlefield, and the World button
// is retired (the bottom-right minimap is the overview). map/camera.mjs REGION / setRegionalCamera. Imported FIRST by
// page-app.mjs, before app.mjs makes the map. Camera only: no rule, record or save changes.
import { setRegionalCamera } from '../../../permutation-server/web/frontier/map/camera.mjs';
setRegionalCamera(true);
