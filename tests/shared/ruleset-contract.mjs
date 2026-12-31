// Imported without a test framework so the browser and Node exercise the same API.
import * as R from '../../engine/core/rules.js';
import * as G from '../../engine/core/game/game.js';

const groups = {
  opening:'newGame books bookAllowance run',
  economy:'income disaster riots',
  orders:'commandAvailable commandBookCost commandCost develop study hire transport allianceOffer',
  ai:'aiTurn aiDomestic housekeeping',
  battle:'setupWar Field Tactical Duel skirmish fight autoBattle resolveWar',
  succession:'checkFactions succession autoHeir crown',
  victory:'talentCount unificationScore',
};
export function contract() {
  for (const [group,list] of Object.entries(groups)) for (const key of list.split(' ')) {
    if (typeof R[key] !== 'function') throw Error(group+'.'+key);
    if (key in G && R[key] !== G[key]) throw Error('game.'+key);
  }
  const g=G.newGame(4,1,42);
  const copy=G.loadSnapshot(JSON.parse(JSON.stringify(g)));
  return [g.year,g.cities.length,g.officers.length,G.books(g,4),G.unified(g),G.storageKeys(g).root,
    copy.seed===g.seed,copy.player===g.player];
}
