import { registerTitle, titleActive } from './titles.js';
import { fullKey, traitActive } from './traits.js';
// Definition keys belong to the registering plugin. Keep code out of saved games.
export const collections = ['traits','titles','skills','strategies','effects','warEffects','items','equipment','troops',
  'buildings','technologies','events','officers','factions','scenarios'];

export function definitionAPI(runtime,owner,register) {
  return Object.fromEntries(collections.map(kind=>{
    const type='definition:'+kind;
    const isSkill=kind==='skills';
    const resolve=id=>isSkill ? runtime.skillKey(owner,id) : fullKey(owner,id);
    return [kind,{
      ...(kind==='traits' ? {
        assign:(officer,id,options={})=>register('traitGrant',{
          officer,key:resolve(id),level:typeof options==='number' ? options : options.level,
        }),
      } : {}),
      ...(isSkill ? {
        assign:(officer,skill,options)=>register('skillGrant',{officer,skill},options),
        has:(officer,id)=>runtime.hasSkill(officer,resolve(id)),
        of:officer=>runtime.skillsOf(officer),
      } : {}),
      register(spec,options) {
        const key=owner+'/'+spec.id;
        const entry={...spec,owner,key};
        register(type,entry,options);
        if (kind==='titles') registerTitle(runtime,entry,register,options);
        // Arbitrary actor callbacks can refer to someone other than the
        // acting officer. Leave those on the general dispatch path.
        const scope = entry.actor ? null : kind==='effects' ? {effect:key} :
          kind==='traits' || kind==='titles' ? {spec:entry} : null;
        const active=ctx=>{
          if (kind==='titles' && !titleActive(runtime,entry,ctx)) return false;
          if (kind==='traits' && !traitActive(runtime,entry,ctx)) return false;
          if (kind==='effects') {
            const battle=ctx.battle;
            if (!battle?.getEffectStacks) return false;
            const target=entry.actor ? entry.actor(ctx) : ctx.unit ?? ctx.attacker ?? ctx.event?.u ?? ctx.side;
            if (entry.actor && target == null) return false;
            ctx.effectStacks=battle.getEffectStacks(key,target);
            if (!ctx.effectStacks) return false;
            ctx.effectStrength=battle.getEffectStrength(key,target);
          }
          if (kind==='warEffects') {
            const target=entry.actor ? entry.actor(ctx) : ctx.side ?? ctx.unit;
            ctx.warEffect=ctx.field?.getWarEffect?.(key,target);
            if (!ctx.warEffect) return false;
          }
          if (isSkill && runtime.has('assigned:'+key)) {
            const actor=entry.actor ? entry.actor(ctx) : ctx.unit?.id??ctx.executor??ctx.officerId??ctx.attacker?.id;
            if (!runtime.hasSkill(actor,key)) return false;
          }
          return !entry.when || entry.when(ctx);
        };
        for (const [name,fn] of Object.entries(entry.modifiers ?? {})) {
          register('modify:'+name,(n,ctx)=>active(ctx) ? fn(n,ctx) : n,options,scope);
        }
        for (const [name,fn] of Object.entries(entry.on ?? {})) {
          register('on:'+name,ctx=>{ if (active(ctx)) return fn(ctx); },options,scope);
        }
        return key;
      },
      list:()=>[...(isSkill ? runtime.baseSkills.values() : []),...runtime.entries(type).map(row=>row.value)],
      get:id=>runtime.definition(kind,resolve(id)),
    }];
  }));
}
