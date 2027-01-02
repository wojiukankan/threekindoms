import {readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {basename, dirname, join, resolve, relative, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {components, validId} from '../../engine/mod/bundle.js';
import {unpack} from '../../engine/mod/archive.js';
import {activeComponents} from '../../engine/mod/library.js';
import {hantLayer} from '../../engine/i18n/zh.js';
import {zipOf} from './zip.mjs';
import {scanBundles} from './check_mod.mjs';
import {prepareBundleTables} from '../i18n/zh_hant_table.mjs';
import {addHant, isTextFile, sourceTable, writeHant} from './bundle_hant.mjs';

const modsRoot=fileURLToPath(new URL('../../mods/',import.meta.url));
const read=file=>JSON.parse(readFileSync(file));
const output=id=>join('dist','mods',id+'.zip');
const folderFor={mod:'gameplay',map:'maps',scenario:'scenarios',pack:'packs',ruleset:'rulesets'};

// Only include listed component directories. Never execute scripts during validation.
function componentFiles(meta,locate,include=()=>true) {
  const files={};
  for (const {root:path} of components(meta)) {
    const dir=dirname(path);
    const source=locate(dir);
    const names=readdirSync(source,{recursive:true,withFileTypes:true})
      .filter(e=>e.isFile()).map(e=>relative(source,join(e.parentPath,e.name))).sort();
    for (const name of names) {
      const entry=[...dir.split(sep),...name.split(sep)].join('/');
      if (!include(entry) || name.split(sep).some(part=>part.startsWith('.'))) continue;
      files[entry]=readFileSync(join(source,name));
    }
  }
  return files;
}

export function buildBundle(meta,root,out,locate=dir=>join(root,dir),manual=sourceTable(root,meta)) {
  const files=componentFiles(meta,locate);
  if (root && existsSync(join(root,'bundle.json')) && read(join(root,'bundle.json')).id===meta.id) {
    const guide = readdirSync(root,{withFileTypes:true}).find(e=>e.isFile() && /^readme\.md$/i.test(e.name));
    if (guide) files[guide.name] = readFileSync(join(root,guide.name));
  }
  addHant(meta,files,manual);
  const bytes=zipOf(files);
  unpack(bytes);
  if (out) {
    mkdirSync(dirname(out),{recursive:true});
    writeFileSync(out,bytes);
  }
  return bytes;
}

export function singleBundle(folder,id,root,out) {
  const kind=folder==='gameplay' || folder==='rulesets' ? 'mod' : folder.slice(0,-1);
  const meta=read(join(root,id,kind+'.json'));
  const bundleId=kind+'-'+id;
  const dir=dirname(resolve(root)), manifest=join(dir,'bundle.json');
  const owner=basename(resolve(root))===folder && existsSync(manifest) ? read(manifest) : null;
  return buildBundle({id:bundleId.length<=64?bundleId:id,version:meta.version,[folder]:[id]},root,out,
    ()=>join(root,id),owner ? sourceTable(dir,owner) : {});
}

function project(path) {
  const base=existsSync(join(modsRoot,path,'bundle.json')) ? join(modsRoot,path) : resolve(path);
  const file=base.endsWith('.json') ? base : join(base,'bundle.json');
  // Keep the original bundle ID usable in build scripts if its directory
  // moves. A path still takes precedence over a bundle ID or component ID.
  if (!existsSync(file) && validId(path)) {
    const bundles=scanBundles();
    const bundle=bundles.find(b=>b.meta.id===path);
    if (bundle) return {dir:join(modsRoot,bundle.folder),meta:bundle.meta,outputName:path};
    // A former standalone project can now be a component of a collection.
    // Keep a same-ID scenario and its map together.
    for (const {folder,items,meta:owner} of bundles) {
      const selected=items.filter(item=>item.id===path);
      if (!selected.length) continue;
      const dir=join(modsRoot,folder);
      const info=read(join(dir,selected[0].root));
      const id=selected[0].kind==='mod' ? 'mod-'+path : path;
      const meta={id:validId(id)?id:path,version:info.version,i18n:owner.i18n};
      for(const {kind} of selected) meta[folderFor[kind]]=[path];
      return {dir,meta,owner,outputName:path};
    }
  }
  return {dir:dirname(file),meta:read(file)};
}

// Use the game's version and tie-break rules when projects share a component.
// Keep the order of otherwise independent components supplied by the author.
export function combineBundles(paths,out,options={}) {
  const sources=paths.map(path=>{
    const {meta,dir}=project(path);
    const items=components(meta).map(({id,kind,root})=>({
      id,kind,dir:join(dir,dirname(root)),version:read(join(dir,root)).version,
    }));
    return {id:meta.id,items,table:sourceTable(dir,meta)};
  });
  const stem=out && basename(out,'.zip');
  const id=options.id || (validId(stem) ? stem : 'gameplay');
  const meta={id,version:options.version??'1.0.0',name:options.name??id};
  const active=new Set(activeComponents(sources)), dirs=new Map();
  const manual={components:{}};
  for (const {items,table} of sources) for (const item of items) {
    if (!active.has(item)) continue;
    const folder=folderFor[item.kind];
    (meta[folder]??=[]).push(item.id);
    dirs.set(folder+'/'+item.id,item.dir);
    // A source project's overrides only belong to its winning components.
    const key=item.kind+':'+item.id;
    manual.components[key]=hantLayer(table,key);
  }
  return buildBundle(meta,null,out,dir=>dirs.get(dir),manual);
}

async function main([command,...args]) {
  const option=key=>{
    const i=args.indexOf(key);
    if (i>=0) return args.splice(i,2)[1];
  };
  const dest=option('--out'), id=option('--id'), name=option('--name'), version=option('--version');
  const [file,out,root]=args;
  if (!file || !['pack','combine','check','hant'].includes(command)) {
    console.log('node tools/mods/bundle.mjs pack <project|component|bundle.json> [output.zip] [source-root]\n'+
      'node tools/mods/bundle.mjs combine <projects...> [--out output.zip] [--id id] [--name title] [--version version]\n'+
      'node tools/mods/bundle.mjs hant <project|bundle.json>\n'+
      'node tools/mods/bundle.mjs check output.zip');
    return;
  }
  if (command!=='check') {
    const ready=await prepareBundleTables();
    if (command==='hant') {
      const {dir,meta,owner}=project(file);
      if (ready) writeHant(dir,owner??meta,componentFiles(owner??meta,part=>join(dir,part),isTextFile));
      return;
    }
  }
  let bytes, target;
  if (command==='check') bytes=readFileSync(file);
  if (command==='pack') {
    const {dir,meta,outputName}=project(file);
    target=dest??out??output(outputName??basename(dir));
    bytes=buildBundle(meta,root??dir,target);
  }
  if (command==='combine') {
    target=dest??output(id??'gameplay');
    bytes=combineBundles(args,target,{id,name,version});
  }
  const b=unpack(bytes);
  console.log(target??file,b.id,b.version,bytes.length,'bytes');
  const mods=new Set(b.items.filter(p=>p.kind==='mod').map(p=>p.id));
  for (const p of b.items) {
    console.log(' ',p.kind,p.id,p.version);
    for (const dep of p.dependencies??[]) if (!mods.has(dep)) console.log('  外部玩法依赖',dep);
    const rules=p.meta?.ruleset?.id??p.meta?.ruleset;
    if (p.kind==='scenario' && rules && rules!=='vanilla' && !b.items.some(x=>x.kind==='ruleset'&&x.id===rules))
      console.log('  外部规则集',rules);
    const shared=p.meta?.shared;
    if (p.kind==='scenario' && shared && shared!=='vanilla-189' && !b.items.some(x=>x.kind==='scenario'&&x.id===shared))
      console.log('  外部剧本资料',shared);
    const map=p.meta?.map?.id??p.meta?.map;
    if (p.kind==='scenario' && map && !b.items.some(x=>x.kind==='map'&&x.id===map))
      console.log('  外部地图',map);
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  try { await main(process.argv.slice(2)); }
  catch(error) { console.error(error.message); process.exitCode=1; }
}
