import { bindRule } from '../../../../engine/core/ruleset.js';
import { NONE, playableFactions } from '../../../../engine/core/game/context.js';

const original = ['dong_zhuo','yuan_shao','cao_cao','sun_ce','liu_bei','liu_zhang','ma_teng'];
const profile = f => Number.isInteger(f.like) && original[f.like] ? f.like : (original.includes(f.key) ? original.indexOf(f.key) : 1);

// Preserve H12's draw and record layout if the supplied rotations already fit.
export function rotation(opening,spec) {
  const ids=playableFactions(opening).map(f=>f.id);
  const rows=spec?.turnOrders ?? opening.rules.turn_orders;
  const fits=row=>row.length===ids.length && new Set(row).size===ids.length && row.every(id=>ids.includes(id));
  if (!spec?.turnOrders && rows?.length && rows.every(fits)) return rows;
  return rows?.length ? rows.map(row=>[...new Set([...row.filter(id=>ids.includes(id)),...ids])]) : [ids];
}

export function setupRealm(g,opening,orders,spec) {
  const realm={};
  if (orders!==opening.rules.turn_orders) realm.turnOrder=orders[g.order];
  for (const f of playableFactions(opening)) {
    const id=f.id, model=profile(f);
    const patch=spec?.factions?.find(row=>row.id===id);
    if (model!==(f.like??id) || patch?.like!=null) (realm.profiles??={})[id]=model;
    // Reusing a vanilla seat for a different house does not give it the previous
    // house's heirs. An explicit list, including an empty one, takes precedence.
    const changed=patch?.key && patch.key!==original[id];
    const heirs=f.heirs ?? spec?.succession?.[id] ?? (changed ? [] : null);
    if (heirs) (realm.succession??={})[id]=[...heirs];
    for (const [other,months] of Object.entries(f.alliance??{})) {
      const target=Number(other);
      if (target!==id && target!==NONE && g.factions[target]?.ruler!=null && months>0)
        g.factions[id].alliance[target]=g.factions[target].alliance[id]=months;
    }
  }
  if (Object.keys(realm).length) g.realm=realm;
}
export let aiProfile;
bindRule('aiProfile',(g,data,f)=>g.realm?.profiles?.[f] ?? data.factions[f]?.like ?? (f<7?f:0),fn=>{ aiProfile=fn; });
export const heirsOf=(g,data,f)=>g.realm?.succession?.[f] ?? data.succession?.[f] ?? [];
