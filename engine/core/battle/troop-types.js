import { t } from '../../i18n/i18n.js';
import { mods } from '../../mod/runtime.js';

// Base kinds continue to determine standing orders, turn order and animation
// fallbacks. Only string keys belong in the officer's saved composition.
const baseTypes = new Map(['inf','arc','cav'].map(base => [base, Object.freeze({
  key:base, base, get name() { return t('tactical.legend_' + base); },
  actions:base === 'cav' ? 2 : 1, range:base === 'arc' ? 4 : 1,
  attack:1, defense:1, upkeep:1, counter:1, abilities:Object.freeze([]),
})]));
const types = new WeakMap();
const nonnegative = (n, fallback = 1) => Number.isFinite(n) && n >= 0 ? n : fallback;
const positive = n => Number.isFinite(n) && n > 0 ? n : 1;
const appearances = { inf:'soldier', arc:'archer', cav:'cavalry' };

export function troopInfo(key) {
  if (baseTypes.has(key)) return baseTypes.get(key);
  if (typeof key !== 'string' || !key.includes('/')) return;
  const spec = mods.definition('troops',key);
  const base = baseTypes.get(spec?.base);
  if (!base) return;
  if (!types.has(spec)) {
    types.set(spec,Object.freeze({
      ...spec,
      name:spec.name || spec.id,
      actions:Math.floor(nonnegative(spec.actions,base.actions)),
      attack:nonnegative(spec.attack), defense:positive(spec.defense), upkeep:nonnegative(spec.upkeep),
      range:Math.max(1,Math.floor(nonnegative(spec.range,base.range))),
      counter:spec.counter ?? 1,
      terrain:Array.isArray(spec.terrain) ? spec.terrain : undefined,
      appearance:baseTypes.has(spec.appearance) ? appearances[spec.appearance] : spec.appearance,
      abilities:spec.abilities ?? base.abilities,
    }));
  }
  return types.get(spec);
}

export function troopTypes() {
  const keys = new Set(mods.entries('definition:troops').map(({ value }) => value.key));
  return [...baseTypes.values(), ...Array.from(keys, troopInfo).filter(Boolean)];
}

// Start with native damage after its equipment and arm corrections. Short
// keys in a counter table cover a whole kind; a full key takes precedence.
export function troopCounter(info, key, kind) {
  const table = info?.counter;
  return nonnegative(typeof table === 'number' ? table : table?.[key] ?? table?.[kind]);
}

export function troopDamage(damage, attacker, target, battle, ranged, hit) {
  const a = troopInfo(attacker.troop), d = troopInfo(target.troop);
  let attack = a?.attack ?? 1, defense = d?.defense ?? 1;
  let counter = troopCounter(a,target.troop,target.kind);
  if (battle && (mods.has('unit.attackPower') || mods.has('unit.defensePower') || mods.has('unit.counterBonus'))) {
    const ctx = { battle, attacker, target, ranged, unit:attacker,
      primaryTarget:hit?.primaryTarget ?? target, secondary:!!hit?.secondary, scale:hit?.scale ?? 1 };
    attack = nonnegative(mods.modify('unit.attackPower', battle.g, attack, ctx));
    defense = positive(mods.modify('unit.defensePower', battle.g, defense, { ...ctx, unit:target }));
    counter = nonnegative(mods.modify('unit.counterBonus', battle.g, counter, ctx));
  }
  const amount = damage * attack * counter / defense;
  return Number.isFinite(amount) ? amount : damage;
}
