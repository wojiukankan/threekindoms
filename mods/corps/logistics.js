import { cities } from './manager.js';

// Return the first hop of a shortest friendly route.
function next({ game:g, G }, from, to, allowed) {
  const queue = [[from]], seen = new Set([from]);
  for (const [id, first] of queue) {
    for (const n of G.roads(id)) {
      if (seen.has(n) || g.cities[n].faction !== g.player || !allowed(g.cities[n])) continue;
      if (n === to) return first ?? n;
      seen.add(n);
      queue.push([n,first ?? n]);
    }
  }
}

export function deliver(ctx, a, order) {
  const { game:g, G, t } = ctx, {to, kind} = order;
  if (g.cities[to]?.faction !== g.player) return;
  const units = kind === 'recall' || kind === 'reinforce';
  const sources = cities(g,a).filter(c => c.id !== to);
  if (units) {
    const id = order.officer ?? sources.flatMap(c => c.officers.slice(1))
      .filter(id => g.officers[id].soldiers > 0).sort((x,y) => g.officers[y].soldiers - g.officers[x].soldiers)[0];
    if (id == null || G.isRuler(g,id)) return;
    const c = G.officerCity(g,id);
    if (!c || c.faction !== g.player || c.officers.length < 2) return;
    if (c.id === to) { order.done = true; return; }
    const hop = next(ctx,c.id,to,b => b.officers.length < 10);
    if (hop == null) return;
    const res = G.moveOfficers(g,c.id,hop,[id],'corps');
    if (!res.ok) return;
    order.officer = id;
    order.done = hop === to;
    return { city:c, msg:res.msg };
  }
  const from = order.via == null ? sources.sort((x,y) => y[kind]-x[kind]) : [g.cities[order.via]];
  for (const c of from) {
    if (c.faction !== g.player || !c[kind]) continue;
    const hop = next(ctx,c.id,to,b => b[kind] < 9999);
    if (hop == null) continue;
    const amount = Math.min(order.amount, order.cargo ?? order.amount, c[kind], 9999-g.cities[hop][kind]);
    const before = g.cities[hop][kind];
    const res = G.transport(g,c.id,hop,kind === 'gold' ? amount : 0,kind === 'rice' ? amount : 0,0,'corps');
    if (!res.ok) continue;
    const received = g.cities[hop][kind] - before;
    order.amount -= amount - received;
    if (hop === to || !received) {
      order.amount -= received;
      order.done = !order.amount;
      delete order.via; delete order.cargo;
    } else { order.via = hop; order.cargo = received; }
    return { city:c, msg:t(kind) + ' ' + received + ' → ' + G.cityName(hop) };
  }
}

export function supply(ctx,a,to,front = false) {
  if (to == null) return;
  const g = ctx.game, dst = g.cities[to];
  for (const c of cities(g,a)) {
    if (c.id === to) continue;
    for (const kind of ['rice','gold']) {
      const reserve = kind === 'gold' ? a.keepGold : a.keepRice;
      if (front && dst[kind] >= reserve) continue;
      const amount = Math.floor((c[kind]-reserve)*a.share/100);
      if (amount <= 0) continue;
      const order = { kind, to, via:c.id, amount };
      const result = deliver(ctx,a,order);
      if (!result) continue;
      if (!order.done) a.orders.push(order);
      return result;
    }
  }
}
