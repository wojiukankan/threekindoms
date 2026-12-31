// The rules and database belong to the same page. Select once, before the first
// game or restored battle, never during a turn. Node starts with synchronous defaults.
export const vanilla = Object.freeze({id:'vanilla',version:'1.0.0',
  capabilities:['city.management','faction.orders','war.expedition','war.tactical','ai.strategy','officer.succession']});
const registry = new Map([[vanilla.id,{meta:vanilla,rules:{}}]]);
let current=registry.get(vanilla.id);
export const activeRuleset=()=>current.meta;
export const rulesetId=ref=>typeof ref==='string' ? ref : ref?.id ?? vanilla.id;
export const hasRule=key=>typeof current.rules[key]==='function';
export function registerRuleset(meta,rules,state) {
  registry.set(meta.id,{meta,rules,state});
}
export function selectRuleset(ref) {
  const next=registry.get(rulesetId(ref));
  if (!next) return false;
  current=next;
  return true;
}

// Keep imported bindings stable, including calls made inside the vanilla modules.
// There is no asynchronous work or plugin event in this dispatch.
export function rule(key,base) {
  return function() {
    const fn=current.rules[key];
    return fn ? fn(base,...arguments) : base.apply(this,arguments);
  };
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
