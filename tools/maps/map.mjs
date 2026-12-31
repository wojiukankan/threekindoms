// Author-side checks only. The game never invokes these diagnostics.
import {readFileSync,writeFileSync,existsSync,mkdirSync,readdirSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {BASE_BOX,TIERS} from '../../engine/core/entity/pack.js';
import {readMap} from '../../engine/resources/maps.js';

const root=fileURLToPath(new URL('../../',import.meta.url));
const json=path=>JSON.parse(readFileSync(join(root,path)));
const write=(path,d)=>writeFileSync(path,JSON.stringify(d,null,2)+'\n');
const inside=(v,[lo,hi])=>Number.isFinite(v)&&v>=lo&&v<=hi;

export function inspect(layout,exists=path=>existsSync(join(root,path))) {
  const {manifest:m,cities,sites,fields,battles,bindings,roads}=layout, errors=[];
  const byKey=new Map(cities.map(c=>[c.key,c])), ids=new Map(cities.map(c=>[c.id,c.key]));
  const points=new Map(sites.cities.map(c=>[c.id,c]));
  const regions=json('assets/maps/sandtable/regions/index.json');
  const boxes=[BASE_BOX,...Object.values(regions).flatMap(r=>Object.entries(r.boards??{}))
    .filter(([id])=>m.boards?.includes(id)).map(([,box])=>box)];
  if (!m.version || !m.id) errors.push('map.json: id/version');
  for(const k of ['board','flat','ground','regions']) if(!m.resources?.[k]) errors.push('resources.'+k);
  for(const [k,path] of Object.entries(m.resources??{})) if(!exists(path)) errors.push(k+' missing '+path);
  if(m.resources?.terrain) for(const season of ['spring','summer','autumn','winter']){
    const file=m.resources.terrain+'/'+season+'.webp';
    if(!exists(file)) errors.push('missing '+file);
  }
  const seen=new Set(),graph=new Map();
  if(!cities.length || ids.size!==cities.length || points.size!==cities.length || sites.cities.length!==cities.length)
    errors.push('cities/sites count or duplicate id');
  for(const c of cities) {
    const {id,key}=c, p=points.get(id);
    if(!key || seen.has(key)) errors.push('duplicate key '+key);
    seen.add(key);
    if(!Number.isInteger(id)||id<0||id>=cities.length||p?.key!==key) errors.push(key+' site id/key');
    if(!p || !TIERS.includes(p.tier) || !boxes.some(b=>inside(p.lon,b.lon)&&inside(p.lat,b.lat))) errors.push(key+' coordinates/tier');
    const list=roads?.[key]??c.roads?.map(n=>ids.get(n))??[];
    graph.set(key,list);
    if(new Set(list).size!==list.length) errors.push(key+' duplicate road');
    const spec=bindings?.[key]??{terrain:id}, n=spec.terrain;
    const choices=fields.deploy[spec.formation??n];
    if(!battles[n]||!choices||!Object.keys(choices).length) errors.push(key+' battle '+n);
    for(const [from,entry] of Object.entries(spec.entries??{}))
      if(!list.includes(from)||!choices?.[entry]) errors.push(key+' deployment '+from+' -> '+entry);
    for(const to of spec.retreat??[]) if(!list.includes(to)) errors.push(key+' retreat '+to);
  }
  for(const key of Object.keys(roads??{})) if(!byKey.has(key)) errors.push('roads unknown '+key);
  for(const [key,list] of graph) for(const to of list)
    if(key===to||!graph.get(to)?.includes(key)) errors.push('road '+key+' -> '+to);
  const reached=new Set([cities[0]?.key]);
  for(const key of reached) for(const to of graph.get(key)??[]) reached.add(to);
  for(const key of byKey.keys()) if(!reached.has(key)) errors.push('disconnected '+key);
  return errors;
}

// Fork author-owned data. Large shared templates and artwork remain references.
export function createMap(id,from='sample-10',out=root) {
  const m=json('maps/'+from+'/map.json'),dir=join(out,'maps',id);
  mkdirSync(join(out,'maps'),{recursive:true});
  mkdirSync(dir);
  for(const [k,path] of Object.entries(m.files)) {
    if(['battles','fields'].includes(k)) continue;
    const dest='maps/'+id+'/'+k+'.json';
    copyFileSync(join(root,path),join(out,dest));
    m.files[k]=dest;
  }
  m.resources.terrain ??= 'assets/maps/sandtable/flat/terrain';
  m.id=id; m.version='1.0.0';
  write(join(dir,'map.json'),m);
  return dir;
}

export function bundleMap(id,path) {
  const dir='maps/'+id;
  const files=readdirSync(join(root,dir),{recursive:true,withFileTypes:true})
    .filter(e=>e.isFile()).map(e=>relative(root,join(e.parentPath,e.name))).sort();
  const archive=execFileSync('zip',['-q','-X','-','-@'],{cwd:root,input:files.join('\n')+'\n',maxBuffer:256*1024*1024});
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,archive);
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [cmd,id,arg]=process.argv.slice(2);
  if(cmd==='create' && /^[a-z0-9][a-z0-9-]*$/.test(id??'')) console.log(createMap(id,arg));
  else if(['check','pack'].includes(cmd) && id) {
    for(const key of id==='--all'?json('maps/index.json'):[id]) {
      try {
        const layout=await readMap(json,key),errors=inspect(layout);
        if(layout.manifest.id!==key) errors.push('map.json id');
        for(const error of errors) console.error(key,error);
        if(errors.length) process.exitCode=1;
        else {
          console.log(key,layout.cities.length,'cities OK');
          if(cmd==='pack') bundleMap(key,id==='--all'?join(arg??'.',key+'.zip'):arg??key+'.zip');
        }
      } catch(e) { console.error(key,e.message); process.exitCode=1; }
    }
  } else console.log('create <id> [template] | check <id|--all> | pack <id> [output.zip]');
}
