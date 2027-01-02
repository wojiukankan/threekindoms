import { registerStats, statsFor, recordStats } from './statistics.js';
import { expireTraits, indexTraits, traitAPI, membership, officerId } from './traits.js';
import { titleAPI } from './titles.js';
import { instrument } from './diagnostics.js';
import { definitionAPI } from './definitions.js';
import { locale } from '../i18n/i18n.js';
import { prepare, rememberRequirements, stateContext } from './state.js';
const empty = Object.freeze([]);
// Snapshot the author's optional selectors. Match raw event fields before
// allocating a mod context. A missing field cannot match a requested value.
function selectors(options) {
  const set = values => Array.isArray(values) ? new Set(values) : null;
  const keys=set(options?.keys), kinds=set(options?.kinds), actions=set(options?.actions);
  return keys || kinds || actions ? {keys,kinds,actions} : null;
}

function matches(filter, detail) {
  if (filter.keys && !filter.keys.has(detail?.key)) return false;
  if (filter.actions && !filter.actions.has(detail?.action)) return false;
  if (!filter.kinds) return true;
  const unit = detail?.unit ?? detail?.attacker ?? detail?.event?.u;
  return filter.kinds.has(unit?.kind ?? detail?.kind) ||
    (unit?.troop != null && filter.kinds.has(unit.troop));
}

export const hookTypes = Object.freeze({ event:'on', modifier:'modify', rule:'rule', provider:'provider', ui:'menu' });
// One registration per plugin per page. Only plain data belongs to a campaign.
export class Runtime {
  plugins = new Map();
  definitions = new Map();
  baseSkills = new Map();
  innate = new Map();
  innateTraits = new Map();
  grants = new Map();

  skillKey(owner,id) {
    if (id.includes('/')) return id;
    const local=owner+'/'+id;
    return this.definition('skills',local) || !this.baseSkills.has('vanilla/'+id) ? local : 'vanilla/'+id;
  }
  skillsOf(ref) {
    const id=ref?.id??ref;
    const officer=typeof id==='string' ? id : this.officerKey?.(id);
    const native=this.innate.get(officer)??empty, extra=this.grants.get(officer);
    return extra ? [...new Set([...native,...extra])] : [...native];
  }
  hasSkill(ref,key) {
    const id=ref?.id??ref;
    const officer=typeof id==='string' ? id : this.officerKey?.(id);
    return !!(this.innate.get(officer)?.includes(key) || this.grants.get(officer)?.has(key));
  }
  memberships = new WeakMap();
  scoped = null;
  statKeys = new Set();
  stableStats = true;
  handlers = new Map();
  modifiers = new Map();
  listeners = new Map();
  statRows = empty;
  statIndex = null;
  cityRows = empty;
  names = new Set();
  errors = [];
  services = {};
  report(id, error) {
    this.errors.push({ id, message: String(error.message ?? error) });
    console.warn('[mod]', id, error);
  }

  async install(meta, module) {
    const plugin = { ...meta, entries: [], lifecycle: {} };
    const register = (type, value, options, scope) => plugin.entries.push({
      type, value, scope, stable:options?.stable === true,
      filter:type.startsWith('on:') || type.startsWith('modify:') || type.startsWith('rule:') ? selectors(options) : null,
      priority:Number.isFinite(options?.priority) ? options.priority : 0,
    });
    await module.register({
      id: meta.id, register, locale, asset:meta.asset, json:meta.json,
      emit:(name, game, detail) => this.emit(name, game, detail),
      t: (key, args = {}) => (meta.labels?.[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => args[k] ?? ''),
      lifecycle: handlers => Object.assign(plugin.lifecycle, handlers),
      stats:registerStats(meta.id,register),
      ...this.api(register,meta.id),
      ...definitionAPI(this,meta.id,register),
    });
    this.plugins.set(meta.id, plugin);
    this.reindex();
  }

  // Rebuild only when the set of plugins changes, never in a rule or render loop.
  reindex() {
    this.memberships = new WeakMap();
    this.scoped = null;
    this.lastBinding = null;
    this.bindings = new WeakMap();
    this.statKeys.clear();
    this.stableStats=true;
    this.trackStats=false;
    this.handlers.clear();
    this.modifiers.clear();
    this.listeners.clear();
    this.statRows = this.cityRows = empty;
    this.statIndex = null;
    this.definitions.clear();
    this.grants.clear();
    this.names.clear();
    for (const plugin of this.plugins.values()) for (const {type,value,priority,stable,filter,scope} of plugin.entries) {
      if (type==='modify:officer.stat' && !stable) this.stableStats=false;
      if (type.startsWith('definition:')) this.definitions.set(type+':'+value.key,value);
      if (!this.handlers.has(type)) this.handlers.set(type,[]);
      const row={plugin,value,priority,filter,scope};
      if (this.debug) instrument(type,row);
      this.handlers.get(type).push(row);
      const name = type.slice(type.indexOf(':') + 1);
      this.names.add(name);
      this.names.add(name.split('.')[0] + '.*');
    }
    for (const [type,list] of this.handlers) {
      list.sort((a,b) => a.priority-b.priority);
      if (list.some(row=>row.scope)) {
        this.scoped ??= new WeakSet();
        this.scoped.add(list);
        list.forEach((row,i)=>row.order=i);
      }
      if (type.startsWith('modify:')) this.modifiers.set(type.slice(7),list);
      if (type.startsWith('on:')) this.listeners.set(type.slice(3),list);
    }
    // Filter the already-sorted list to keep global and selective modifiers
    // interleaved. Unknown attributes use the unfiltered subscribers alone.
    const stats = this.modifiers.get('officer.stat') ?? empty;
    this.statRows = stats.filter(row=>!row.filter);
    for (const {filter} of stats) if (filter?.keys) {
      this.statIndex ??= new Map();
      for (const key of filter.keys) if (!this.statIndex.has(key))
        this.statIndex.set(key,stats.filter(row=>!row.filter || matches(row.filter,{key})));
    }
    this.cityRows = (this.listeners.get('city.turnStart') ?? empty).filter(row=>!row.filter);
    if (this.scoped) for (const list of [this.statRows,this.cityRows,...(this.statIndex?.values() ?? [])])
      if (list.some(row=>row.scope)) this.scoped.add(list);
    for (const {value} of this.entries('statistics')) if (typeof value==='string') this.statKeys.add(value);
    this.trackStats=this.handlers.has('statistics') || this.handlers.has('on:officer.statChanged');
    this.innateTraits = indexTraits(this);
    for (const {plugin,value} of this.entries('skillGrant')) {
      const key=this.skillKey(plugin.id,value.skill);
      if (!this.definition('skills',key)) continue;
      if (!this.grants.has(value.officer)) this.grants.set(value.officer,new Set());
      this.grants.get(value.officer).add(key);
      this.names.add('assigned:'+key);
    }
  }

  definition(kind,key) { return this.definitions.get('definition:'+kind+':'+key) ?? (kind==='skills' ? this.baseSkills.get(key) : undefined); }
  entries(type) { return this.handlers.get(type) ?? empty; }
  has(name) { return this.names.has(name); }

  api(register,owner) {
    const slots = (group,keys) => Object.fromEntries(keys.map(key=>[
      key,(fn,opts)=>register('provider:'+group+'.'+key,fn,opts),
    ]));
    const bind = kind => (name, fn, options) => register(kind + ':' + name, fn, options);
    return {
      rules: { register:bind('rule'), toggle:bind('rule') },
      providers: {
        register:bind('provider'),
        get:(name,game,detail) => this.provide(name,game,detail),
      },
      tactical: { registerController: (spec,opts) => register('controller', spec,opts) },
      commands: { register: (spec,opts) => register('menu:' + (spec.category ?? 'city'), spec,opts) },
      ui: {
        menu:bind('menu'), slot:bind('provider'),
        officer:{
          ...slots('officer',['fields','tabs','badges','art']),
          composition:(fn,opts) => register('provider:officer.composition', ctx => {
            const { G, game, officer, live } = ctx;
            const options = { soldiers:live?.soldiers, side:live?.side };
            return fn({ ...ctx, base:G.baseTroopComposition(game,officer,options),
              composition:G.troopComposition(game,officer,options),
              template:G.savedTroopComposition(game,officer,owner),
              setComposition:slots => G.setTroopComposition(game,officer,slots,owner) });
          },opts),
        },
        battle:slots('battle',['actions','results']),
        war:slots('war',['results']),
        city:slots('city',['fields','tabs']),
        faction:slots('faction',['tabs']),
        map:slots('map',['markers','overlays']),
        hud:slots('hud',['widgets']),
        settings:(fn,opts)=>register('provider:settings',fn,opts),
        scenarioSelect:(fn,opts)=>register('provider:scenarioSelect',fn,opts),
        notifications:(fn,opts)=>register('on:ui.notifications',fn,opts),
      },
      secrets: { register: (spec,opts) => register('secret', spec,opts) },
      on:bind('on'), modify:bind('modify'),
    };
  }

  provide(name,game,detail) {
    const results = [];
    for (const {plugin,value} of this.entries('provider:' + name)) {
      try {
        const item = value(this.payload(plugin,game,detail));
        if (item !== undefined) results.push(item);
      } catch (error) { this.report(plugin.id,error); }
    }
    return results;
  }

  payload(plugin, game, detail) {
    const ctx = Object.assign(this.context(plugin,game),detail);
    if (ctx.city) {
      ctx.cityId ??= ctx.city.id;
      ctx.governor ??= ctx.city.officers?.[0];
      ctx.faction ??= ctx.city.faction;
    }
    // Tactical squads carry a side and slot, not an officer ID.
    const unit = ctx.unit ?? ctx.attacker ?? ctx.event?.u;
    const side = ctx.duel?.side ?? ctx.battle?.side;
    let actor;
    if (side) {
      const key = unit?.side ?? ctx.event?.side ?? ctx.side?.key ?? ctx.side ?? ctx.starter;
      actor = side[key];
      if (ctx.duel && (key==='a'||key==='d')) ctx.targetOfficerId ??= side[key==='a'?'d':'a']?.id;
      const target = ctx.target ?? ctx.event?.t;
      if (target?.side) ctx.targetOfficerId ??= side[target.side]?.id;
    }
    if (ctx.field) {
      const target = ctx.target ?? ctx.event?.t;
      if (target?.id != null) ctx.targetOfficerId ??= target.id;
    }
    ctx.officerId ??= ctx.officer?.id ?? actor?.id ?? unit?.id ?? ctx.executor;
    if (ctx.officerId != null) ctx.officer ??= game?.officers?.[ctx.officerId];
    return ctx;
  }

  // Only bindings have campaign lifetime. Keep the payload, the active
  // service list, settings and the secret values local to each dispatch.
  bindings = new WeakMap();
  binding(plugin,game,slot) {
    const last = this.lastBinding;
    if (last && last.game === game && last.plugin === plugin && last.slot === slot &&
        last.factory === this.services.actions) return last;
    let cache = this.bindings.get(game);
    if (!cache) {
      cache = new WeakMap();
      this.bindings.set(game,cache);
    }
    let api = cache.get(plugin);
    if (!api || api.slot !== slot || api.factory !== this.services.actions) {
      api = {game,plugin,slot, factory:this.services.actions, actions:this.services.actions?.(game),
        state:stateContext(plugin,game).state, random:n => this.services.rng(game)(n),
        stats:statsFor(this,game,plugin), traits:traitAPI(this,game,plugin.id), titles:titleAPI(this,game,plugin.id)};
      cache.set(plugin,api);
    }
    if (game === this.current) this.lastBinding = api;
    return api;
  }

  context(plugin, game) {
    if (!game) return { ...this.services, game, actions:undefined, ...stateContext(plugin,game),
      stats:undefined, traits:undefined, titles:undefined, random:n => this.services.rng(game)(n) };
    const slot = game.mods?.[plugin.id];
    const api = this.binding(plugin,game,slot);
    return { ...this.services, game, actions:api.actions, settings:slot?.settings ?? {},
      secrets:plugin.storage === 'record' ? game : slot?.secrets ?? {}, state:api.state,
      stats:api.stats, traits:api.traits, titles:api.titles, random:api.random };
  }

  // Each callback may grant or revoke traits before the next listener runs.
  // Resume at the original priority position even if the selection changes.
  *selected(rows,game,detail,knownId) {
    const unit=detail?.unit ?? detail?.attacker ?? detail?.event?.u;
    const sides=detail?.duel?.side ?? detail?.battle?.side;
    const side=unit?.side ?? detail?.event?.side ?? detail?.side?.key ?? detail?.side ?? detail?.starter;
    const id=officerId(this,game,knownId ?? detail?.officerId ?? detail?.officer?.id ??
      sides?.[side]?.id ?? unit?.id ?? detail?.executor);
    let after=-1;
    while (true) {
      const person=membership(this,game,id);
      const battle=detail?.battle;
      const effects=battle?.getEffectStacks ? battle.effectRecords : null;
      const revision=effects?.revision;
      let lists=person.lists;
      if (effects) {
        person.battles ??= new WeakMap();
        lists=person.battles.get(effects);
        if (!lists) { lists=new WeakMap(); person.battles.set(effects,lists); }
      }
      let plan=lists.get(rows);
      if (!plan || plan.effects!==effects || plan.revision!==revision) {
        const selected=rows.filter(({scope})=>{
          if (scope?.spec) return person.active.has(scope.spec);
          if (!scope?.effect) return true;
          // Other rulesets and restored plain arrays resolve scope in the
          // registered effect handler until they supply an index.
          return effects!==null && (effects?.byId?.has(scope.effect) ?? true);
        });
        plan={selected,effects,revision};
        lists.set(rows,plan);
      }
      let changed=false;
      for (const row of plan.selected) {
        if (row.order<=after) continue;
        yield row;
        if (person!==membership(this,game,id) ||
            (battle?.getEffectStacks && battle.effectRecords!==effects) || effects?.revision!==revision) {
          after=row.order;
          changed=true;
          break;
        }
      }
      if (!changed) return;
    }
  }

  // These calls have a fixed shape in the vanilla rules. Direct mod.emit /
  // modify calls still accept arbitrary extra fields through payload().
  officerStat(game,officer,key,rows) {
    let result = officer[key];
    const active=this.scoped?.has(rows) && game ? this.selected(rows,game,null,officer.id) : rows;
    for (const {plugin,value} of active) {
      try {
        const ctx = this.context(plugin,game);
        ctx.officer = officer;
        ctx.officerId = officer.id;
        ctx.key = key;
        const next = value(result,ctx);
        if (Number.isFinite(next)) result=next;
      } catch (error) { this.report(plugin.id,error); }
    }
    return result;
  }

  cityTurnStart(game,city,date) {
    const rows=this.cityRows;
    for (const {plugin,value} of this.scoped?.has(rows) && game ? this.selected(rows,game) : rows) {
      try {
        const ctx = this.context(plugin,game);
        ctx.city=city;
        ctx.cityId=city.id;
        ctx.governor=city.officers?.[0];
        ctx.faction=city.faction;
        ctx.year=date.year;
        ctx.month=date.month;
        ctx.officerId=undefined;
        value(ctx);
      } catch (error) { this.report(plugin.id,error); }
    }
  }

  emit(name, game, detail) {
    if (this.trackStats && this.current===game) recordStats(this,game,name,detail);
    if (name==='officer.defected' && this.has('officer.factionChanged'))
      this.emit('officer.factionChanged',game,{...detail,faction:detail.faction??detail.city?.faction});
    const rows=this.listeners.get(name) ?? empty;
    const active=this.scoped?.has(rows) && game ? this.selected(rows,game,detail) : rows;
    for (const { plugin, value, filter } of active) {
      if (filter && !matches(filter,detail)) continue;
      try { value(this.payload(plugin,game,detail)); }
      catch (error) { this.report(plugin.id, error); }
    }
  }

  async sequence(name, game, detail) {
    if (name === 'month.start' && this.has('traits')) expireTraits(this,game);
    if (this.trackStats && this.current===game) recordStats(this,game,name,detail);
    const rows=this.listeners.get(name) ?? empty;
    const active=this.scoped?.has(rows) && game ? this.selected(rows,game,detail) : rows;
    for (const { plugin, value, filter } of active) {
      if (filter && !matches(filter,detail)) continue;
      try { await value(this.payload(plugin,game,detail)); }
      catch (error) { this.report(plugin.id, error); }
    }
  }

  // Unlike numeric modifiers, a rule can select a policy or explicitly return null.
  rule(name, game, initial, detail) {
    let result = initial;
    for (const { plugin, value, filter } of this.entries('rule:' + name)) {
      if (filter && !matches(filter,detail)) continue;
      try {
        const next = value(Object.assign(this.payload(plugin,game,detail),{ previous:result }));
        if (next !== undefined) result = next;
      } catch (error) { this.report(plugin.id, error); }
    }
    return result;
  }

  // Fixed battle and command arguments already identify their actor.
  // All other calls retain full event inference, including custom rulesets.
  modify(name, game, initial, detail, actorId) {
    let result = initial;
    const rows=this.modifiers.get(name) ?? empty;
    const active=this.scoped?.has(rows) && game ? this.selected(rows,game,detail) : rows;
    for (const { plugin, value, filter } of active) {
      if (filter && !matches(filter,detail)) continue;
      try {
        const ctx = actorId == null ? this.payload(plugin,game,detail) :
          Object.assign(this.context(plugin,game),detail,{officerId:actorId,officer:detail.officer ?? game.officers[actorId]});
        if (actorId != null && detail.city) {
          ctx.cityId=detail.city.id;
          ctx.governor=detail.city.officers?.[0];
          ctx.faction=detail.city.faction;
        }
        const next = value(result,ctx);
        if (Number.isFinite(next)) result = next;
      } catch (error) { this.report(plugin.id, error); }
    }
    return result;
  }

  notify(name, game) {
    for (const p of this.plugins.values()) {
      try { p.lifecycle[name]?.(this.context(p, game)); }
      catch (error) { this.report(p.id, error); }
    }
  }

  start(game, loaded, prefs, secrets, required) {
    this.exit();
    this.memberships.delete(game);
    this.bindings.delete(game);
    this.current = game;
    rememberRequirements(game, this.plugins, required);
    for (const p of this.plugins.values()) {
      try { prepare(p, game, prefs, secrets, loaded); }
      catch (error) { this.report(p.id, error); }
    }
    this.notify(loaded ? 'load' : 'new', game);
  }

  exit() {
    if (this.current) this.notify('exit', this.current);
    this.lastBinding = null;
    this.current = null;
  }

  dispose() {
    this.exit();
    this.notify('dispose');
    this.memberships = new WeakMap();
    this.scoped = null;
    this.lastBinding = null;
    this.bindings = new WeakMap();
    this.plugins.clear();
    this.names.clear();
    this.statKeys.clear();
    this.stableStats=true;
    this.trackStats=false;
    this.handlers.clear();
    this.modifiers.clear();
    this.listeners.clear();
    this.statRows = this.cityRows = empty;
    this.statIndex = null;
    this.definitions.clear();
    this.grants.clear();
    this.innateTraits.clear();
  }
}
export const mods = new Runtime();
