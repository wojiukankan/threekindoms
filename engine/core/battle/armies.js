import { mods } from '../../mod/runtime.js';
import { stat } from '../game/context.js';
import { troopComposition } from './troops.js';
import { troopInfo, troopCounter } from './troop-types.js';

// A whole army has no selected skirmish formation or castle tile. Use its
// normal line-up and the same integer split as Tactical.deploy().
function squads(game, officer, side, war) {
  const line = troopComposition(game, officer, { war, side:side === 'att' ? 'a' : 'd' });
  const size = Math.floor(officer.soldiers / (line.length || 1));
  const remainder = officer.soldiers % (line.length || 1);
  return line.map((troop,i) => {
    const info = troopInfo(troop);
    return { troop, info, kind:info.base, idx:i + 1, soldiers:size + (i < remainder ? 1 : 0) };
  });
}

function weightedSoldiers(game, ids, side, war) {
  let total = 0;
  for (const id of ids) {
    const officer = game.officers[id];
    if (!mods.has('troops')) total += officer.soldiers;
    else for (const row of squads(game,officer,side,war)) total += row.soldiers * row.info.upkeep;
  }
  return total;
}

// Pure quote. Only the field's daily tick deducts rice. Both AI forecasts
// and the expedition slider use the exact same units and rounding.
function foodQuote(game, ids, { side = 'att', field, war = field?.war, preview = true } = {}) {
  const soldiers = weightedSoldiers(game,ids,side,war);
  const base = Math.floor(soldiers * 4 / 1000);
  const daily = mods.has('war.foodCost')
    ? Math.max(0, Math.floor(mods.modify('war.foodCost',game,base,{ ids, side, field, war, preview, unit:null })))
    : base;
  return { soldiers, base, daily };
}

export function warFoodCost(game, ids, options) {
  return foodQuote(game,ids,options).daily;
}

// Pack 30 days of rice. Keep the original corps rounding on a partial army,
// unless a daily cost modifier supplies a different rate for this expedition.
export function marchFoodCost(game, { from, to, ids }) {
  const war = { from, city:to, attacker:game.cities[from].faction, defender:game.cities[to].faction, att:{ ids } };
  const { soldiers, base, daily } = foodQuote(game,ids,{ war });
  return daily === base ? Math.ceil(soldiers * 12 / 100) : daily * 30;
}

// Automatic battles use the original whole-hundreds projection for the
// represented days. The first estimate and the survivor bill can differ.
export function autoFoodCost(game, ids, side, days, war) {
  return Math.floor(Math.floor(weightedSoldiers(game,ids,side,war) / 100) * (days * 4) / 10);
}

function army(game, war, side) {
  const ids = war[side].ids;
  const officers = ids.map(id => game.officers[id]);
  const counts = new Map();
  const units = officers.map(officer => {
    const troops = squads(game,officer,side,war);
    for (const { troop, soldiers } of troops) counts.set(troop,(counts.get(troop) ?? 0) + soldiers);
    return { officer, troops };
  });
  return { side, ids, officers, units, counts };
}

function counterAgainst(info, enemy) {
  if (typeof info.counter === 'number') return troopCounter(info);
  let total = 0, count = 0;
  for (const [key,n] of enemy.counts) {
    total += n * troopCounter(info,key,troopInfo(key).base);
    count += n;
  }
  return count ? total / count : 1;
}

function strength(game, war, team, enemy) {
  const { side, ids, officers, units } = team;
  const faction = side === 'att' ? war.attacker : war.defender;
  const context = { war, side, faction, ids, officers, units, enemy:enemy.units };
  const bonus = 10 * (officers[0]?.exp >> 12 || 0);
  let power = 0, soldiers = 0, adjustment = 0;
  for (const { officer, troops } of units) {
    const commander = officer.id === ids[0], value = stat(game,officer,'war');
    const detail = { ...context, officer, commander, troops };
    let effective = 0;
    for (const row of troops) {
      const { info } = row;
      const factor = Math.sqrt(info.attack * info.defense * counterAgainst(info,enemy));
      const amount = row.soldiers * (Number.isFinite(factor) ? factor : 1);
      effective += Math.max(0, mods.modify('war.autoTroopStrength',game,amount,{ ...detail, ...row }));
    }
    power += value;
    soldiers += effective;
    if (mods.has('war.autoOfficerStrength')) {
      const initial = value / 10 + effective / 100 + (commander ? bonus : 0);
      adjustment += Math.max(0,mods.modify('war.autoOfficerStrength',game,initial,detail)) - initial;
    }
  }
  // Keep both floors at army level so merely inspecting troop types cannot
  // lower the score of partially filled squads or multi-officer forces.
  const amount = Math.max(0, Math.floor(power / 10) + Math.floor(soldiers / 100) + bonus + adjustment);
  return Math.max(0, mods.modify('war.autoStrength',game,amount,context));
}

export function autoStrengths(game, war) {
  if (!mods.has('troops') && !mods.has('war.autoStrength') &&
      !mods.has('war.autoTroopStrength') && !mods.has('war.autoOfficerStrength')) {
    const original = ids => Math.floor(ids.reduce((v,id) => v + stat(game,game.officers[id],'war'),0) / 10)
      + Math.floor(ids.reduce((v,id) => v + game.officers[id].soldiers,0) / 100)
      + 10 * (game.officers[ids[0]]?.exp >> 12 || 0);
    return { att:original(war.att.ids), def:original(war.def.ids) };
  }
  const a = army(game,war,'att'), d = army(game,war,'def');
  return { att:strength(game,war,a,d), def:d.ids.length ? strength(game,war,d,a) : 0 };
}
