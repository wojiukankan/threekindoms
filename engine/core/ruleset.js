// The rules and database belong to the same page. Select once, before the first
// game or restored battle, never during a turn. Node starts with synchronous defaults.
export const vanilla = Object.freeze({id:'vanilla',version:'1.0.0',
  capabilities:['city.management','faction.orders','war.expedition','war.tactical','ai.strategy','officer.succession']});
const registry = new Map([[vanilla.id,{meta:vanilla,rules:{}}]]);
let current=registry.get(vanilla.id);
const bindings=[];
export const activeRuleset=()=>current.meta;
export const rulesetId=ref=>typeof ref==='string' ? ref : ref?.id ?? vanilla.id;
export const hasRule=key=>typeof current.rules[key]==='function';
export function registerRuleset(meta,rules,state) {
  registry.set(meta.id,{meta,rules,state});
}
export function selectRuleset(ref) {
  const next=registry.get(rulesetId(ref));
  if (!next) return false;
  if (current===next) return true;
  current=next;
  for (const bind of bindings) bind();
  return true;
}

// Keep imported bindings stable, including calls made inside the vanilla modules.
// There is no asynchronous work or plugin event in this dispatch.
export function bindRule(key,base,assign) {
  const bind=()=>assign(hasRule(key) ? current.rules[key].bind(undefined,base) : base);
  bindings.push(bind);
  bind();
}
export function rule(key,base) {
  let run;
  bindRule(key,base,fn=>{ run=fn; });
  return function() { return run.apply(this,arguments); };
}

export function ruleClass(key,Base) {
  const types=new WeakMap();
  function type() {
    if (!hasRule(key)) return Base;
    if (!types.has(current)) types.set(current,current.rules[key](Base));
    return types.get(current);
  }
  // Static restoration methods use this.prototype, just like a normal subclass.
  const handle=new Proxy(function(){},{
    get:(_,k)=>Reflect.get(type(),k),
    construct(_,args,newTarget) {
      const Class=type();
      return Reflect.construct(Class,args,newTarget===handle ? Class : newTarget);
    },
  });
  return handle;
}

// Optional per-game state. Keep the vanilla record byte-for-byte unchanged.
// The script version describes the release, the schema describes persisted data.
const schema = () => current.state?.version ?? 1;
function stamp(data) {
  const {id,version}=current.meta;
  return {id,version,schema:schema(),data};
}
export function initRules(game) {
  if (current.meta.id!==vanilla.id)
    game.ruleState=stamp(current.state?.create?.(game) ?? {});
  return game;
}
export function ruleProblem(game,ready=true) {
  const saved=game.ruleState;
  const id=saved?.id ?? rulesetId(game.content?.ruleset);
  if (!ready || id!==current.meta.id) return {id,reason:'restoreRules'};
  if (saved && saved.schema!==schema() && !current.state?.migrate)
    return {id,reason:'ruleSchema'};
  return null;
}

// Only migrate the in-memory copy at entry to play. Slot previews, editor reads
// and backup validation never execute migration code or rewrite stored bytes.
export function restoreRules(game) {
  const problem=ruleProblem(game);
  if (problem || current.meta.id===vanilla.id) return problem;
  const old=game.ruleState;
  try {
    if (!old) game.ruleState=stamp({});
    else if (old.schema!==schema()) {
      const data=current.state.migrate(structuredClone(old.data),old.schema,schema());
      if (data===undefined || data?.then) return {id:old.id,reason:'ruleSchema'};
      game.ruleState=stamp(data);
    } else game.ruleState=stamp(old.data);
    return null;
  } catch {
    return {id:current.meta.id,reason:'ruleSchema'};
  }
}
