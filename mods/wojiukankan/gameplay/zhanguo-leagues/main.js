// The actual treaties live in the opening data. No second timer or subsidy.
const campaigns=new Set(['356','318','284','260','230'].map(y=>'zhanguo-'+y));
const leagues={
  'zhanguo-318':{enemy:'zg_qin',allies:['zg_wei','zg_han','zg_zhao','zg_yan','zg_chu']},
  'zhanguo-284':{enemy:'zg_qi',allies:['zg_yan','zg_qin','zg_zhao','zg_wei','zg_han']},
};

// Prefer the historical front at the outset when it can be attacked.
// An alliance, a change of hands or a shortage of officers can redirect it.
const opening={
  'zhanguo-260':['zg_qin','yewang','zg_zhao','changping'],
  'zhanguo-230':['zg_qin','yangdi','zg_han','xinzheng'],
};
const elapsed=g=>g.year*12+g.month-g.balance.start;

function objective(g,G,faction) {
  const league=leagues[g.content.scenario];
  if (!league || !league.allies.includes(G.entityKey('factions',faction))) return;
  if (elapsed(g)>=24) return;
  const joined=league.allies.some(key=>{
    const id=G.entityId('factions',key);
    return id!==faction && G.alive(g,id) && G.relationship(g,faction,id)>0;
  });
  if (joined) return G.entityId('factions',league.enemy);
}

// A kingdom may hold twenty cities but have only four spare officers.
// Favor a garrison that can march now over an equally weak enemy far away.
function chooseFront(g,G,faction,preferred) {
  const enemy=objective(g,G,faction);
  const front=opening[g.content.scenario];
  const focus=front && elapsed(g)<12 && G.entityKey('factions',faction)===front[0];
  let best, score=-Infinity;
  for (const city of G.citiesOf(g,faction)) {
    const available=Math.min(city.officers.length-1,city.officers.filter(id=>g.officers[id].loyalty<100).length);
    for (const target of G.roads(city.id)) {
      const other=g.cities[target];
      if (other.faction===G.NONE || other.faction===faction || G.relationship(g,faction,other.faction)) continue;
      const defenders=other.officers.length;
      let value=(available>defenders ? 20 : 0)+Math.min(4,available)*2-defenders;
      if (target===preferred?.target && city.id===preferred.source) value+=3;
      if (other.faction===enemy) value+=12;
      if (focus && available>defenders && G.entityKey('cities',city.id)===front[1] &&
          G.entityKey('factions',other.faction)===front[2] && G.entityKey('cities',target)===front[3]) value+=12;
      if (value>score) {
        score=value;
        best={source:city.id,target};
      }
    }
  }
  return best;
}

export function register(mod) {
  mod.rules.register('ai.policy',({game,G,previous})=>{
    const {scenario,map}=game.content ?? {};
    if (!campaigns.has(scenario) || (map?.id ?? map)!=='china-zhanguo') return;
    return {
      ...previous,
      sourceExtra:Math.min(2,previous.sourceExtra),
      giveDrop:Math.max(1,previous.giveDrop),
      keepDrop:Math.max(1,previous.keepDrop),
      pickTarget:(g,f)=>chooseFront(g,G,f,previous.pickTarget?.(g,f)),
    };
  },{priority:20});
}
