// Node tools use the same sources and map merge as the game.
import { readFileSync } from 'node:fs';
import { readScenario } from '../../engine/core/entity/scenario.js';
import { withBaseMap } from '../../engine/core/entity/pack.js';

export const readOpening = () => readScenario(path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url))));

export async function readBase() {
  const { data, map, start } = await readOpening();
  return { ...withBaseMap(data, map), start };
}
