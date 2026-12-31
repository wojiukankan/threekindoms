// Topological order; the user's order and then manifest priority break ties.
export function plan(catalog, prefs) {
  const rank = p => prefs[p.id]?.order ?? p.priority ?? 100;
  const pending = new Set(catalog.filter(p => prefs[p.id]?.enabled ?? p.enabledByDefault)
    .sort((a,b) => rank(a) - rank(b)));
  const ready = new Map();
  while (pending.size) {
    const next = [...pending].find(p => (p.dependencies ?? []).every(id => ready.has(id)));
    if (!next) break;
    ready.set(next.id, next);
    pending.delete(next);
  }
  return { ordered: [...ready.values()], unresolved: [...pending] };
}

// Required gameplay is scoped to this page. Never modify the player's preferences.
export function campaignPlan(row,catalog,prefs) {
  const byId=new Map(catalog.map(p=>[p.id,p]));
  const required=new Set(row?.dependencies??[]);
  const effective={...prefs};
  for(const id of required) {
    effective[id]={...prefs[id],enabled:true};
    for(const child of byId.get(id)?.dependencies??[]) required.add(child);
  }
  const {ordered}=plan(catalog,effective);
  const ready=new Set(ordered.map(p=>p.id));
  return {effective,required:[...required],missing:[...required].filter(id=>!ready.has(id)),
    recommended:(row?.recommended??[]).filter(id=>!required.has(id))};
}
