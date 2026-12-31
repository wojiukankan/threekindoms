import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

// Reuse a project created by another command. Keep custom metadata and unrelated lists.
export function addComponent(dir,kind,id,name=id) {
  const path = join(dir,'bundle.json');
  const meta = existsSync(path) ? JSON.parse(readFileSync(path)) : {id,name,version:'1.0.0'};
  const ids = meta[kind] ??= [];
  if (ids.includes(id)) return;
  ids.push(id);
  writeFileSync(path,JSON.stringify(meta,null,2)+'\n');
}
