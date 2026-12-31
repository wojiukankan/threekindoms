// Only these two decisions differ from vanilla. Ordinary gameplay hooks still apply.
export const rules = {
  books(base, ...args) { return base(...args) + 2; },
  unified(_base, game, faction = game.player) {
    if (game.factions[faction]?.ruler == null) return false;
    return game.cities.filter(c=>!c.placeholder && c.faction===faction).length>=5;
  },
};
