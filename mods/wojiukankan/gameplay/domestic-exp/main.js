const points = { land:4, industry:4, pop:4, disaster:4, gov:2, supplies:2, hire:8, study:2, sow:4, lure:10, ally:10 };

export function register(mod) {
  mod.secrets.register({ id:'experience', default:false, name:mod.t('shortName'), description:mod.t('description') });

  function award({ game, G, secrets, source, log, ui }, id, points) {
    const o = game.officers[id];
    if (!secrets.experience || !points || !o) return;
    const { exp, war } = o, hp = G.maxHp(o);
    const up = G.addExp(game, id, points * 50, false);
    if (source === 'ai' || o.exp === exp && !up) return;
    let text = mod.t('exp', { who:G.name(id), n:(o.exp - exp) / 50 });
    if (up) text += mod.t('level', { lv:o.level, war:o.war - war, hp:G.maxHp(o) - hp });
    if (source === 'corps') mod.emit('corps.note', game, { text });
    else {
      log?.(text);
      if (up) ui?.toast(text, 4000);
    }
  }

  function management(ctx, id) {
    if (!ctx.secrets.experience || id == null) return;
    const month = ctx.game.year * 12 + ctx.game.month;
    let seen = ctx.state.get('management');
    if (seen?.month !== month) ctx.state.set('management', seen = { month, ids:[] });
    if (seen.ids.includes(id)) return;
    seen.ids.push(id);
    award(ctx, id, 1);
  }

  function success(ctx) {
    const auto = ctx.source === 'corps';
    award(ctx, ctx.executor, points[ctx.action] * (auto ? .5 : 1));
    if (auto && ctx.city) management(ctx, ctx.city.officers[0]);
  }
  mod.on('city.developed', ctx => { if (ctx.gain > 0) success(ctx); });
  mod.on('mission.success', success);
  mod.on('officer.studySuccess', ctx => {
    if (ctx.result.gain > 0) success({ ...ctx, executor:ctx.officer.id, action:'study' });
  });
  mod.on('corps.success', ctx => management({ ...ctx, source:'corps' }, ctx.leader));
}
