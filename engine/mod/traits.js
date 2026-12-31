// Definitions and innate grants are rebuilt when plugins load. Only changes to
// individual officers live in saves, alongside the defining plugin's own data.
export const fullKey = (owner,key) => key.includes('/') ? key : owner + '/' + key;
export function officerId(runtime, game, ref) {
  const id = ref?.id ?? ref;
  if (Number.isInteger(id)) return id;
  if (typeof id === 'string') return runtime.services.G?.entityId?.('officers',id)
    ?? game?.officers?.find(o => o && (o.key ?? runtime.officerKey?.(o.id)) === id)?.id;
}

export function actorId(runtime, entry, ctx) {
  const side = ctx.unit?.side ?? ctx.attacker?.side ?? ctx.event?.u?.side;
  const ref = entry.actor ? entry.actor(ctx) : ctx.officerId ?? ctx.unit?.id ?? ctx.executor
    ?? ctx.attacker?.id ?? ctx.battle?.side?.[side]?.id;
  return officerId(runtime,ctx.game,ref);
}

export const rank = (level, spec) => Math.max(1,Math.min(Number.isFinite(spec.maxLevel) ? Math.floor(spec.maxLevel) : Infinity,
  Number.isFinite(level) ? Math.floor(level) : 1));

export function indexTraits(runtime) {
  const grants = new Map();
  for (const {plugin,value:{officer,key,level}} of runtime.entries('traitGrant')) {
    const spec = runtime.definition('traits',key);
    if (!spec) continue;
    if (!grants.has(key)) grants.set(key,new Map());
    const group = grants.get(key), ref = officer?.id ?? officer;
    const n = rank(level,spec);
    if (!group.has(ref) || group.get(ref).level < n)
      group.set(ref,{owner:plugin.id, source:'innate', level:n});
  }
  return grants;
}

const month = game => game.year * 12 + game.month;
const records = (game,spec) => game?.mods?.[spec.owner]?.traits?.[spec.key];
const strongest = sources => sources.reduce((n,s) => Math.max(n,s.level),0);

function sourcesOf(runtime,game,spec,id,includeExpired=false) {
  const saved = records(game,spec)?.[id], group = runtime.innateTraits.get(spec.key);
  const sources = [];
  if (group && !saved?.suppress) {
    const numeric=group.get(id), named=group.get(game?.officers?.[id]?.key ?? runtime.officerKey?.(id));
    if (numeric || named) sources.push((numeric?.level??0) > (named?.level??0) ? numeric : named);
  }
  // Derive title effects instead of saving a second copy of every grant.
  for (const {value:{title,level}} of runtime.entries('titleTrait:'+spec.key)) {
    const held = game?.mods?.[title.owner]?.titles?.[title.key]?.[id];
    if (held) sources.push({owner:title.owner,source:'title:'+title.key,
      level:rank(level ?? held,spec),temporary:true,title:title.key});
  }
  for (const grant of saved?.grants ?? []) {
    if (!runtime.plugins.has(grant.owner)) continue;
    if (includeExpired || grant.until == null || grant.until > month(game)) sources.push(grant);
  }
  return sources;
}

// Original traits with just a when clause (including city effects) remain global.
function globalTrait(runtime,game,spec) {
  return !spec.personal && !spec.actor && !runtime.innateTraits.has(spec.key) && !records(game,spec) &&
    !runtime.entries('titleTrait:'+spec.key).length;
}

// Lazily invert definitions once per officer. Cache membership and subscription
// order only: levels, sources, conditions and actual stat values remain live.
export function membership(runtime,game,id) {
  let roster = runtime.memberships.get(game);
  if (!roster) {
    roster = new Map();
    runtime.memberships.set(game,roster);
  }
  const old = roster.get(id);
  const now = month(game) || 0;
  if (old && old.since<=now && now<old.until) return old;
  let until = Infinity;
  const traits=[], titles=[], active=new Set();
  for (const {value:spec} of runtime.entries('definition:traits')) {
    if (globalTrait(runtime,game,spec)) { active.add(spec); continue; }
    if (id==null) continue;
    const sources = sourcesOf(runtime,game,spec,id);
    if (!sources.length) continue;
    for (const source of sources) if (source.until != null) until=Math.min(until,source.until);
    traits.push(spec);
    active.add(spec);
  }
  if (id!=null) for (const {value:spec} of runtime.entries('definition:titles')) {
    if (game.mods?.[spec.owner]?.titles?.[spec.key]?.[id]) {
      titles.push(spec);
      active.add(spec);
    }
  }
  const entry={traits,titles,active,lists:new WeakMap(),since:now,until};
  roster.set(id,entry);
  return entry;
}

export function traitActive(runtime,spec,ctx) {
  if (globalTrait(runtime,ctx.game,spec)) return true;
  const id = actorId(runtime,spec,ctx);
  if (id == null) return false;
  const level = strongest(sourcesOf(runtime,ctx.game,spec,id));
  if (!level) return false;
  ctx.trait = { key:spec.key, officerId:id, level };
  return true;
}

function changed(runtime,game,spec,id,before,action,source) {
  runtime.memberships.get(game)?.delete(id);
  const level = strongest(sourcesOf(runtime,game,spec,id));
  runtime.emit('officer.traitChanged',game,{officer:game.officers[id],officerId:id,
    key:spec.key,before,level,action,source});
  return true;
}

export function expireTraits(runtime,game) {
  for (const {value:spec} of runtime.entries('definition:traits')) {
    const saved = records(game,spec);
    if (!saved) continue;
    for (const [index,row] of Object.entries(saved)) {
      const id = Number(index);
      const expired=row.grants.filter(g=>g.until!=null && g.until<=month(game));
      if (!expired.length) continue;
      const before=strongest(sourcesOf(runtime,game,spec,id,true));
      row.grants=row.grants.filter(g=>!expired.includes(g));
      runtime.memberships.get(game)?.delete(id);
      const sources=expired.map(g=>g.source);
      runtime.emit('officer.traitChanged',game,{officer:game.officers[id],officerId:id,
        key:spec.key,before,level:strongest(sourcesOf(runtime,game,spec,id)),action:'expire',
        source:sources[0],sources});
    }
  }
}

export function traitAPI(runtime,game,owner) {
  const definition = key => runtime.definition('traits',fullKey(owner,key));
  const who = ref => officerId(runtime,game,ref);
  function getLevel(ref,key) {
    const spec = definition(key), id = who(ref);
    return spec && id != null ? strongest(sourcesOf(runtime,game,spec,id)) : 0;
  }
  function listOf(ref) {
    const id = who(ref), list = [];
    if (id == null) return list;
    for (const spec of membership(runtime,game,id).traits) {
      const sources = sourcesOf(runtime,game,spec,id);
      if (sources.length) list.push({key:spec.key,name:spec.name ?? spec.id,
        level:strongest(sources),sources:sources.map(s=>({...s}))});
    }
    return list;
  }
  function add(ref,key,options={}) {
    const spec = definition(key), id = who(ref), slot = game.mods?.[spec?.owner];
    if (!spec || !slot || !game.officers?.[id]) return false;
    const limited = Number.isSafeInteger(options.months) && options.months>0;
    const source = String(options.source ?? (options.temporary || limited ? 'temporary' : 'permanent'));
    // The first grant of a legacy global trait changes it for *all* officers.
    if (globalTrait(runtime,game,spec)) runtime.memberships.delete(game);
    const saved = (slot.traits ??= {})[spec.key] ??= {};
    const row = saved[id] ??= {grants:[]};
    const old = row.grants.find(s => s.owner === owner && s.source === source);
    const before = getLevel(id,key);
    const level = rank(typeof options === 'number' ? options : options.level,spec);
    const until = limited ? month(game)+options.months : null;
    const temporary = !!options.temporary || until != null;
    const next = {owner,source,level:Math.max(old?.until!=null && old.until<=month(game) ? 0 : old?.level ?? 0,level),temporary,until};
    if (old && old.level === next.level && old.temporary === temporary && old.until === until) return false;
    if (old) Object.assign(old,next);
    else row.grants.push(next);
    return changed(runtime,game,spec,id,before,old ? 'update' : 'add',source);
  }
  function remove(ref,key,source) {
    const spec = definition(key), id = who(ref), slot = game.mods?.[spec?.owner];
    if (!spec || !slot || !game.officers?.[id]) return false;
    const before = getLevel(id,key);
    if (!before) return false;
    if (source == null) {
      if (!sourcesOf(runtime,game,spec,id).some(s=>!s.title)) return false;
      const saved = (slot.traits ??= {})[spec.key] ??= {};
      const row = saved[id] ??= {grants:[]};
      row.grants = [];
      row.suppress = true;
    } else {
      const row = records(game,spec)?.[id];
      if (!row) return false;
      const index = row.grants.findIndex(s => s.owner === owner && s.source === source);
      if (index < 0) return false;
      row.grants.splice(index,1);
    }
    return changed(runtime,game,spec,id,before,'remove',source);
  }
  function levelUp(ref,key,amount=1,source='permanent') {
    const spec = definition(key), id = who(ref);
    if (!spec || id == null || !Number.isSafeInteger(amount) || amount <= 0) return false;
    const sources = sourcesOf(runtime,game,spec,id);
    const own = sources.find(s => s.owner === owner && s.source === source);
    if (!own && source !== 'permanent') return false;
    const base = own?.level ?? sources.find(s=>s.source==='innate')?.level ?? 0;
    if (!base || base >= spec.maxLevel) return false;
    return add(id,key,{source,level:base+amount,temporary:own?.temporary,
      months:own?.until == null ? undefined : own.until-month(game)});
  }
  return { add, remove, getLevel, levelUp, listOf, has:(ref,key)=>getLevel(ref,key)>0 };
}
