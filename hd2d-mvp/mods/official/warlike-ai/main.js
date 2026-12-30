import * as policy from './policy.js';
import { option } from '../option.js';

export function register(mod) {
  option(mod, 'warlike', 'warlike', { category:'faction', change(game, on) { if (!on) delete game.warlikeFought; } });

  mod.rules.register('ai.policy', ({ game, previous }) => {
    const tier = policy.tier(game);
    if (!tier) return;
    return {
      ...previous,
      extraPoints:policy.extraPoints(game),
      prelude:policy.warlikePrelude,
      weights:policy.adjustWeights,
      searchOdds:policy.searchOdds(game),
      recruitLoyalty:policy.aiRecruitLoyalty,
      giveDrop:policy.giveDrop(game),
      keepDrop:policy.keepDrop(game),
      sourceExtra:policy.sourceExtra(game),
      pickTarget:tier.target === 'original' ? previous.pickTarget : policy.pickTarget,
      strengthCheck:tier.strength ? policy.strongEnough : previous.strengthCheck,
      development:tier.devK ?? previous.development,
      rewardThreshold:policy.rewardThreshold,
      rewardCap:tier.surplusRewardBelow ?? previous.rewardCap,
      domestic:policy.pickDomestic,
    };
  });
  mod.modify('ai.income', (value, { game, city, kind }) => policy.aiIncome(game, city, kind, value));
  mod.on('war.end', ({ game, war }) => {
    if (game.warlike) policy.markFought(game, war);
  });
}
