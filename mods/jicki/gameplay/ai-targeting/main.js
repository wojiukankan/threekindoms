function exposure(game, G, source, target) {
  const hostile = f => f !== G.NONE && f !== source.faction &&
    !G.relationship(game,source.faction,f);
  let flanks = 0;
  for (const id of G.roads(source.id)) {
    if (id !== target.id && hostile(game.cities[id].faction)) flanks++;
  }
  // Count plausible nearby support only as a risk, never create an army.
  const support = G.roads(target.id).some(id => {
    const c = game.cities[id];
    return c.faction !== target.faction && c.officers.length >= 2 && c.rice >= 60 &&
      hostile(c.faction) && G.relationship(game,target.faction,c.faction) > 0;
  });
  return Math.min(3,flanks) * 3 + (support ? 5 : 0);
}

export function register(mod) {
  mod.modify('ai.targetScore', (score,{game, G, settings, city, target, faction, baseScore, preferred}) => {
    if (faction === game.player || !game.factions[faction]?.ai) return score;
    const defender = game.cities[target];
    const troops = G.troopsOf(game,defender);
    // Replace only vanilla's starting score. Keep bonuses from other mods,
    // including the coalition's +200, regardless of registration order.
    let value = score - baseScore + (preferred ? settings.preference : 0);
    value -= Math.min(10,defender.officers.length) * 3 + Math.min(40,troops/200);
    value += Math.min(10,city.officers.length);
    if (settings.food) {
      const war = {from:city.id,city:target,attacker:faction,defender:defender.faction,def:{ids:defender.officers}};
      const daily = G.warFoodCost(game,defender.officers,{war,side:'def',preview:true});
      if (daily) value += 8 * Math.max(0,1 - defender.rice / (daily * 20));
    }
    if (settings.flanks) value -= exposure(game,G,city,defender);
    if (settings.pressure) value += Math.min(8,G.citiesOf(game,defender.faction).length);
    return value;
  });
}
