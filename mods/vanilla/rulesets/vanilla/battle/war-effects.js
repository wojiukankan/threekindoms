// Field status records contain only campaign IDs and JSON data. A unit effect
// follows the officer; an army effect stays with its side of this war.
import { mods } from '../../../../../engine/mod/runtime.js';
import { addExp } from '../officers.js';

const ref = target => target?.id ?? target;
const definition = row => mods.definition('warEffects',row.id);
function detail(field,row) {
  const unit = field.units.find(u=>u.id===row.caster);
  const target = field.units.find(u=>u.id===row.target);
  return {field,war:field.war,day:field.day,id:row.id,effect:row,unit,target,
    side:target?.side ?? row.target,officerId:row.caster,data:row.data,remaining:row.days};
}
export function getWarEffect(field,id,target) {
  if (!field.warEffects || !mods.definition('warEffects',id)) return;
  const key=ref(target);
  return field.warEffects.find(row=>row.id===id && row.target===key);
}

export function warEffectBadges(field,unit) {
  const badges=[];
  for (const row of field.warEffects ?? []) {
    if (row.target!==unit.id && row.target!==unit.side) continue;
    const spec=definition(row);
    if (spec) badges.push({id:row.id,name:spec.name ?? spec.id,days:row.days});
  }
  return badges;
}

export function addWarEffect(field,id,{target,caster,days,data={}}) {
  const spec=mods.definition('warEffects',id);
  const key=ref(target), duration=Math.floor(days ?? spec?.days);
  if (!spec || field.over || !Number.isFinite(duration) || duration<1) return;
  if (key!=='att' && key!=='def' && !field.units.some(u=>u.id===key && !u.gone)) return;
  const rows=field.warEffects ??= [];
  const i=rows.findIndex(row=>row.id===id && row.target===key);
  const row={id,target:key,caster:ref(caster),days:duration,applied:field.day,data};
  if (i<0) rows.push(row);
  else rows[i]=row;
  field.effectRevision=(field.effectRevision ?? 0)+1;
  mods.emit('war.effectApplied',field.g,{...detail(field,row),refreshed:i>=0});
  return row;
}

function expire(field,row,reason) {
  const i=field.warEffects.indexOf(row);
  if (i<0) return false;
  field.warEffects.splice(i,1);
  field.effectRevision++;
  mods.emit('war.effectExpired',field.g,{...detail(field,row),reason});
  return true;
}
export function removeWarEffect(field,id,target) {
  const row=getWarEffect(field,id,target);
  return !!row && expire(field,row,'removed');
}

export function tickWarEffects(field) {
  const hits=[];
  // Iterate the day's original records. onDay can refresh, remove or add a
  // status, including another record for the same unit, without double ticks.
  for (const row of field.warEffects.slice()) {
    const spec=definition(row);
    if (!spec || row.applied>=field.day || !field.warEffects.includes(row)) continue;
    const ctx=detail(field,row);
    const {unit,target}=ctx;
    if (target?.gone) { expire(field,row,'gone'); continue; }
    let damage=0;
    if (spec.onDay) {
      const loss=n=>{
        if (!target || target.gone) return 0;
        const dealt=field.tickDamage(unit,target,row.id,n);
        damage+=dealt;
        return dealt;
      };
      const experience=n=>{ if (unit && n>0 && Number.isFinite(n)) addExp(field.g,unit.id,Math.floor(n)); };
      try {
        spec.onDay(mods.payload(mods.plugins.get(spec.owner),field.g,{...ctx,loss,experience}));
      } catch(error) { mods.report(spec.owner,error); }
    }
    if (damage) {
      hits.push({u:target,loss:damage,name:spec.name ?? spec.id});
      mods.emit('war.strategyTick',field.g,{...ctx,damage});
    }
    if (field.warEffects.includes(row) && --row.days<=0) expire(field,row,'expired');
  }
  return hits;
}
