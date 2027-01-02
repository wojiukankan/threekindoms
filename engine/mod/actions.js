// Game-bound commands. Use the same mutations as the core, without spending a
// player command book here (the command UI handles the book on success).
// The methods close over the game, never individual cities or officers. Share
// them across callbacks, without retaining a campaign after it is discarded.
const bindings = new WeakMap();
export function actions(G, game) {
  const cached = bindings.get(game);
  if (cached?.G === G) return cached.api;
  const api = {
    city: {
      develop: (cid, id, field, cost, source = 'mod') => G.develop(game, cid, id, field, cost, source),
      prevent: (cid, id, cost, source = 'mod') => G.prevent(game, cid, id, cost, source),
      recruit: (cid, hundreds) => G.conscript(game, cid, hundreds, 'mod'),
      assignTroops: (cid, id, delta) => G.assignTroops(game, cid, id, delta,'mod'),
      governor: cid => game.officers[game.cities[cid].officers[0]],
    },
    officer: {
      addExp: (id, amount) => G.addExp(game, id, amount),
      changeLoyalty: (id, delta) => G.changeLoyalty(game, id, delta),
      troopCap: id => G.troopCap(game,id),
      equip: (id,item) => G.wearEquip(game,id,item,'mod'),
      unequip: (id,kind) => G.unequip(game,id,kind),
      stat: (id, key) => G.officerStat(game, id, key),
      maxHp: (officer,id) => G.maxHp(officer,id,game),
    },
  };
  Object.freeze(api.city);
  Object.freeze(api.officer);
  bindings.set(game,{G,api:Object.freeze(api)});
  return api;
}
