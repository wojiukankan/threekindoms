// Conversion belongs to the component that actually won catalog resolution.
// A preview can use another campaign's spelling without switching the game.
import { components } from '../mod/bundle.js';
import TABLE from './zhtable.js';
import { hant, rawText, setHantLayers } from './lang.js';
import { hantLayer, makeConverter, mergeHant } from './zh.js';

const idOf = ref => ref?.id ?? ref;
const keyOf = (kind,id) => kind+':'+idOf(id);
const readJson = async path => (await fetch(path,{cache:'no-store'})).json();

export async function readHantLayers(shipped, installed, read=readJson) {
  const index=new Map();
  const rows=await Promise.all(shipped.rows.map(async ({folder,meta})=>{
    const path=meta.i18n?.['zh-Hant'];
    if (typeof path!=='string' || !path || /[\\?#%]/.test(path) || path.split('/').includes('..')) return;
    try {
      const table=await read('mods/'+folder+'/'+path);
      return components(meta).map(({kind,id})=>{
        const key=keyOf(kind,id);
        return [key,hantLayer(table,key)];
      });
    } catch { return; } // A missing or malformed optional file leaves the base table in use.
  }));
  for (const entries of rows) for (const [key,value] of entries??[]) index.set(key,value);
  // Even an older ZIP without a table replaces the same-ID built-in component.
  for (const p of installed) index.set(keyOf(p.kind,p.id),p.hant);
  return index;
}

export function campaignLayers(index,scenario,pack,plugins=[]) {
  const layer=(kind,id)=>index.get(keyOf(kind,id));
  return [
    ...Array.from(plugins,id=>layer('mod',id)),
    layer('ruleset',scenario?.ruleset??'vanilla'),
    layer('map',scenario?.map), layer('pack',pack), layer('scenario',scenario),
  ].filter(Boolean);
}

let layers=new Map(), previews=new WeakMap();
const base=hant && makeConverter(TABLE);

// Fetch the optional tables alongside game data. Language switches, content
// changes and manager Apply all reload the page with a fresh catalog.
export function bundleHant(shipped,installed) {
  return hant ? readHantLayers(shipped,installed) : null;
}

export function activateHant(index,scenario,pack,plugins) {
  if (!hant) return;
  layers=index;
  previews=new WeakMap();
  setHantLayers(campaignLayers(layers,scenario,pack,plugins));
}

// Use a text node to avoid passing an already localized label through the
// currently playing campaign's converter a second time.
export function scopedText(item, value, kind=item.kind??'mod') {
  if (!hant || !value) return value;
  let convert=previews.get(item);
  if (!convert) {
    const key=keyOf(kind,item);
    const tables=item.installed || item.items ? [item.hant] :
      kind==='scenario' ? campaignLayers(layers,item) : [layers.get(key)];
    const table=mergeHant(TABLE,tables);
    convert=table===TABLE ? base : makeConverter(table);
    previews.set(item,convert);
  }
  return rawText(convert(value));
}
