import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readScenario } from '../../engine/core/entity/scenario.js';
import { assemble } from '../../engine/core/entity/assembly.js';
import { catalog } from '../mods/catalog.mjs';

export const root = fileURLToPath(new URL('../../',import.meta.url));
export function resolvePath(path) {
  const resolved = catalog.resolve(path);
  // Let authors check a newly created component before publishing the index.
  if (resolved===path && /^(maps|scenarios)\/[^/]+\//.test(path) && !existsSync(join(root,path))) return 'mods/'+path.split('/')[1]+'/'+path;
  return resolved;
}
export function componentDir(folder,id) {
  const manifest=folder.slice(0,-1)+'.json';
  return dirname(join(root,resolvePath(folder+'/'+id+'/'+manifest)));
}
export function read(path) {
  try { return catalog.index(path) ?? JSON.parse(readFileSync(join(root,resolvePath(path)))); }
  catch(error) { if (error.code!=='ENOENT' || !path.startsWith('mods/')) throw error; }
}
export const readOpening = id => readScenario(read,id);
export const readContent = options => assemble(read,options);
export const readBase = async () => (await readContent()).data;
