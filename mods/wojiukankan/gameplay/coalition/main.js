const TERM = 36, COOLDOWN = 12;
const monthOf = g => g.year * 12 + g.month;
const borders = (g, G, city, target) => G.roads(city.id).some(id => g.cities[id].faction === target);

// Count the whole map, including vacant cities. Never count the owner's troops
// or delegated cities separately. A tie goes to the lower faction id.
function candidates(g, G, cities) {
  const size = new Map();
  for (const { faction:f } of cities) {
    if (f !== G.NONE && G.alive(g, f)) size.set(f, (size.get(f) ?? 0) + 1);
  }
  const targets = [...size.keys()].filter(f => size.get(f) * 3 >= cities.length)
    .sort((a,b) => size.get(b) - size.get(a) || a - b);
  for (const target of targets) {
    const members = new Set();
    for (const city of cities) {
      const f = city.faction;
      if (f !== target && f !== g.player && size.has(f) && g.factions[f].ai &&
          borders(g, G, city, target) && !G.relationship(g, f, target)) members.add(f);
    }
    if (members.size >= 2) return { target, members:[...members] };
  }
}

function signTreaties(mod, g, members) {
  // Native bilateral timers tick before month.start, including while this MOD is off.
  for (let i = 0; i < members.length; i++) {
    const faction = members[i], a = g.factions[faction].alliance;
    for (const target of members.slice(i + 1)) {
      const b = g.factions[target].alliance;
      if (a[target] >= TERM) continue;
      a[target] = b[faction] = TERM;
      mod.emit('alliance.created', g, { faction, target, duration:TERM, source:'mod' });
    }
  }
}

function supply(g, G, cities, league, first) {
  for (const c of cities) {
    if (!league.members.includes(c.faction)) continue;
    const front = borders(g, G, c, league.target);
    const add = (key, n) => {
      const room = Math.max(0, G.cityCap(g, c, key) - c[key]);
      c[key] += Math.min(n, room);
    };
    add('reserve', 200 + (front && first ? 3000 : 0));
    if (front) {
      add('gold', 100 + (first ? 600 : 0));
      add('rice', 150 + (first ? 1200 : 0));
    }
  }
}

function current({ game, state }) {
  const league = state.get('league');
  if (league && monthOf(game) < league.end) return league;
}

function member(ctx) {
  const league = current(ctx);
  if (league?.members.includes(ctx.faction)) return league;
}

function summary(mod, {game:g, G}, league, key) {
  return mod.t(key, {
    target:G.factionName(g, league.target),
    members:league.members.map(f => G.factionName(g, f)).join(mod.t('separator')),
    months:league.end - monthOf(g),
  });
}

export function register(mod) {
  mod.on('month.start', ctx => {
    const { game:g, G, state, log } = ctx;
    const now = monthOf(g);
    if (state.get('lastMonth') === now) return;
    state.set('lastMonth', now);
    let league = state.get('league');
    if (league) {
      league.members = league.members.filter(f => G.alive(g, f));
      if (now >= league.end || !G.alive(g, league.target) || league.members.length < 2) {
        log?.(summary(mod, ctx, league, 'ended'));
        state.set('nextMonth', Math.min(now, league.end) + COOLDOWN);
        state.set('league', null);
        league = null;
      }
    }
    if (now < state.get('nextMonth')) return;
    const cities = G.activeCities(g);
    const first = !league;
    if (first) {
      const group = candidates(g, G, cities);
      if (!group) return;
      league = { ...group, end:now + TERM };
      state.set('league', league);
      signTreaties(mod, g, league.members);
      log?.(summary(mod, ctx, league, 'formed'));
    }
    supply(g, G, cities, league, first);
  });

  // Both hooks run after the difficulty and Warlike AI adjustments.
  mod.modify('city.income', (amount, ctx) => member(ctx) ? amount * 2 : amount);
  mod.modify('ai.commandScore', (score, ctx) =>
    ctx.action === 'attack' && member(ctx) ? score * 3 : score);
  mod.modify('ai.targetScore', (score, ctx) => {
    const league = member(ctx);
    // A policy's preferred city starts at 100. Keep its lead among eligible
    // coalition targets and leave the normal ranking alone off the front.
    if (league && ctx.game.cities[ctx.target].faction === league.target) return score + 200;
  });

  mod.ui.menu('faction', {
    id:'status', label:mod.t('menu'), visible:current,
    onClick(ctx) {
      const league = current(ctx);
      if (league) return ctx.ui.dialog({ title:mod.t('menu'),
        text:summary(mod, ctx, league, 'status') + '\n' + mod.t('bonuses') });
    },
  });
}
