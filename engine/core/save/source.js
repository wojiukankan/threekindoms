import { DEFAULT_SCENARIO } from '../entity/scenario.js';
import { contentSource, D } from '../game/context.js';

// H10's game.scenario is an opening overlay, originally sharing its pack's slots.
// Only an assembled, independent campaign carries a content manifest.
export function recordSource(game) {
  if (game?.content) return game.content;
  if (game) return {scenario:game.scenario??DEFAULT_SCENARIO,pack:game.pack?.id??null,shared:true};
  return {...contentSource(),pack:D?.pack?.id??null};
}

export function stampSource(game) {
  const source=recordSource();
  if (!source.shared && source.scenario && source.scenario!==DEFAULT_SCENARIO) {
    game.content=structuredClone(source);
    game.content.mapping??=Object.fromEntries(['cities','officers','factions','equipment'].map(kind=>[
      kind,Object.fromEntries((D[kind]??[]).filter(row=>row?.key && !row.clone && !row.placeholder)
        .map(row=>[row.key,row.id])),
    ]));
    game.scenario??=source.scenario;
  }
}

const identity = value => typeof value==='string' ? [value,'1'] :
  [value?.id??'',String(value?.version??1).split('.')[0]];
export function storageKeys(game) {
  const src=recordSource(game);
  let suffix=src.pack ? '@'+src.pack : '';
  if (!src.shared && src.scenario && src.scenario!==DEFAULT_SCENARIO) {
    const parts=[src.scenario,String(src.version??1).split('.')[0],...identity(src.map),...identity(src.ruleset),src.pack??''];
    suffix=':scenario:'+parts.map(encodeURIComponent).join(':');
  }
  const root='haou-hd2d-save'+suffix;
  return {root,auto:root+':auto',quick:root+':quick',suspend:'haou-hd2d-suspend'+suffix,
    slot:n=>root+':'+n,backup:n=>root+':'+n+':bak'};
}

// Inspect keys, not save bodies. Decode records only after their map is loaded.
function recordKeys(store) {
  const keys=new Set();
  try { store??=globalThis.localStorage; for(let i=0;i<store.length;i++) keys.add(store.key(i)); } catch { keys.clear(); }
  return keys;
}

export function campaignRecords(rows,store) {
  const keys=recordKeys(store);
  return rows.map(m=>{
    const src=m.id===DEFAULT_SCENARIO ? {} : {content:{scenario:m.id,version:m.version,map:m.map,ruleset:m.ruleset}};
    const {root,auto,quick,suspend}=storageKeys(src);
    const count=[...keys].filter(k=>k===root||k===auto||k===quick||
      (k.startsWith(root+':') && /^\d+$/.test(k.slice(root.length+1)))).length;
    return {row:m,count,battle:keys.has(suspend)};
  }).filter(info=>info.count||info.battle);
}

// Reverse storageKeys for independent campaigns and the original @pack slots.
// The optional tail belongs only to save records. A backup by itself is not playable.
function recordIdentity(key) {
  const match=/^haou-hd2d-(save|suspend)(@|:scenario:)(.+)$/.exec(key);
  if (!match) return;
  const [,kind,format,tail]=match, parts=tail.split(':');
  const battle=kind==='suspend', width=format==='@' ? 1 : 7;
  if (!battle && parts.length===width+1 && /^(?:\d+|auto|quick)$/.test(parts[width])) parts.pop();
  if (parts.length!==width || !parts[0]) return;
  if (format==='@') return {pack:parts[0],battle};
  try {
    // Scenario, map and ruleset each occupy an ID/version pair, then the pack ID.
    const source=parts.map(decodeURIComponent);
    return {scenario:source[0],map:source[2],ruleset:source[4],pack:source[6],battle};
  } catch { /* Ignore a damaged escape sequence without hiding other saves. */ }
}

export function unavailableRecords(rows,packIds,store,rulesets) {
  const scenarios=new Set(rows.map(row=>row.id)), packs=new Set(packIds), groups=new Map();
  for (const key of recordKeys(store)) {
    const src=recordIdentity(key);
    if (!src) continue;
    // A different major version is a compatibility issue, not a missing installation.
    const scenario=src.scenario && !scenarios.has(src.scenario) ? src.scenario : null;
    const pack=src.pack && !packs.has(src.pack) ? src.pack : null;
    const id=scenario??pack;
    if (!id) continue;
    const map=scenario ? src.map : null;
    const missing={scenario,map,pack};
    if (src.ruleset && rulesets && !rulesets.has(src.ruleset)) missing.ruleset=src.ruleset;
    const group=JSON.stringify(missing);
    if (!groups.has(group)) groups.set(group,{row:{id,name:id},count:0,battle:false,missing});
    const entry=groups.get(group);
    if (src.battle) entry.battle=true;
    else entry.count++;
  }
  return [...groups.values()];
}
