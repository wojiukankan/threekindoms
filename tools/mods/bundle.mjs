import {readFileSync, readdirSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join, resolve, relative, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {components} from '../../engine/mod/bundle.js';
import {unpack} from '../../engine/mod/archive.js';
import {zipOf} from './zip.mjs';

// Source directories can be the author's project or the game checkout.
// Only include listed components. Never execute scripts during validation.
export function buildBundle(meta,root,out,locate=dir=>join(root,dir)) {
  const files={'bundle.json':Buffer.from(JSON.stringify(meta,null,2))};
  for (const {root:path} of components(meta)) {
    const dir=dirname(path);
    const source=locate(dir);
    const names=readdirSync(source,{recursive:true,withFileTypes:true})
      .filter(e=>e.isFile()).map(e=>relative(source,join(e.parentPath,e.name))).sort();
    for (const name of names) {
      if (name.split(sep).some(part=>part.startsWith('.'))) continue;
      files[[...dir.split(sep),...name.split(sep)].join('/')]=readFileSync(join(source,name));
    }
  }
  const bytes=zipOf(files);
  unpack(bytes);
  if (out) {
    mkdirSync(dirname(out),{recursive:true});
    writeFileSync(out,bytes);
  }
  return bytes;
}

export function singleBundle(folder,id,root,out) {
  const kind=folder.slice(0,-1);
  const meta=JSON.parse(readFileSync(join(root,id,kind+'.json')));
  const bundleId=kind+'-'+id;
  return buildBundle({id:bundleId.length<=64?bundleId:id,version:meta.version,[folder]:[id]},root,out,()=>join(root,id));
}

function main([command,file,out,root]) {
  if (!file || !['pack','check'].includes(command)) {
    console.log('node tools/mods/bundle.mjs pack bundle.json output.zip [source-root]\nnode tools/mods/bundle.mjs check output.zip');
    return;
  }
  const bytes=command==='check' ? readFileSync(file) :
    buildBundle(JSON.parse(readFileSync(file)),root??dirname(file),out??'bundle.zip');
  const b=unpack(bytes);
  console.log(b.id,b.version,bytes.length,'bytes');
  const mods=new Set(b.items.filter(p=>p.kind==='mod').map(p=>p.id));
  for (const p of b.items) {
    console.log(' ',p.kind,p.id,p.version);
    for (const dep of p.dependencies??[]) if (!mods.has(dep)) console.log('  外部玩法依赖',dep);
    const map=p.meta?.map?.id??p.meta?.map;
    if (p.kind==='scenario' && map && !b.items.some(x=>x.kind==='map'&&x.id===map))
      console.log('  外部地图',map);
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  try { main(process.argv.slice(2)); }
  catch(error) { console.error(error.message); process.exitCode=1; }
}
