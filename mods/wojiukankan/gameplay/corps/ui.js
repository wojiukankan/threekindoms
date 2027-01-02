import { capital, colors, create, owner, policies, reconcile, staff } from './manager.js';
import { enemy } from './policy.js';

function reportBody({ G, t, ui:{h} }, report) {
  if (!report) return h('b',{},t('empty'));
  return h('div',{class:'corps-report',tabindex:0},
    h('style',{},`
      .corps-report {text-align:left;overflow-wrap:anywhere;line-height:1.55}
      .corps-report summary {cursor:pointer;margin:.65em 0 .25em;font-weight:bold}
      .corps-report p {margin:.25em 0;padding-left:1em}
    `),
    h('b',{},report.count == null ? report.date : t('summary',report)),
    report.rows.map(({id,leader,notes}) =>
      h('details',{open:true},h('summary',{style:{color:colors[id]}},t('group',{n:id})+' · '+G.name(leader)),
        (notes.length ? notes : [t('idle')]).map(text => h('p',{},text)))));
}

export function showReport(ctx, report) {
  const { t, ui:{h,panel} } = ctx;
  return panel(t('report'),close => [
    h('style',{},`
      .modal[data-modal="corps-report"] {display:flex;flex-direction:column;width:min(640px,94vw)}
      [data-modal="corps-report"] .corps-report {overflow:auto;overscroll-behavior:contain}
      [data-modal="corps-report"] .foot {flex:none}
    `),
    reportBody(ctx,report),
    h('div',{class:'foot'},h('button',{class:'btn primary',onclick:() => close(true)},t('acknowledge'))),
  ],{id:'corps-report',forced:true,focus:box => box.querySelector('.primary')});
}

export async function manage(ctx) {
  const { game:g, G, ui, state, t, selectDistrict } = ctx, {h} = ui;
  const mine = G.citiesOf(g,g.player), own = mine.map(c => c.id);
  const title = id => id ? t('group',{n:id}) : t('direct');
  const btn = (label,onclick,extra={}) => h('button',{class:'btn',onclick,...extra},label);
  const row = (...kids) => h('div',{class:'corps-row'},...kids);
  const field = (label,node) => h('label',{},label + ' ',node);
  const select = (keys,current,change,label=t) => h('select',{
    onchange:e => change(keys[e.target.selectedIndex]),
  },keys.map(k => h('option',{value:k,selected:k === current},label(k))));
  const number = (value,max,change) => h('input',{type:'number',min:0,max,value,onchange:e => {
    const n = Math.min(max,Math.max(0,Math.floor(+e.target.value)));
    e.target.value = n; change(n);
  }});
  const stats = ids => {
    const cs = ids.map(id => g.cities[id]);
    const sum = fn => cs.reduce((n,c) => n+fn(c),0);
    return { c:cs.length, o:sum(c => c.officers.length), n:sum(c => G.troopsOf(g,c)), gold:sum(c => c.gold), rice:sum(c => c.rice) };
  };
  const officer = id => {
    const o = g.officers[id];
    return G.name(id) + ' · ' + t('info',{w:o.war,i:o.int,v:o.virtue});
  };
  let active = 0, report = false, kind = 'gold';
  for (;;) {
    const groups = reconcile(ctx), direct = own.filter(id => !owner(groups,id));
    const selected = groups.find(a => a.id === active);
    const action = await ui.panel(t('shortName'),close => {
      const view = h('div',{class:'corps-view'});
      function draw() {
        const a = selected;
        if (report) {
          view.replaceChildren(reportBody(ctx,state.get('report')));
          return;
        }
        const tabs = [0,...groups.map(x => x.id)].map(id => btn(title(id),() => {
          active=id; close('again');
        },{style:{color:colors[id]},'aria-pressed':String(id === active)}));
        const ids = a?.ids ?? direct;
        view.replaceChildren(row(tabs,groups.length < 4 && btn(t('create'),() => close('create'),{disabled:mine.length < 2})),
          h('strong',{},t('details',{...stats(ids),b:a?.books ?? g.books})),
          h('p',{class:'hint'},ids.map(G.cityName).join(' · ')));
        if (!a) {
          view.append(h('p',{},t('tip')),row(field(t('war'),select(['auto','ask','manual'],state.get('war') ?? 'auto',v => state.set('war',v)))));
          return;
        }
        const change = (key,v) => { a[key]=v; draw(); };
        const foes = g.cities.filter(c => enemy(ctx,c));
        const targets = g.cities.filter(c => enemy(ctx,c) || c.faction === G.NONE).map(c => c.id);
        view.append(row(field(t('leader'),select(staff(g,a),a.leader,id => change('leader',id),officer)),
          btn(t('district'),() => close('district'))),
          row(field(t('policy'),select(policies,a.policy,v => change('policy',v))),
            btn(t(a.paused ? 'resume':'pause'),() => change('paused',!a.paused))));
        if (a.policy === 'attack') {
          const goal = a.goal ??= {kind:'neighbors'};
          const choices = goal.kind === 'house' ? [...new Set(foes.map(c => c.faction))] : targets;
          if (goal.to == null) goal.to = choices[0];
          if (goal.to != null && !choices.includes(goal.to)) choices.unshift(goal.to);
          view.append(row(field(t('goal'),select(['neighbors','siege','house'],goal.kind,v => change('goal',{kind:v}))),
            goal.kind !== 'neighbors' && select(choices,goal.to,v => {goal.to=v;},id => goal.kind === 'house' ? G.factionName(g,id) : G.cityName(id)),
            field(t('stance'),select([0,1,2],a.stance,v => change('stance',v),n => t(['careful','normal','bold'][n])))));
        }
        if (a.policy === 'support') {
          if (!own.includes(a.to)) a.to = capital(g);
          view.append(row(field(t('to'),select(own,a.to,v => change('to',v),G.cityName)),
            ...['keepGold','keepRice','share'].map(k => field(t(k),number(a[k],k === 'share' ? 100:9999,n => {a[k]=n;})))));
        }
        const dest = kind === 'siege' ? targets : kind === 'recall' ? direct : own;
        const officers = staff(g,a);
        const order = {kind,to:dest.includes(capital(g)) ? capital(g) : dest[0]};
        const goods = ['gold','rice'].includes(kind);
        if (goods) order.amount = 100;
        if (kind === 'recall') order.officer = officers[0];
        view.append(row(select(['gold','rice','recall','reinforce','siege'],kind,v => {kind=v;draw();}),
          goods && field(t('amount'),number(100,9999,v => {order.amount=v;})),
          kind === 'recall' && select(officers,order.officer,v => {order.officer=v;},G.name),
          dest.length ? field(t('to'),select(dest,order.to,v => {order.to=v;},G.cityName)) : t('none'),
          btn(t('task'),() => {
            if (!goods || order.amount) a.orders.push(order);
            if (kind === 'siege') a.paused = false;
            draw();
          },{disabled:!dest.length})));
        a.orders.forEach((o,i) => view.append(row(t('order'),t(o.kind),o.amount ?? '',o.officer == null ? '' : G.name(o.officer),
          '→',G.cityName(o.to),btn(t('cancel'),() => {a.orders.splice(i,1); draw();}))));
        view.append(row(btn(t('dissolve'),() => {state.set('groups',groups.filter(x => x !== a)); active=0; close('again');})));
      }
      draw();
      return [h('style',{},`
        .corps-view{width:min(750px,82vw);max-height:54vh;overflow:auto;text-align:left}
        .corps-view .corps-row{display:flex;align-items:center;gap:.55em;flex-wrap:wrap;margin:.7em 0}
        .corps-view label{max-width:100%}
        .corps-view select,.corps-view input{font:inherit;color:#ffdfa1;background:#261a13;padding:.35em;border:1px solid #b89257;max-width:100%}
        .corps-view input{width:5em}
        .corps-view .btn[aria-pressed=true]{border-color:currentColor}
        .corps-view p{margin:.4em 0}
      `),view,h('div',{class:'foot'},btn(t(report?'menu':'report'),() => {report=!report; close('again');}),
        btn(t('close'),() => close(null)))];
    },{id:'corps'});
    if (!action) return;
    if (action === 'again') continue;
    const a = action === 'create' ? create(groups) : selected;
    active = a.id;
    const ids = own.filter(id => id !== capital(g));
    await selectDistrict(title(a.id),ids,t('end'),id => title(owner(groups,id)),id => colors[owner(groups,id)],id => {
      const undo = a.ids.includes(id);
      for (const group of groups) group.ids = group.ids.filter(n => n !== id);
      if (!undo) a.ids.push(id);
    });
    if (!a.ids.length) active = 0;
  }
}
