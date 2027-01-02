import { cities, corpsSnapshot, owner } from './manager.js';
import { enemy } from './policy.js';

async function manualControl({state,G,ui,t},city,describe) {
  const mode = state.get('war') ?? 'auto';
  if (mode !== 'ask') return mode === 'manual';
  return await ui.choice(G.cityName(city.id),[t('manual'),t('auto')],describe?.()) === 0;
}

export async function defend(ctx) {
  const {city,control,game,G,t,attacker,commander,ids,from} = ctx;
  const group = owner(corpsSnapshot(ctx),city.id);
  if (!group) return;
  control.automatic = !await manualControl(ctx,city,() => {
    control.announced = true;
    return t('invasion',{
      group:t('group',{n:group}), city:G.cityName(city.id), house:G.factionName(game,attacker),
      from:G.cityName(from), lead:G.name(commander), troops:ids.reduce((sum,id) => sum+game.officers[id].soldiers,0),
    });
  });
}

function targets(ctx,a) {
  const {game:g,G} = ctx;
  return cities(g,a).flatMap(from => G.roads(from.id).map(id => ({from,to:g.cities[id]})))
    .filter(({to}) => enemy(ctx,to) || to.faction === G.NONE);
}

export function complete(ctx,a,goal) {
  if (goal.kind === 'siege') return ctx.game.cities[goal.to]?.faction === ctx.game.player;
  if (goal.kind === 'house') return !ctx.game.cities.some(c => c.faction === goal.to);
  return !targets(ctx,a).some(({to}) => enemy(ctx,to));
}

export async function campaign(ctx,a,goal) {
  if (a.paused) return;
  const { game:g, G, battle, t, io } = ctx;
  const leader = g.officers[a.leader];
  const ratio = (goal ? [1.65,1.25,.9][a.stance] : 1.8) + (leader.int-leader.war)/500;
  const candidates = targets(ctx,a).filter(({to}) => !goal || (goal.kind === 'siege' ? goal.to === to.id :
    goal.kind === 'house' ? goal.to === to.faction : enemy(ctx,to)));
  candidates.sort((x,y) => G.troopsOf(g,x.to)-G.troopsOf(g,y.to));
  for (const {from,to} of candidates) {
    const ids = from.officers.filter(id => !G.isRuler(g,id) && g.officers[id].hp > 20 && g.officers[id].soldiers)
      .sort((x,y) => g.officers[y].war-g.officers[x].war).slice(0,from.officers.length-1);
    if (!ids.length) continue;
    const empty = to.faction === G.NONE;
    if (empty) ids.splice(1);
    const strength = ids.reduce((n,id) => n+g.officers[id].soldiers,0);
    const rice = Math.max(30,G.marchFoodCost(g,{from:from.id,to:to.id,ids}));
    if (!goal && (from.gold < 50 || from.rice < 150)) continue;
    if (strength < ratio * G.troopsOf(g,to) || from.rice < rice+50) continue;
    const args = {from:from.id,to:to.id,ids,commander:ids[0],gold:Math.min(50,Math.floor(from.gold/3)),rice};
    if (battle.canMarch?.(g,args,'corps') === false) continue;
    const manual = !empty && await manualControl(ctx,to);
    // Charge before entering a suspendable battle. A resume continues with the remaining books.
    a.books--;
    if (empty) battle.occupyEmpty(g,args);
    else {
      const war = battle.setupWar(g,args); war.corpsId = a.id;
      if (manual) {
        g.books = 0;
        await battle.command(war);
      } else {
        G.takeLevelUps(g);
        const res = battle.autoBattle(g,war);
        for (const up of G.takeLevelUps(g)) {
          if (ids.includes(up.id)) ctx.note(t('promotion',{who:G.name(up.id),lv:up.to,war:up.war-up.warFrom}));
        }
        await G.checkFactions(g,io,res.adrift);
      }
    }
    const won = to.faction === g.player;
    if (won && !a.ids.includes(to.id)) a.ids.push(to.id);
    return {city:from, paid:true, failed:!won, msg:t(won ? 'won' : 'lost',{city:G.cityName(to.id)})};
  }
}
