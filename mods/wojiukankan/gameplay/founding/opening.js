import { fitAttributes } from './attributes.js';

// A search candidate is free once their debut year arrives. Automatic recruits
// already belong to a house, even before they enter its capital.
export function foundingChoices(opening, G) {
  const year = opening.start?.year ?? 189;
  const cities = opening.cities.filter(c => !c.placeholder && c.faction === G.NONE && !c.officers.length);
  const officers = opening.officers.filter(o => !o.clone && !o.placeholder && o.appear === 'search_city'
    && o.year <= year && (o.death == null || o.death >= year));
  return { cities, officers };
}

// A pick is either a free officer's ID or a player-created officer local to this save.
export function startFaction(G, opening, launch, picks) {
  launch(G.nextFactionId(opening.factions), (g, order) => foundFaction(G, g, picks, order));
}

function foundFaction(G, g, { ruler, city, officers }, order) {
  const home = g.cities[city];
  home.faction = g.player;
  home.officers = [ruler, ...officers].map((pick, index) => {
    let o;
    if (Number.isInteger(pick)) {
      o = g.officers[pick];
    } else {
      const id = g.officers.length, values = fitAttributes(pick);
      o = { id, localName: pick.name, art: pick.art, debut: g.year, origin: city, birth: g.year - 20,
        death: g.year + 50, ...values, maxHp: values.hp,
        loyalty: 90, level: 1, exp: 0, soldiers: 0, weapon: 0, armor: 0, army: 'plain' };
      if (pick.artKey) o.artKey = pick.artKey;
      if (pick.peerlessTrait) o.peerlessTrait = pick.peerlessTrait;
      g.officers.push(o);
      (g.clones ??= []).push(id);
    }
    o.loc = city;
    o.status = G.SERVING;
    if (!index) o.loyalty = 100;
    return o.id;
  });
  G.registerClones(g);

  // Keep the neutral slot empty even on maps that originally ended at house 6.
  const n = g.player + 1;
  for (const f of g.factions) while (f.alliance.length < n) f.alliance.push(0);
  while (g.factions.length < n) {
    const id = g.factions.length, mine = id === g.player;
    g.factions.push({ id, ruler: mine ? home.officers[0] : null, city: mine ? city : null,
      ai: !mine, alliance: Array(n).fill(0) });
  }
  g.realm ??= {};
  g.realm.customFaction = g.player;
  g.realm.turnOrder = [g.player, ...order];
}
