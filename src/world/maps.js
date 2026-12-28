import { buildMap } from './mapData.js';
import { buildIsle } from './mapIsle.js';

export const MAPS = { desert: () => ({ id: 'desert', arena: 'town', sky: null, ...buildMap() }), isle: buildIsle };
export const MAP_IDS = Object.keys(MAPS);
export const makeMap = (id) => (MAPS[id] ?? MAPS.desert)();
