// Browser and Node share the same assembly. Each read returns fresh JSON, as the game
// adds map fields and may later append officers. Row order in the opening is immaterial.
export const DEFAULT_SCENARIO = 'vanilla-189';

function combine(templates, opening, build) {
  const byId = new Map(opening.map(row => [row.id, row]));
  return templates.map(row => build(row, byId.get(row.id))).sort((a, b) => a.id - b.id);
}

export async function readScenario(read, id = DEFAULT_SCENARIO) {
  const dir = 'scenarios/' + id;
  const [people, places, equipment, composition, formations, maps, skirmish_maps, fields, map,
    shared, scenario, roster, holdings, events, strategy] = await Promise.all([
    'database/officers/index', 'database/cities/index', 'database/equipment/index',
    'database/troops/composition', 'database/troops/formations', 'database/maps/battles',
    'database/maps/skirmishes', 'database/maps/fields', 'database/maps/base-map', 'database/rules',
    dir + '/scenario', dir + '/officers', dir + '/cities', dir + '/events', dir + '/strategy',
  ].map(path => read(path + '.json')));

  // Preserve even the export's field order so old tools get byte-identical JSON.
  const officers = combine(people, roster, ({ id, key, hp, war, int, virtue, army, death },
    { loyalty, exp, soldiers, weapon, armor, level, appear, year, city, faction }) =>
    ({ id, key, hp, war, int, loyalty, virtue, exp, soldiers, weapon, armor, level, army, appear, year, city, faction, death }));
  const cities = combine(places, holdings, ({ id, key, ...site }, state) => ({ id, key, ...state, ...site }));
  const { books, ...common } = shared.rules;
  const { turn_orders, ...policy } = strategy;
  const byId = rows => rows.slice().sort((a,b)=>a.id-b.id);
  const data = {
    source: shared.source, factions:byId(scenario.factions), officers, cities, equipment:byId(equipment), ...events,
    search_outcomes: shared.search_outcomes, terrain_names: fields.terrain_names, maps,
    deploy: fields.deploy, villages: fields.villages, composition, persuade: shared.persuade,
    skirmish_maps, formations, rules: { books, turn_orders, ...common, ...policy },
  };
  if (scenario.balance) data.rules.balance=scenario.balance;
  if (scenario.houseOrder) data.rules.houseOrder=scenario.houseOrder;
  const {version,map:binding,ruleset}=scenario;
  return { data, map, start:scenario.start, manifest:{version,map:binding,ruleset} };
}
