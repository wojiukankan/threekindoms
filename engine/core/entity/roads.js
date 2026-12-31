// Keep the authored neighbour order: the AI breaks ties by the first road.
export function connect(cities, roads) {
  const ids = new Map(cities.map(c => [c.key,c.id]));
  for (const c of cities) c.roads = roads[c.key].map(key => ids.get(key));
  return cities;
}

export const neighbours = (data,id) => data.cities[id].roads;

export function firstHop(roads,from,to,allowed) {
  const queue = [[from]], seen = new Set([from]);
  for (const [id, first] of queue) {
    for (const n of roads(id)) {
      if (seen.has(n) || !allowed(n)) continue;
      if (n === to) return first ?? n;
      seen.add(n);
      queue.push([n,first ?? n]);
    }
  }
}
