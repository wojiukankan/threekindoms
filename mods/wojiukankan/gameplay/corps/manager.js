export const month = g => g.year * 12 + g.month;
export const colors = ['#ffd875','#74c5ff','#81dc9a','#d6a6ff','#ffa170'];
export const policies = ['balanced','civil','arms','defend','attack','support'];
export const owner = (groups, id) => groups.find(a => a.ids.includes(id))?.id ?? 0;
export const cities = (g, a) => a.ids.map(id => g.cities[id]);
export const staff = (g, a) => cities(g,a).flatMap(c => c.officers);
export const capital = g => g.factions[g.player].city;

export function create(groups) {
  const id = [1,2,3,4].find(n => !groups.some(a => a.id === n));
  if (!id) return;
  const a = { id, ids:[], books:0, policy:'balanced', orders:[], stance:1, keepGold:300, keepRice:500, share:50 };
  groups.push(a);
  return a;
}

function activeGroups(g, groups) {
  const used = new Set([capital(g)]);
  for (const a of groups) {
    a.ids = a.ids.filter(id => g.cities[id]?.faction === g.player && !used.has(id) && used.add(id));
    const officers = staff(g,a);
    if (!officers.includes(a.leader)) a.leader = officers[0];
  }
  return groups.filter(a => a.leader != null);
}

// A panel may ask repeatedly between turns, before the next reconciliation.
// Filter copies so reading the districts never transfers cities or commands.
export function corpsSnapshot({ game, secrets, state }) {
  if (!secrets.autonomy) return [];
  const groups = (state.get('groups') ?? []).map(({id,leader,ids,policy})=>({id,leader,ids,policy}));
  return activeGroups(game, groups);
}

export function reconcile({ game:g, state }) {
  const valid = activeGroups(g, state.get('groups') ?? []);
  state.set('groups',valid);
  return valid;
}

export function allocate(ctx) {
  const { game:g, state, faction, secrets } = ctx;
  if (!secrets.autonomy || faction !== g.player || state.get('issued') === month(g)) return;
  state.set('issued',month(g));
  for (const a of reconcile(ctx)) a.books = Math.ceil(a.ids.length / 2);
}

export function efficiency(gain, {game:g, city, action, source, secrets}) {
  if (!secrets.autonomy || source !== 'corps' || !gain) return gain;
  const stat = g.officers[city.officers[0]][action === 'gov' ? 'virtue' : 'int'];
  const rate = stat < 40 ? 6 : stat < 60 ? 7 : stat < 80 ? 8 : stat < 90 ? 9 : 10;
  return Math.max(1,Math.floor(gain * rate / 10));
}
