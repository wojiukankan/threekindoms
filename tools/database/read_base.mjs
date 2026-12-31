import { readFileSync } from 'node:fs';
import { readScenario } from '../../engine/core/entity/scenario.js';
import { assemble } from '../../engine/core/entity/assembly.js';

function read(path) {
  try { return JSON.parse(readFileSync(new URL('../../'+path,import.meta.url))); }
  catch(error) { if (error.code!=='ENOENT' || !path.startsWith('mods/')) throw error; }
}
export const readOpening = () => readScenario(read);
export const readContent = options => assemble(read,options);
export const readBase = async () => (await readContent()).data;
