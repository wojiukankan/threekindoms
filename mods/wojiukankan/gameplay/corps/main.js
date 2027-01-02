import { allocate, colors, corpsSnapshot, efficiency, month, reconcile } from './manager.js';
import { deliver } from './logistics.js';
import { campaign, complete, defend } from './military.js';
import { emergency, govern } from './policy.js';
import { manage, showReport } from './ui.js';

function finishGoals(ctx,a) {
  a.orders = a.orders.filter(o => !o.done && !(o.kind === 'siege' && complete(ctx,a,o)));
  if (a.policy === 'attack' && a.goal && complete(ctx,a,a.goal)) {
    a.policy = 'defend';
    delete a.goal;
    ctx.note(ctx.t('finished'));
  }
}

async function step(ctx,a) {
  finishGoals(ctx,a);
  for (const order of a.orders) {
    const result = order.kind === 'siege' ? await campaign(ctx,a,order) : deliver(ctx,a,order);
    if (result) return result;
  }
  const urgent = emergency(ctx,a);
  if (urgent) return urgent;
  if ((a.policy === 'attack' && a.goal || a.policy === 'balanced') && !a.orders.some(o => o.kind === 'siege')) {
    const res = await campaign(ctx,a,a.policy === 'attack' ? a.goal : null);
    if (res) return res;
  }
  return govern(ctx,a);
}

export function register(mod) {
  const t = mod.t;
  mod.secrets.register({id:'autonomy',default:false,name:t('shortName'),description:t('description'),refresh:'strategy'});
  mod.ui.menu('faction',{id:'manage',label:t('menu'),visible:ctx => ctx.secrets.autonomy,
    onClick:async ctx => {
      await manage({...ctx,t});
      ctx.refreshStrategy?.();
    }});
  mod.modify('city.developmentGain',efficiency);
  mod.modify('faction.directCities',(count,ctx) => {
    if (ctx.secrets.autonomy && ctx.faction === ctx.game.player)
      return count - reconcile(ctx).reduce((n,a) => n+a.ids.length,0);
  });
  mod.providers.register('office.corps',corpsSnapshot);
  mod.providers.register('strategy.districts',ctx => corpsSnapshot(ctx).map(({id,ids}) =>
    ({id,ids,color:colors[id],name:t('group',{n:id})})));
  mod.ui.city.fields(ctx => {
    const {city,game,G,ui} = ctx;
    if (city.faction !== game.player) return;
    const group = corpsSnapshot(ctx).find(a => a.ids.includes(city.id));
    if (!group) return;
    return ui.h('div',{class:'city-district'},
      ui.h('b',{style:{color:colors[group.id]}},t('group',{n:group.id})),
      ui.h('span',{},t('leader')+' '+G.name(group.leader)),
      ui.h('span',{},t(group.policy)));
  });
  mod.providers.register('office.corpsLeaders',({secrets,state,game})=>secrets.autonomy
    ? (state.get('groups')??[]).filter(a=>a.ids.some(id=>{
        const c=game.cities[id];
        return c?.faction===game.player && c.officers.includes(a.leader);
      })).map(a=>a.leader) : []);
  mod.on('faction.turnStart',allocate);
  mod.on('war.defenseControl',ctx => defend({...ctx,t}));
  mod.on('war.end',ctx => {
    const { game:g, state, war, result, secrets } = ctx;
    if (!secrets.autonomy) return;
    if (war.defender === g.player && state.get('groups')?.some(a => a.ids.includes(war.city))) {
      // A commander can be lost even when the garrison holds the city.
      reconcile(ctx);
      return;
    }
    if (result.winner !== g.player || war.attacker !== g.player) return;
    const a = state.get('groups')?.find(a => a.id === war.corpsId);
    if (a && !a.ids.includes(war.city)) a.ids.push(war.city);
  });
  let notes;
  mod.on('corps.note',({text}) => notes?.push(text));
  mod.on('faction.turnEnd',async ctx => {
    const {game:g,G,state,secrets,faction,ui,log} = ctx;
    if (!secrets.autonomy || g.player !== faction || state.get('issued') !== month(g)) return;
    const groups = reconcile(ctx);
    if (!groups.some(a => a.books)) return;
    const report = { date:G.formatYear(g.year) + '/' + (g.month+1), rows:[] };
    const env = { ...ctx, t, note:text => notes.push(text) };
    let count = 0;
    try {
      for (const a of groups) {
        notes = [];
        report.rows.push({id:a.id, leader:a.leader, notes});
        while (a.books > 0 && !g.over && G.citiesOf(g,g.player).length < g.cities.length) {
          if (!reconcile(ctx).includes(a)) break;
          const before = new Map(a.ids.map(id => [g.cities[id],g.cities[id].gold]));
          const result = await step(env,a);
          if (!result.paid) a.books--;
          count++;
          const cost = before.get(result.city) - result.city.gold;
          notes.push(G.cityName(result.city.id) + ' · ' + result.msg + (cost > 0 ? '  ' + t('cost',{n:cost}) : ''));
          if (!result.failed && G.officerCity(g,a.leader)?.faction === g.player)
            mod.emit('corps.success',g,{leader:a.leader});
          reconcile(ctx);
          finishGoals(env,a);
        }
      }
    } finally { notes = null; }
    if (!count) return;
    report.count = count;
    state.set('report',report);
    log?.(t('summary',report));
    if (ui?.panel) {
      ctx.refreshStrategy?.();
      await showReport(env,report);
    }
  });
}
