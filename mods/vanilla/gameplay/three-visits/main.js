import { t } from '../../../../engine/i18n/i18n.js';
import { name, queueHead, searchQueue } from '../../../../engine/core/game/game.js';
import { option } from '../option.js';

export function register(mod) {
  option(mod, 'sangu', 'sangu', { category:'faction', refresh:'talent' });

  const required = 3;
  mod.rules.register('talent.search', ({ game, city, previous }) => {
    if (previous || !game.sangu) return;
    const head = queueHead(game, searchQueue(city.id));
    if (!head?.ready) return;
    const visits = game.visits ??= {};
    visits[head.id] = (visits[head.id] || 0) + 1;
    if (visits[head.id] >= required) {
      return { id:head.id, msg:t('rules.sangu_join', { who:name(head.id) }) };
    }
  });
  mod.on('talent.join', ({ game, id }) => {
    if (game.visits) delete game.visits[id];
  });
  mod.on('talent.hint', ({ game, head, parts }) => {
    if (game.sangu) parts.push(t('game.talent_visits', { n:game.visits?.[head.id] || 0, max:required }));
  });
}
