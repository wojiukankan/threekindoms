// Refresh the compatibility files used by older tools. No writes during game startup.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { readScenario } from '../../engine/core/entity/scenario.js';

const file = path => new URL('../../' + path, import.meta.url);
const { data } = await readScenario(path => JSON.parse(readFileSync(file(path))));
writeFileSync(file('data/game-data.json'), JSON.stringify(data));
copyFileSync(file('database/maps/base-map.json'), file('data/base-map.json'));
