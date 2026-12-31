import { prepareRoster } from './roster.js';
import { bindBattles } from './battles.js';
import { connect } from './roads.js';
import { DEFAULT_MAP, mapCatalog, readMap } from '../../resources/maps.js';
// Browser and Node share the same assembly. Each read returns fresh JSON, as the game
// adds map fields and may later append officers. Row order in the opening is immaterial.
export const DEFAULT_SCENARIO = 'vanilla-189';

function combine(templates, opening, build) {
  const byId = new Map(opening.map(row => [row.id, row]));
  return templates.map(row => build(row, byId.get(row.id))).sort((a, b) => a.id - b.id);
}

export async function readScenario(read, id = DEFAULT_SCENARIO) {
  const dir = 'scenarios/' + id;
  const [scenario, catalog] = await Promise.all([read(dir+'/scenario.json'), mapCatalog(read)]);
  // Earlier scenario manifests could use map as a save namespace only.
  const sharedDir=scenario.shared ? 'scenarios/'+scenario.shared : dir;
  const binding = scenario.map?.id ?? scenario.map;
  const [layout, people, equipment, composition, formations, skirmish_maps,
    shared, roster, holdings, events, strategy] = await Promise.all([
    readMap(read, catalog.includes(binding) ? binding : DEFAULT_MAP),
    ...['database/officers/index', 'database/equipment/index', 'database/troops/composition',
      'database/troops/formations', 'database/maps/skirmishes', 'database/rules',
      sharedDir + '/officers', dir + '/cities', sharedDir + '/events', sharedDir + '/strategy',
    ].map(path => read(path + '.json')),
  ]);
  const { cities: places, sites: map, battles: maps, fields } = layout;

  if (layout.roads) connect(places,layout.roads);

  prepareRoster({scenario,people,places,holdings,roster,events,strategy});
  // Preserve even the export's field order so old tools get byte-identical JSON.
  const officers = combine(people, roster, ({ id, key, hp, war, int, virtue, army, death, art, look },
    { loyalty=0, exp=0, soldiers=0, weapon=0, armor=0, level=1, appear='absent', year=scenario.start.year, city=null, faction=null }={}) =>
    ({ id, key, hp, war, int, loyalty, virtue, exp, soldiers, weapon, armor, level, army, appear, year, city, faction, death,
      ...(art!=null?{art}:{}), ...(look?{look}:{}) }));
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
  bindBattles(data,layout.bindings);
  if (layout.manifest.id !== DEFAULT_MAP) {
    data.geography = layout.manifest;
    for (const kind of ['drought','flood']) {
      const key=kind+'_cities', original=shared.rules[key];
      data.rules[key]=cities.filter(c=>c.calamity ? c.calamity===kind : original.includes(c.boardId??c.id)).map(c=>c.id);
    }
  }
  if (layout.locales) data.strings = layout.locales;
  for (const [lang,file] of Object.entries(scenario.locales??{})) {
    const labels=typeof file==='string' ? await read(dir+'/'+file) : file;
    data.strings??={};
    data.strings[lang]={...data.strings[lang],...labels};
  }
  if (scenario.balance) data.rules.balance=scenario.balance;
  if (scenario.houseOrder) data.rules.houseOrder=scenario.houseOrder;
  const {version,ruleset}=scenario;
  return { data, map, start:scenario.start, manifest:{version,map:scenario.map,ruleset} };
}

// Only read summaries here. Opening a preview must never change the active database.
export async function scenarioCatalog(read,{samples=false,active}={}) {
  const ids=await read('scenarios/index.json');
  const rows=await Promise.all(ids.map(async id=>{
    const dir='scenarios/'+id+'/';
    const row=await read(dir+'scenario.json');
    const labels=row.labels ? await read(dir+row.labels) : {};
    return {...row,name:labels?.[row.name]??row.name,description:labels?.[row.description]??row.description};
  }));
  return rows.filter(row=>!row.sample || samples || row.id===active);
}
