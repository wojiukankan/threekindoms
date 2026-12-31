// Game-bound commands. Use the same mutations as the core, without spending a
// player command book here (the command UI handles the book on success).
export function actions(G, game) {
  return {
    city: {
      develop: (cid, id, field, cost, source = 'mod') => G.develop(game, cid, id, field, cost, source),
      prevent: (cid, id, cost, source = 'mod') => G.prevent(game, cid, id, cost, source),
      recruit: (cid, hundreds) => G.conscript(game, cid, hundreds, 'mod'),
      assignTroops: (cid, id, delta) => G.assignTroops(game, cid, id, delta),
      governor: cid => game.officers[game.cities[cid].officers[0]],
    },
    officer: {
      addExp: (id, amount) => G.addExp(game, id, amount),
      changeLoyalty: (id, delta) => G.changeLoyalty(game, id, delta),
      stat: (id, key) => G.officerStat(game, id, key),
      maxHp: G.maxHp,
    },
  };
}
