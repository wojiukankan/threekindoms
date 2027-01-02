const tiers = { off:0, low:1, medium:2, high:3 };

// Ownership follows the army, including a defending army that attacks first.
// Automatic orders alone do not make an officer part of a computer faction.
function computer(game, faction) {
  return faction != null && faction !== game?.player && game?.factions[faction]?.ai;
}

function bonus({game, settings}, faction) {
  if (!computer(game,faction)) return 0;
  return 2 * (tiers[settings.strength] ?? (game.level + 1));
}

function chooseTarget({game, G, settings, battle, unit, attacks, cmd, previous}) {
  if (previous || !settings.aim || unit.kind === 'gen' || attacks.length < 2 ||
      !computer(game,battle.side[unit.side].faction)) return;

  const counters = G.troopInfo(unit.troop)?.counter;
  let best, highest = -Infinity;
  for (const {unit:enemy, ranged} of attacks) {
    if (cmd === 'surround' && enemy.kind === 'gen') continue;
    const multiplier = typeof counters === 'number' ? counters
      : counters?.[enemy.troop] ?? counters?.[enemy.kind] ?? 1;
    const defense = G.troopInfo(enemy.troop)?.defense ?? 1;
    // Compare only legal attacks. A nearly defeated enemy is worth finishing
    // even if a healthy squad is a somewhat better troop matchup.
    const urgency = enemy.hp <= 20 ? 40 : enemy.hp <= 40 ? 15 : 0;
    const score = urgency + 30 * multiplier / defense + (ranged ? 6 : 0)
      + (enemy.kind === 'gen' ? 12 : 0) - enemy.hp / 10;
    if (score > highest) { best = enemy; highest = score; }
  }
  if (best) return {type:'attack', target:best};
}

export function register(mod) {
  mod.modify('unit.basePower', (n,ctx) =>
    n + bonus(ctx,ctx.battle.side[ctx.attacker.side].faction));
  mod.modify('battle.tacticPoints', (n,ctx) => n + bonus(ctx,ctx.side.faction) / 2);
  mod.modify('war.strategyChance', (n,ctx) =>
    n > 0 ? n + bonus(ctx,ctx.field.faction(ctx.unit.side)) : n);
  mod.modify('duel.winChance', (n,ctx) =>
    ctx.cmd === 'attack' && n > 0 ? n + bonus(ctx,ctx.duel.side[ctx.side].faction) : n);
  mod.rules.register('ai.battleAction', chooseTarget);

  // Auto-resolve counts ten points of martial skill as one army point.
  mod.modify('war.autoStrength', (n,ctx) =>
    ctx.settings.autoBattle ? n + ctx.ids.length * bonus(ctx,ctx.faction) / 10 : n);
}
