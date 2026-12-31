import { citiesOf, isRuler, capturedLoyalty } from '../../../../engine/core/game/game.js';
import { option } from '../option.js';

export function register(mod) {
  option(mod, 'noWarDeath', 'no_war_death', { category:'officer', row:'war_death', refresh:'talent' });

  mod.rules.register('war.lethalFate', ({ game }) => game.noWarDeath ? 'captured' : undefined);
  mod.rules.register('talent.preferenceLost', ({ game, faction }) => game.noWarDeath
    ? game.factions[faction]?.ruler == null || !!game.preferLost?.includes(faction)
    : undefined);
  // Capture history also matters if the option is switched on later.
  mod.on('faction.rulerCaptured', ({ game, faction }) => {
    if (!(game.preferLost ??= []).includes(faction)) game.preferLost.push(faction);
  });
  mod.on('war.casualties', ({ game, war, dead, captured }) => {
    if (!game.noWarDeath) return;
    for (const id of dead.splice(0)) (war.att.ids.includes(id) ? captured.byDef : captured.byAtt).push(id);
  });
  mod.rules.register('war.retreatTargets', ({ game, field, unit, ruler }) =>
    game.noWarDeath && ruler ? field.roomTargets(unit) : undefined);
  mod.rules.register('war.retreatOrder', ({ game, previous }) => game.noWarDeath
    ? [...previous].sort((a,b) => isRuler(game,b.id) - isRuler(game,a.id)) : undefined);
  mod.rules.register('war.overflowCity', ({ game, id, faction }) => game.noWarDeath && isRuler(game,id)
    ? citiesOf(game,faction).find(c => c.officers.length < 10) : undefined);
  mod.rules.register('war.stranded', ({ game, id, adrift, city, winner, prisoners, place }) => {
    if (!game.noWarDeath || !isRuler(game,id) || adrift.includes(id)) return;
    const dest = [city, ...citiesOf(game,winner)].find(c => c.faction === winner && c.officers.length < 10);
    if (!dest) return;
    place(game,winner,[id],dest.id);
    if (game.factions[winner].ruler !== id) {
      game.officers[id].loyalty = capturedLoyalty(game.officers[id].loyalty);
      prisoners.push(id);
    }
    return true;
  });
}
