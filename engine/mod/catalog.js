import { components } from './bundle.js';

// The game, save editor and Node tools use the same logical paths. Manifests
// supply physical directories; changing a bundle folder never changes save IDs.
export function createCatalog(rows) {
  const roots = new Map();
  const indices = new Map([
    ['maps/index.json',[]], ['scenarios/index.json',[]],
    ['mods/index.json',[]], ['mods/plugins.json',[]],
  ]);
  for (const {folder,meta} of rows) {
    for (const {kind,id,root} of components(meta)) {
      const dir = folder+'/'+root.slice(0,root.lastIndexOf('/'));
      if (kind==='mod') {
        indices.get('mods/plugins.json').push(dir);
        continue;
      }
      if (kind==='ruleset') continue; // Static rules are imported synchronously.
      const type = kind==='pack' ? 'mods' : kind+'s';
      roots.set(type+'/'+id,'mods/'+dir);
      const {name,version,author}=meta;
      indices.get(type+'/index.json').push(kind==='pack' ? {id,name:name??id,version,author} : id);
    }
  }
  function resolve(path) {
    const split = path.indexOf('/',path.indexOf('/')+1);
    if (split<0) return path;
    const dir = roots.get(path.slice(0,split));
    return dir ? dir+path.slice(split) : path;
  }
  const index = path => indices.get(path);
  const reader = read => path => index(path) ?? read(resolve(path));
  return {index,resolve,reader};
}

export async function readCatalog(read,report=console.warn) {
  const dirs = await read('mods/index.json');
  const rows = await Promise.all(dirs.map(async folder=>{
    try {
      const meta = await read('mods/'+folder+'/bundle.json');
      components(meta);
      return {folder,meta};
    } catch (error) { report(error,folder); }
  }));
  return createCatalog(rows.filter(Boolean));
}

// Temporary path table while the source folders move in C05–C12.
export const moves = {'scenarios/sample-32':'mods/sample-32/scenarios/sample-32','maps/sample-32':'mods/sample-32/maps/sample-32','scenarios/sample-10':'mods/sample-10/scenarios/sample-10','maps/sample-10':'mods/sample-10/maps/sample-10','scenarios/vanilla-189':'mods/vanilla/scenarios/vanilla-189','maps/vanilla-30':'mods/vanilla/maps/vanilla-30','mods/sample-cities':'mods/sample-cities/packs/sample-cities'};
export function movingCatalog() {
  const resolve=path=>path.replace(/^[^/]+\/[^/]+/,dir=>moves[dir]??dir);
  return {resolve,reader:read=>path=>read(resolve(path))};
}
export const builtins = async () => movingCatalog();
