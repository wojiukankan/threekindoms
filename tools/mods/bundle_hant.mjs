// Build-time only. Read the text going into this archive, never import a MOD.
import {existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve, sep} from 'node:path';
import {components} from '../../engine/mod/bundle.js';
import {bundleTable, bundleTablesReady} from '../i18n/zh_hant_table.mjs';

const path='locales/zh-Hant.json';
const format=value=>JSON.stringify(value,null,2)+'\n';
const declare=meta=>({...meta,i18n:{...meta.i18n,'zh-Hant':path}});
const entries=(values,skip)=>Object.fromEntries(Object.entries(values??{})
  .filter(([key,value])=>typeof value==='string' && value!==skip?.[key]));

// A generated entry becomes an override when the author edits its value.
// If the dictionary is unavailable, republish the last good table unchanged.
export function sourceTable(root,meta) {
  const name=meta?.i18n?.['zh-Hant']??path;
  if (!root || typeof name!=='string' || !name.endsWith('.json')) return {};
  const file=resolve(root,name);
  if (!file.startsWith(resolve(root)+sep) || !existsSync(file)) return {};
  try {
    if (!realpathSync(file).startsWith(realpathSync(root)+sep)) return {};
    const table=JSON.parse(readFileSync(file,'utf8'));
    const auto=table._generated && bundleTablesReady() ? table._generated : null;
    return {chars:entries(table.chars,auto?.chars),phrases:entries(table.phrases,auto?.phrases),
      components:table.components};
  } catch (error) {
    console.warn('无法读取可选简繁表',file,error.message);
    return {unreadable:true};
  }
}

export const isTextFile=file=>/\.(?:json|m?js|css|html)$/i.test(file) && !/(?:^|\/)zh-Hant\.json$/i.test(file);

function textOf(meta,files) {
  const text=[JSON.stringify([meta.name,meta.description,meta.author])];
  for (const [file,bytes] of Object.entries(files)) {
    if (!isTextFile(file)) continue;
    const s=bytes.toString('utf8');
    if (/\.json$/i.test(file) && s.includes('\\u')) {
      // Decode Unicode escapes in locale and manifest strings.
      try { text.push(JSON.stringify(JSON.parse(s))); }
      catch { text.push(s); } // A component may carry unrelated text resources.
    } else if (/\.json$/i.test(file)) text.push(s);
    else text.push(s.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm,''));
  }
  return text.join('\n');
}

function compile(meta,files,manual) {
  const table=bundleTable(textOf(meta,files),manual);
  for (const {kind,id} of components(meta)) {
    const key=kind+':'+id;
    const local=manual.components?.[key];
    if (local) (table.components??={})[key]={chars:entries(local.chars),phrases:entries(local.phrases)};
  }
  return table;
}

export function addHant(meta,files,manual) {
  const table=compile(meta,files,manual);
  files[path]=Buffer.from(format(table));
  files['bundle.json']=Buffer.from(format(declare(meta)));
}

// Only the explicit hant command writes to the source project. _generated is never shipped.
export function writeHant(root,meta,files) {
  const manual=sourceTable(root,meta);
  if (manual.unreadable) return; // Don't replace a hand-edited file we couldn't read.
  const table=compile(meta,files,manual);
  table._generated={};
  for (const field of ['chars','phrases']) {
    table._generated[field]=Object.fromEntries(Object.entries(table[field])
      .filter(([key])=>!Object.hasOwn(manual[field]??{},key)));
  }
  const target=join(root,path), manifest=join(root,'bundle.json');
  if ([manifest,dirname(target),target].some(file=>lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink())) {
    console.warn('保留符号链接，未写入简繁表',root);
    return;
  }
  mkdirSync(dirname(target),{recursive:true});
  writeFileSync(target,format(table));
  if (meta.i18n?.['zh-Hant']!==path) writeFileSync(manifest,format(declare(meta)));
  console.log(target,Object.keys(table.chars).length,'chars',Object.keys(table.phrases).length,'phrases');
}
