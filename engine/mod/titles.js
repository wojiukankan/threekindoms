import { locale, t } from '../i18n/i18n.js';
import { actorId, fullKey, officerId, rank, traitAPI } from './traits.js';

// Keep per-game APIs stable without holding on to discarded saves or plugins.
const bindings = new WeakMap();
export function officerContext(runtime,plugin,game) {
  if (!game) return;
  if (!bindings.has(game)) bindings.set(game,new WeakMap());
  const byPlugin = bindings.get(game);
  if (!byPlugin.has(plugin)) byPlugin.set(plugin,{ traits:traitAPI(runtime,game,plugin.id), titles:titleAPI(runtime,game,plugin.id) });
  return byPlugin.get(plugin);
}

const levelOf = (game,spec,id) => game?.mods?.[spec.owner]?.titles?.[spec.key]?.[id] ?? 0;
const nameOf = spec => typeof spec.name === 'string' ? spec.name :
  spec.name?.[locale()] ?? spec.name?.['zh-Hans'] ?? spec.name?.en ?? spec.id;

export function titleActive(runtime,spec,ctx) {
  const id = actorId(runtime,spec,ctx), level = levelOf(ctx.game,spec,id);
  if (!level) return false;
  ctx.title = {key:spec.key,officerId:id,level};
  return true;
}

export function registerTitle(runtime,spec,register,options) {
  const attached = new Map();
  for (const item of spec.traits ?? []) {
    const id = typeof item === 'string' ? item : item.id;
    attached.set(fullKey(spec.owner,id),item.level);
  }
  for (const [key,level] of attached) register('titleTrait:'+key,{title:spec,level});
  spec.traitKeys = [...attached.keys()];
  if (spec.bonus) register('modify:officer.stat',(value,ctx)=>{
    const bonus = spec.bonus[ctx.key];
    const level=levelOf(ctx.game,spec,ctx.officerId);
    if (!Number.isFinite(bonus) || !level) return;
    ctx.title={key:spec.key,officerId:ctx.officerId,level};
    if (!spec.when || spec.when(ctx)) return value + bonus*level;
  },options);
  if (spec.condition) {
    for (const name of new Set(spec.events ?? ['officer.statChanged'])) {
      register('on:'+name,ctx=>{
        const id = name === 'officer.statChanged' ? ctx.officerId : actorId(runtime,spec,ctx);
        return change(runtime,ctx.game,spec,id,null,ctx);
      },options);
    }
  }
  if (spec.display !== false) register('provider:officer.fields',ctx=>{
    const level = levelOf(ctx.game,spec,ctx.officerId);
    if (!level) return;
    if (typeof spec.display === 'function') return spec.display({...ctx,title:{key:spec.key,officerId:ctx.officerId,level}});
    return {label:nameOf(spec),value:t('game.level_tag',{n:level})};
  },options);
}

// A notification may itself award statistics or evaluate another title. Only
// suppress a re-entrant change of the same title for the same officer.
const pending = new WeakMap();
function change(runtime,game,spec,id,requested,event) {
  const slot = game?.mods?.[spec?.owner], officer = game?.officers?.[id];
  if (!spec || !slot || !officer) return false;
  const before = levelOf(game,spec,id);
  if (!before && spec.unique && Object.keys(slot.titles?.[spec.key] ?? {}).length) return false;
  if (!pending.has(game)) pending.set(game,new Set());
  const active = pending.get(game), token = spec.key + ':' + id;
  if (active.has(token)) return false;
  active.add(token);
  try {
    const ctx = event ?? runtime.payload(runtime.plugins.get(spec.owner),game,{officer,officerId:id});
    if (requested == null) {
      if (!spec.condition) return false;
      const value = spec.condition({...ctx,officer,officerId:id,title:{key:spec.key,officerId:id,level:before}});
      if (value !== true && !(Number.isFinite(value) && value > 0)) return false;
      requested = value === true ? 1 : value;
    }
    const level = requested === 0 ? 0 : rank(requested,spec);
    if (level === before || (level && level < before)) return false;
    const traits = spec.traitKeys.map(key=>[key,ctx.traits.getLevel(id,key)]);
    const holders = (slot.titles ??= {})[spec.key] ??= {};
    if (level) holders[id] = level;
    else delete holders[id];
    const action = !level ? 'revoke' : before ? 'upgrade' : 'grant';
    const detail = {officer,officerId:id,key:spec.key,action,before,level};
    for (const [key,prior] of traits) {
      if (!runtime.definition('traits',key)) continue;
      const next = ctx.traits.getLevel(id,key);
      if (action === 'upgrade' && prior === next) continue;
      runtime.emit('officer.traitChanged',game,{officer,officerId:id,key,before:prior,level:next,
        action:!level ? 'remove' : before ? 'update' : 'add',source:'title:'+spec.key});
    }
    runtime.emit('officer.titleChanged',game,detail);
    return true;
  } finally { active.delete(token); }
}

function titleAPI(runtime,game,owner) {
  const definition = key => runtime.definition('titles',fullKey(owner,key));
  const who = ref => officerId(runtime,game,ref);
  function getLevel(ref,key) {
    const spec = definition(key);
    return spec ? levelOf(game,spec,who(ref)) : 0;
  }
  function grant(ref,key,level=1) {
    if (!Number.isFinite(level) || level < 1) return false;
    return change(runtime,game,definition(key),who(ref),level);
  }
  function levelUp(ref,key,n=1) {
    const level = getLevel(ref,key);
    return !!level && Number.isSafeInteger(n) && n>0 && grant(ref,key,level+n);
  }
  function listOf(ref) {
    const id = who(ref), list = [];
    for (const {value:spec} of runtime.entries('definition:titles')) {
      const level = levelOf(game,spec,id);
      if (level) list.push({key:spec.key,name:nameOf(spec),level,traits:[...spec.traitKeys]});
    }
    return list;
  }
  function check(ref,key) {
    const id = who(ref);
    if (key != null) return change(runtime,game,definition(key),id,null);
    let changed = false;
    for (const {value:spec} of runtime.entries('definition:titles')) {
      if (spec.condition && change(runtime,game,spec,id,null)) changed = true;
    }
    return changed;
  }
  return { grant, revoke:(ref,key)=>change(runtime,game,definition(key),who(ref),0),
    levelUp, getLevel, listOf, check, has:(ref,key)=>getLevel(ref,key)>0 };
}
