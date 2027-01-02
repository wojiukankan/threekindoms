import { cities } from './manager.js';
import { deliver, supply } from './logistics.js';

export function enemy({game:g,G}, c) {
  return c.faction !== g.player && c.faction !== G.NONE && !(G.relationship?.(g,g.player,c.faction) ?? g.factions[g.player].alliance[c.faction]);
}

export function threat(ctx,c) {
  const {G,game:g} = ctx;
  return Math.max(0,...G.roads(c.id).map(id => g.cities[id]).filter(e => enemy(ctx,e)).map(e => G.troopsOf(g,e)));
}

function civil({game:g,G}, c, leader) {
  const best = [...c.officers].sort((x,y) => g.officers[y].int-g.officers[x].int)[0];
  if (c.gov < 50 && c.rice >= 100 && g.officers[c.officers[0]].virtue >= 20)
    return G.charity(g,c.id,0,100,'corps');
  if (c.gold >= 26) {
    if (c.disaster < 60) return G.prevent(g,c.id,best,G.disasterCost(g,best),'corps');
    const fields = ['land','industry','pop'];
    const score = k => k === 'pop' ? c.pop / 4 : c[k] + (k === 'industry' ? (c.gold - c.rice) / 5 : 0);
    const field = fields.filter(k => !G.statFull(c,k)).sort((x,y) => score(x)-score(y))[0];
    if (field && (c[field] < 400 || leader.int >= 75))
      return G.develop(g,c.id,best,field,G.devCost(g,best),'corps');
    for (const id of c.officers) {
      const res = G.study(g,c.id,id,'corps');
      if (res.ok) return res;
    }
    if (field) return G.develop(g,c.id,best,field,G.devCost(g,best),'corps');
  }
  const id = leader.virtue >= 70 ? [...c.officers].sort((x,y) => g.officers[y].virtue-g.officers[x].virtue)[0] : best;
  const result = G.search(g,c.id,id,'corps');
  if (result.offer != null && c.gold >= G.commandCost(g,result.price,'hire',c,id,'corps'))
    return G.hire(g,c.id,result.offer,result.price,id,'corps');
  return result;
}

function arm({game:g,G,t}, c) {
  const ids = [...c.officers].sort((x,y) => g.officers[y].war-g.officers[x].war);
  const need = G.conscriptNeed(g,c).need;
  const rate = G.draftRate?.(g,c,'corps') ?? {gain:100};
  const n = rate.gain ? Math.min(5,G.conscriptMax(c,g,'corps'),Math.ceil(need / rate.gain)) : 0;
  const result = n ? G.conscript(g,c.id,n,'corps') : null;
  const reserve = c.reserve;
  for (const id of ids) {
    const cap=G.troopCap?.(g,id) ?? 1000;
    for (let last=-1; g.officers[id].soldiers < cap && c.reserve >= 100 && last!==g.officers[id].soldiers;) {
      last=g.officers[id].soldiers;
      G.assignTroops(g,c.id,id,100,'corps');
    }
  }
  if (result || c.reserve < reserve) return result ?? {ok:true, msg:t('assign',{n:reserve-c.reserve})};
  for (const id of ids) {
    const o = g.officers[id];
    if (o.hp < G.maxHp(o) && c.gold >= 50 && G.data().cities[c.id].facilities.hospital) return G.heal(g,c.id,id,'corps');
    if (o.loyalty < 75 && c.gold >= 20) return G.reward(g,c.id,id,20,false,'corps');
    for (const eq of G.data().cities[c.id].shop ?? []) {
      const e = G.data().equipment[eq];
      if (!e || o[e.kind] || e.price > c.gold) continue;
      const res = G.buyEquip(g,c.id,id,eq,'corps');
      if (res.ok) return res;
    }
  }
  if (c.rice < 250 && c.gold >= 80) return G.buyRice(g,c.id,100,'corps');
}

export function emergency(ctx,a) {
  const {game:g,G} = ctx;
  for (const city of cities(g,a)) {
    if (threat(ctx,city) <= G.troopsOf(g,city)) continue;
    if (G.conscriptNeed(g,city).need > 0 || city.reserve >= 100) {
      const result = arm(ctx,city);
      if (result?.ok) return {city,msg:result.msg};
    }
  }
}

export function govern(ctx,a) {
  const {game:g,G} = ctx, leader = g.officers[a.leader];
  const list = cities(g,a), troops = c => G.troopsOf(g,c);
  const danger = c => threat(ctx,c) - troops(c);
  const front = list.filter(c => threat(ctx,c)).sort((x,y) => danger(y)-danger(x))[0];
  if (front && (danger(front) > 0 || ['attack','defend'].includes(a.policy))) {
    if (danger(front) > 0) {
      const res = arm(ctx,front);
      if (res?.ok) return { city:front, msg:res.msg };
    }
    const help = supply(ctx,a,front.id,true);
    if (help) return help;
    const back = list.find(c => c !== front && c.officers.length > 1 && !threat(ctx,c));
    if (back && front.officers.length < 10) {
      const order = { kind:'reinforce', to:front.id, officer:back.officers.slice(1).find(id => g.officers[id].soldiers) };
      if (order.officer != null) {
        const move = deliver(ctx,a,order);
        if (move) { if (!order.done) a.orders.push(order); return move; }
      }
    }
  }
  if (a.policy === 'support') {
    const help = supply(ctx,a,a.to);
    if (help) return help;
  }
  const military = ['arms','attack','defend'].includes(a.policy) ||
    (a.policy === 'balanced' && leader.war >= leader.int);
  const score = c => military ? troops(c) / c.officers.length - threat(ctx,c) : c.gov + c.disaster + (c.land+c.industry)/20;
  list.sort((x,y) => score(x)-score(y));
  for (const c of list) {
    if (a.policy === 'balanced' && c.gold >= 50 && G.data().cities[c.id].facilities.hospital) {
      const hurt = c.officers.find(id => g.officers[id].hp < G.maxHp(g.officers[id]));
      if (hurt != null) return {city:c,msg:G.heal(g,c.id,hurt,'corps').msg};
    }
    if (military || a.policy === 'balanced' && c.gold >= 100 && c.rice >= 100) {
      const res = arm(ctx,c);
      if (res?.ok) return {city:c,msg:res.msg};
    }
  }
  const city = list[0], result = civil(ctx,city,leader);
  return { city, msg:result.msg, failed:result.nothing || result.refused != null || result.offer != null };
}
