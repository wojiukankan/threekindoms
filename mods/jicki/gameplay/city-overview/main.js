// Compute once when the panel opens. Filtering and sorting never query live
// formulas again, or inspect the garrison of a city hidden by scouting.
export function cityRows({game:g, G, cityKnown, settings:s}, groups) {
  const districts = new Map(groups.flatMap(a => a.ids.map(id => [id,a])));
  return G.activeCities(g).map(c => {
    const id = c.id, own = c.faction === g.player;
    const known = own || c.faction === G.NONE || cityKnown(id);
    const row = {id, own, known, city:G.cityName(id), lord:G.factionName(g,c.faction), vacant:c.faction === G.NONE};
    if (!known) return row;
    const neighbors = G.roads(id);
    const front = own && neighbors.some(other => {
      const f = g.cities[other].faction;
      return f !== G.NONE && f !== g.player && !G.relationship(g,g.player,f);
    });
    const troops = G.troopsOf(g,c);
    const {cap:capacity,need:shortage} = G.conscriptNeed(g,c);
    const war = {city:id,defender:c.faction,def:{ids:c.officers}};
    const daily = G.warFoodCost(g,c.officers,{war,side:'def',preview:true});
    const days = daily ? Math.floor(c.rice/daily) : null;
    const alerts = [];
    if (own) {
      if (days != null && days < s.minDays) alerts.push(days < 10 ? 'urgent' : 'lowFood');
      if (front && troops < s.minTroops) alerts.push('lowTroops');
      if (front && c.officers.length < s.minOfficers) alerts.push('lowOfficers');
      if (shortage && c.reserve < s.minReserve) alerts.push('lowReserve');
      if (c.gov < s.minGov) alerts.push('lowGov');
      if (c.disaster < s.minDisaster) alerts.push('lowDisaster');
    }
    return {...row,front,neighbors,group:own ? districts.get(id) : undefined,
      governor:c.officers.length ? G.name(c.officers[0]) : '', officers:c.officers.length,
      troops,capacity,shortage,daily,days,reserve:c.reserve,gold:c.gold,rice:c.rice,
      pop:c.pop*100,land:c.land,industry:c.industry,gov:c.gov,disaster:c.disaster,
      goldGain:G.previewCityIncome(g,c,'gold').gain,riceGain:G.previewCityIncome(g,c,'rice').gain,
      alerts,status:alerts.length};
  });
}

export function selectRows(rows, {scope,issues,query,key,ascending}) {
  const term = query.trim().toLowerCase();
  const included = r => {
    if (issues && !r.status) return false;
    if (term && !r.city.toLowerCase().includes(term) && !r.governor?.toLowerCase().includes(term)) return false;
    if (scope === 'all') return true;
    if (scope === 'vacant') return r.vacant;
    if (!r.own) return false;
    if (scope === 'front') return r.front;
    if (scope === 'rear') return !r.front;
    if (scope === 'direct') return !r.group;
    return scope === 'own' || scope === 'group-'+r.group?.id;
  };
  return rows.filter(included).sort((a,b) => {
    const x = a[key], y = b[key];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const cmp = typeof x === 'number' ? x - y : x.localeCompare(y);
    return ascending ? cmp : -cmp;
  });
}

const css = `
  .modal[data-modal="city-overview"] {display:flex;flex-direction:column;width:min(1080px,96vw);max-width:96vw;overflow:hidden}
  .jco-title,.jco-tools,.jco-summary {display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .jco-title {justify-content:space-between;margin-bottom:5px}
  .modal .jco-title h3 {margin:0}
  .jco-tools :is(select,input) {font:inherit;padding:4px 7px;background:var(--lacquer);color:var(--ink);border:1px solid var(--gold2);border-radius:3px;min-width:0}
  .jco-tools input {width:10em;flex:1 1 9em}
  .jco-tools .btn {padding:4px 11px;letter-spacing:0}
  .jco-tools :is(.btn,select,input) {min-height:34px}
  .jco-tools .btn[aria-pressed="true"] {color:#231709;background:linear-gradient(#ffe6a0,#e0b860);border-color:var(--gold)}
  .jco-summary {padding:8px 0;color:var(--gold);font-variant-numeric:tabular-nums;justify-content:space-between;font-size:14px}
  .jco-scroll {min-height:0;overflow:auto;border-block:1px solid var(--rule);overscroll-behavior:contain}
  .jco-scroll table {border-collapse:separate;border-spacing:0;font-variant-numeric:tabular-nums;font-size:15px;width:100%;white-space:nowrap;text-align:right}
  .jco-scroll :is(th,td) {padding:4px 9px;border-bottom:1px solid #fff1}
  .jco-scroll th {position:sticky;top:0;background:var(--th-bg);z-index:1;color:var(--dim);font-weight:500}
  .jco-scroll :is(td,th):first-child {position:sticky;left:0;text-align:left;background:var(--lacquer2);box-shadow:1px 0 var(--rule)}
  .jco-scroll th:first-child {z-index:2}
  .jco-scroll tr:hover td {background-color:var(--btn-hi-a)}
  .jco-scroll button {border:0;background:none;color:inherit;padding:4px 0;min-height:30px}
  .jco-scroll button:hover,.jco-scroll th[aria-sort] {color:#ffe2a0}
  .jco-scroll button:focus-visible {outline:1px solid var(--gold)}
  .jco-scroll td:first-child button {font-weight:700;color:var(--gold)}
  .jco-scroll small {display:block;font-size:12px;color:var(--dim)}
  .jco-scroll .jco-alert {color:#ffaf84}
  .jco-scroll .jco-quiet {text-align:center;color:var(--dim)}
  .jco-tip {color:var(--dim);font-size:13px;margin-top:7px}
  .jco-detail {display:grid;grid-template-columns:auto 1fr;gap:8px 15px;line-height:1.7;width:min(470px,78vw)}
  .jco-detail b {color:var(--gold)}
  @media (max-width:850px),(max-height:520px) {
    .jco-scroll table,.jco-tools,.jco-summary {font-size:13px}
    .jco-scroll :is(th,td) {padding:1px 6px}
    .jco-tools .btn {padding:3px 8px}
    .jco-summary {padding:4px 0}
    .jco-scroll button {min-height:34px}
    .jco-tip {display:none}
  }
`;

const military = ['troops','reserve','shortage','officers','days','rice','gold'];
const civil = ['goldGain','riceGain','gold','rice','pop','land','industry','gov','disaster'];
const number = n => n.toLocaleString('en-US');

async function overview(mod,ctx) {
  const {G,game:g,ui} = ctx, {h} = ui, {t} = mod;
  const groups = mod.providers.get('office.corps',g,{}).flat();
  const rows = cityRows(ctx,groups);
  const state = {view:'military',scope:'own',key:'status',ascending:false,query:'',issues:false};
  const groupName = a => t('group',{n:a.id});
  const district = r => r.group ? groupName(r.group) : t('direct');
  const btn = (label,onclick,attrs={}) => h('button',{class:'btn',onclick,...attrs},label);
  const locate = r => t('focus',{city:r.city});
  const selected = await ui.panel('',close => {
    async function details(r) {
      const c = g.cities[r.id];
      const choices = new Map(), traits = [];
      for (const id of c.officers) {
        const list = ctx.traits.listOf(id);
        if (list.length) traits.push(G.name(id)+' · '+list.map(x=>x.name).join(' / '));
        for (const key of G.troopComposition(g,id,{side:'d',faction:c.faction})) {
          if (key.includes('/')) choices.set(key,(choices.get(key) ?? 0)+1);
        }
      }
      const pair = (k,v) => [h('b',{},t(k)),h('span',{},v)];
      const go = await ui.panel(r.city+' · '+r.lord,done => [
        h('div',{class:'jco-detail'},
          r.own && pair('scope',r.group ? district(r)+' · '+G.name(r.group.leader) : district(r)),
          r.group && pair('policy',t(r.group.policy)),
          r.own && pair('status',r.alerts.map(k=>t(k)).join(' · ') || t('steady')),
          pair('capacity',number(r.capacity)),pair('daily',number(r.daily)),
          pair('balance',number(r.rice - r.daily * 30)),
          pair('neighbors',r.neighbors.map(id=>G.cityName(id)).join(' · ') || '—'),
          pair('roster',c.officers.map(id=>G.name(id)).join(' · ') || '—'),
          choices.size>0 && pair('special',[...choices].map(([k,n])=>G.troopInfo(k).name+' × '+n).join(' · ')),
          traits.length>0 && pair('talents',traits.join(' / '))),
        h('div',{class:'foot'},btn(t('close'),()=>done(false)),btn(locate(r),()=>done(true),{class:'btn primary'}))
      ],{id:'city-overview-detail'});
      if (go) close(r.id);
    }
    const viewButton = key => btn(t(key),()=>{
      state.view=key;
      state.key='status';
      state.ascending=false;
      scroll.scrollLeft=0;
      draw();
    },{'data-view':key});
    const views = [viewButton('military'),viewButton('civil')];
    const option = (value,text) => h('option',{value},text);
    const scope = h('select',{'aria-label':t('scope'),onchange:()=>{state.scope=scope.value;draw();}},
      ['own','front','rear'].map(k=>option(k,t(k))),
      groups.length>0 && option('direct',t('direct')),
      groups.map(a=>option('group-'+a.id,groupName(a))),option('vacant',t('vacant')),option('all',t('all')));
    const warnings = btn(t('issues'),()=>{state.issues=!state.issues;draw();},{'data-issues':true});
    const search = h('input',{type:'search',placeholder:t('search'),'aria-label':t('search'),
      oninput:()=>{state.query=search.value;draw();}});
    const summary = h('div',{class:'jco-summary','aria-live':'polite'});
    const tip = h('div',{class:'jco-tip'});
    const head = h('thead'), body = h('tbody');
    const scroll = h('div',{class:'jco-scroll'},h('table',{},head,body));
    function header(k) {
      const active = state.key===k;
      const direction = state.ascending ? 'ascending' : 'descending';
      return h('th',{scope:'col','aria-sort':active ? direction : null},
        h('button',{'data-sort':k,onclick:()=>{
          state.ascending = active ? !state.ascending : ['city','lord','governor','days'].includes(k);
          state.key=k;
          draw();
          head.querySelector('[data-sort="'+k+'"]').focus({preventScroll:true});
        }},t(k),active ? (state.ascending ? ' ↑' : ' ↓') : ''));
    }
    function cell(r,k) {
      if (k==='city') return h('td',{},h('button',{title:locate(r),'aria-label':locate(r),onclick:()=>close(r.id)},r.city),
        r.own && h('small',{},[t(r.front?'front':'rear'),groups.length ? district(r) : null].filter(Boolean).join(' · ')));
      if (k==='status') return h('td',{},h('button',{'aria-label':t('detail',{city:r.city}),onclick:()=>details(r),
        class:r.status ? 'jco-alert' : ''},r.status ? t(r.alerts[0])+(r.status>1 ? ' +'+(r.status-1) : '') : t(r.own?'steady':'view'), ' ›'));
      const value = r[k];
      return h('td',{},value==null || value==='' ? '—' : typeof value==='number' ? number(value) : value);
    }
    function draw() {
      for (const v of views) v.setAttribute('aria-pressed',String(v.dataset.view===state.view));
      warnings.setAttribute('aria-pressed',String(state.issues));
      const visible = selectRows(rows,state);
      const known = visible.filter(r=>r.known);
      const fields = state.view==='military' ? military : civil;
      const keys = ['city',...(state.scope==='all'?['lord']:[]),'status','governor',...fields];
      const sum = key => number(known.reduce((n,r)=>n+r[key],0));
      summary.replaceChildren(h('span',{},t('summary',{cities:known.length,officers:sum('officers'),troops:sum('troops'),
        reserve:sum('reserve'),gold:sum('gold'),rice:sum('rice')})),
        known.length!==visible.length ? h('span',{},t('known',{known:known.length,total:visible.length})) : '');
      tip.textContent=t(state.view+'Tip');
      head.replaceChildren(h('tr',{},keys.map(header)));
      body.replaceChildren(...visible.map(r=>h('tr',{'data-city':r.id},r.known ? keys.map(k=>cell(r,k)) :
        [cell(r,'city'),cell(r,'lord'),h('td',{class:'jco-quiet',colspan:keys.length-2},t('unknown'))])));
      if (!visible.length) body.append(h('tr',{},h('td',{class:'jco-quiet',colspan:keys.length},t('noResults'))));
      scroll.scrollTop=0;
    }
    draw();
    return [h('style',{},css),h('div',{class:'jco-title'},h('h3',{},t('menu')),btn(t('close'),()=>close(null),{class:'btn mini'})),
      h('div',{class:'jco-tools'},views,scope,warnings,search),summary,scroll,tip];
  },{id:'city-overview',label:t('menu')});
  if (selected != null) ctx.focusCity(selected);
}

export function register(mod) {
  mod.ui.menu('faction',{id:'open',label:mod.t('menu'),onClick:ctx=>overview(mod,ctx)});
}
