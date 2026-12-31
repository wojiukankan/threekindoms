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
