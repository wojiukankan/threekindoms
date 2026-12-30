// Node tools use the same sources and map merge as the game.
import { readFileSync } from 'node:fs';
import { readScenario } from '../../engine/core/entity/scenario.js';
import { withBaseMap } from '../../engine/core/entity/pack.js';

export async function readBase() {
  const { data, map, start } = await readScenario(path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url))));
  return { ...withBaseMap(data, map), start };
}
