import {readFileSync} from 'node:fs';
import {createCatalog} from '../../engine/mod/catalog.js';

const read=path=>JSON.parse(readFileSync(new URL('../../mods/'+path,import.meta.url)));
export const catalog = createCatalog(read('index.json').map(folder=>({
  folder,meta:read(folder+'/bundle.json'),
})));
