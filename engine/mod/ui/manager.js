import { slot } from './slots.js';
import { h, modal, toast } from '../../ui/components/ui.js';
import { english } from '../../i18n/lang.js';
import { scopedText } from '../../i18n/bundle-hant.js';
import { mods } from '../runtime.js';
import { preferences, PREF_KEY } from '../storage.js';
import { unpack } from '../archive.js';
import { activeComponents, contentKey, overlay, updateLibrary } from '../library.js';
import { builtinBundles } from '../builtin-bundles.js';
import { baseContent, contentChoice, packMenuVisible } from '../content-prefs.js';
import { activeRuleset, rulesetId } from '../../core/ruleset.js';
import { missingCapabilities } from '../bundle.js';
import { plan } from '../order.js';
import { savePolicy, sessionRequirements } from '../state.js';
import { has, t } from '../../i18n/i18n.js';
import { showReadme } from './readme.js';

export const managerTitle = t('plugins.title');
export const local = text => typeof text === 'string' ? text : (english && text?.en) || text?.['zh-Hans'] || text?.en || '';
const label = (p, value = local(p.name) || p.id) => scopedText(p,value);
const button = (cls, attrs, ...kids) => h('button',{class:cls,...attrs},...kids);
const help = (p, group = false) => (p.readme || (!group && p.description)) &&
  button('mod-help',{'data-readme':group ? 'bundle.' + p.id : p.id, onclick:()=>showReadme(p)},
    t(group ? 'plugins.bundleReadme' : 'plugins.readme'));
const kindName = p => t('plugins.kind.' + p.kind);
const track = () => h('span',{class:'mod-track','aria-hidden':'true'});
const summary = p => {
  const key = 'plugins.summary.' + p.id;
  if ((p.official || (!p.installed && ['map','ruleset'].includes(p.kind))) && has(key)) return t(key);
  return local(p.description);
};

// A shared component has one active version and one switch value. Each
// bundle lists it, but only the supplying bundle shows its full controls.
function grouped(shipped, archives, list) {
  const groups = new Map(), owners = new Map();
  const active = new Map(list.map(p=>[contentKey(p),p]));
  for (const b of [...shipped,...archives.values()]) {
    const rows = groups.get(b.id)?.rows ?? new Set();
    groups.set(b.id,{bundle:b,rows});
    for (const p of b.items) {
      const winner=active.get(contentKey(p));
      rows.add(winner);
      if (winner===p) owners.set(p,b.id);
    }
  }
  return {groups,owners};
}

function settings(p,d) {
  const entries = Object.entries(p.settings ?? {});
  if (!entries.length) return null;
  const reset = [];
  const fields = entries.map(([key,s])=>{
    const name = local(s.name) || key;
    const input = h('input',{type:'number', min:s.min, max:s.max, value:d.settings[key] ?? s.default,
      'aria-label':name, 'data-setting':key});
    const commit = () => {
      const n = input.valueAsNumber;
      input.value = d.settings[key] = Number.isFinite(n) && !input.validity.stepMismatch
        ? Math.min(s.max ?? Infinity,Math.max(s.min ?? -Infinity,n)) : s.default;
    };
    input.addEventListener('change',commit);
    reset.push(()=>{ input.value = d.settings[key] = s.default; });
    const step = delta => button('mod-step',{'aria-label':name + (delta>0?' +':' −'),onclick:()=>{
      input.stepUp(delta);
      commit();
    }},delta>0?'+':'−');
    return h('div',{class:'mod-field'},h('span',{},label(p,name)),
      h('div',{class:'mod-number'},step(-1),input,step(1)));
  });
  return h('div',{class:'mod-settings',role:'group','aria-label':t('plugins.settings')},
    ...fields,button('mod-help',{onclick:()=>reset.forEach(fn=>fn())},t('plugins.default')),
    h('small',{},t('plugins.configHint')));
}

function arrange(list,draft) {
  const box = h('div',{class:'mod-order-list'});
  function draw() {
    const mods = list.filter(p=>p.kind==='mod');
    const {ordered} = plan(mods,draft);
    box.replaceChildren(...mods.map((p,i)=>{
      const arrow = delta => button('btn',{'aria-label':t(delta===1?'plugins.down':'plugins.up'),
        disabled:!mods[i+delta],onclick:()=>{
          const a=list.indexOf(p), b=list.indexOf(mods[i+delta]);
          [list[a],list[b]]=[list[b],list[a]];
          list.forEach((row,n)=>draft[contentKey(row)].order=n);
          draw();
          box.children[i+delta].querySelector(delta===1?'button:last-child':'button').focus();
        }},delta===1?'↓':'↑');
      return h('div',{class:'mod-order-row'},h('small',{},i+1),
        h('span',{class:draft[p.id].enabled?'':'off'},label(p)),arrow(-1),arrow(1));
    }),h('p',{},t('plugins.order'),ordered.map((p,i)=>label(p,(i?' → ':'')+local(p.name)))));
  }
  draw();
  return modal(t('plugins.loadOrder'),close=>[
    h('p',{class:'hint'},t('plugins.orderHelp')),box,
    h('div',{class:'foot'},button('btn',{onclick:()=>close(null)},t('plugins.back')))
  ],{id:'mod-order'});
}

export async function manage(bundled, initial = [], required = []) {
  const shipped = await builtinBundles(bundled);
  const built = shipped.flatMap(b=>b.items);
  const bundles = new Map(initial.map(b=>[b.id,b]));
  const installed = activeComponents(initial);
  const builtPacks = built.filter(p=>p.pack);
  const changes = new Map();
  const prefs = preferences(), draft = {};
  const params = new URLSearchParams(location.search);
  let list = [], groups, owners;
  const box = h('div',{class:'mod-list'});
  const nav = h('nav',{class:'mod-nav','aria-label':t('plugins.bundles')});
  const status = h('div',{class:'mod-import-note',role:'status'});
  const warnings = h('div',{class:'mod-warnings'});
  const input = h('input',{type:'file',hidden:true,multiple:true,accept:'.zip,application/zip,application/x-zip-compressed',
    onchange:async()=>{
      const notes = [];
      let last;
      for (const file of input.files) {
        try {
          const bytes = await file.arrayBuffer(), b = unpack(bytes);
          change(b,bytes);
          last = b.id;
          notes.push(h('div',{},label(b,local(b.name)+' · '+b.version+' — '),
            b.items.map((p,i)=>label(p,(i?', ':'')+t('plugins.'+p.kind)+local(p.name)))));
        } catch (error) { notes.push(h('div',{},file.name+' · '+error.message)); }
      }
      status.replaceChildren(...notes);
      input.value = '';
      if (last) jump(last);
    }});

  function sync() {
    const files = activeComponents([...bundles.values()]);
    const old = new Map(list.map(p=>[contentKey(p),p]));
    list = overlay(built,files);
    for (const p of list) {
      const key = contentKey(p), prior = old.get(key);
      if (!prior || prior.installed !== p.installed) {
        const saved = prior ? {} : prefs[key] ?? {};
        const choice = contentChoice(draft,key) ?? contentChoice(prefs,key);
        const contentDefault = p.installed || p.kind!=='scenario' || !p.meta.sample || params.has('scenarios');
        const enabled = p.kind==='mod' ? saved.enabled ?? p.enabledByDefault : choice ?? contentDefault;
        draft[key] = {enabled:!!enabled, settings:{...(p.installed && prior ? draft[key]?.settings : saved.settings)},
          order:draft[key]?.order ?? saved.order ?? p.priority ?? 100};
        if (p.kind!=='mod' && choice!=null) draft[key].explicit=true;
      }
      old.delete(key);
    }
    for (const key of old.keys()) delete draft[key];
    list.sort((a,b)=>draft[contentKey(a)].order-draft[contentKey(b)].order);
    ({groups,owners}=grouped(shipped,bundles,list));
  }
  function change(bundle,bytes) {
    if (bytes) bundles.set(bundle.id,bundle);
    else bundles.delete(bundle.id);
    changes.set('bundle.'+bundle.id,bytes);
    status.replaceChildren();
    sync();
    draw();
  }
  function jump(id) {
    const target = [...box.children].find(el=>el.dataset.modGroup===id);
    if (target) box.scrollTop=target.offsetTop;
    highlight();
  }
  function highlight() {
    const sections=[...box.children];
    const index=sections.findLastIndex(el=>el.offsetTop<=box.scrollTop+Math.min(110,box.clientHeight/3));
    for (const [i,b] of [...nav.children].entries()) b.setAttribute('aria-current',String(i===index));
  }
  box.addEventListener('scroll',highlight);

  const set = (p,value) => {
    const d = draft[contentKey(p)];
    d.enabled=value;
    if (p.kind!=='mod') d.explicit=true;
  };
  const refresh = [];
  function update() {
    const menu=packMenuVisible(draft,builtPacks,list.filter(p=>p.pack && p.installed),
      mods.services.G?.data()?.pack,params.has('packs'));
    for (const p of list) {
      const d=draft[contentKey(p)];
      if (p.pack && !p.installed && !d.explicit) d.enabled=menu;
    }
    const {ordered,unresolved}=plan(list.filter(p=>p.kind==='mod'),draft);
    const linked=sessionRequirements(new Map(ordered.map(p=>[p.id,p])));
    refresh.forEach(fn=>fn(linked));
    warnings.replaceChildren(...unresolved.map(p=>h('p',{},label(p),t('plugins.check'))),
      ...mods.errors.map(e=>h('p',{},e.id,' · ',e.message)));
  }

  function component(p,owner) {
    const key=contentKey(p), d=draft[key];
    const toggle=button('mod-switch',{'data-kind':p.kind,[owner?'data-shared':'data-mod']:p.id,
      'aria-label':local(p.name),onclick:()=>{set(p,!d.enabled);update();}},track());
    refresh.push(()=>toggle.setAttribute('aria-pressed',String(d.enabled)));
    const kind=h('span',{class:'mod-kind','data-type':p.kind},kindName(p));
    if (owner) return h('section',{class:'mod-item'},kind,
      h('div',{class:'mod-copy'},h('div',{class:'mod-line'},h('b',{},label(p))),
        button('mod-help',{onclick:()=>jump(owner.id)},label(owner,t('plugins.linked',{name:local(owner.name)})))),toggle);
    const needs=missingCapabilities(p,activeRuleset());
    const about=summary(p);
    const policy=h('small');
    const hint=h('small',{class:'mod-save-note'});
    refresh.push(linked=>{
      const type=p.kind!=='mod' ? 'content' : required.includes(p.id) ? 'campaign'
        : linked.has(p.id) ? 'required' : savePolicy(p);
      policy.dataset.policy=type;
      policy.textContent=t('plugins.policy.'+type);
      if (p.kind==='scenario') {
        const {map,ruleset}=p.meta;
        const missing=['map.'+(map?.id??map),'ruleset.'+rulesetId(ruleset)]
          .find(k=>draft[k]?.enabled===false);
        const source=missing && list.find(x=>contentKey(x)===missing);
        hint.textContent=d.enabled && source ? t('plugins.notEnabled',{name:local(source.name)}) : '';
      }
    });
    return h('section',{class:'mod-item'},kind,
      h('div',{class:'mod-copy'},
        h('div',{class:'mod-line'},h('b',{},label(p)),h('small',{class:'mod-version'},'v'+p.version),policy),
        about && h('p',{},label(p,about)),
        needs.length ? h('small',{class:'mod-save-note'},t('plugins.capabilityGap',{list:needs.join(', ')})) : null,
        p.dependencies?.length ? h('small',{},t('plugins.requires'),p.dependencies.join(', ')) : null,hint),
      help(p),toggle,settings(p,d));
  }

  function group({bundle:b,rows}) {
    const items=[...rows].filter(p=>!baseContent(contentKey(p)));
    const base=[...rows].filter(p=>baseContent(contentKey(p)));
    const zip=bundles.has(b.id);
    const count=h('small');
    const navButton=button('mod-link',{'data-open-bundle':b.id,onclick:()=>jump(b.id)},
      h('span',{},label(b)),count);
    nav.append(navButton);
    const enabled=()=>items.filter(p=>draft[contentKey(p)].enabled).length;
    const toggle=button('mod-switch mod-all',{'data-toggle-bundle':b.id,onclick:()=>{
      const value=enabled()!==items.length;
      items.forEach(p=>set(p,value));
      update();
    }},h('span',{},t('plugins.all')),track());
    refresh.push(()=>{
      const n=enabled();
      count.textContent=t('plugins.enabledCount',{n,total:items.length});
      toggle.setAttribute('aria-pressed',n===items.length ? 'true' : n ? 'mixed' : 'false');
    });
    const about=local(b.description) || (!zip && b.id==='vanilla' ? t('plugins.summary.vanilla') : '');
    return h('article',{class:'mod-group','data-mod-group':b.id,'data-bundle':zip?b.id:null},
      h('header',{class:'mod-heading'},
        h('div',{class:'mod-caption'},h('h4',{},label(b)),
          h('small',{},t(zip?'plugins.installed':'plugins.builtin'),' · v',b.version)),
        b.readme && help(b,true),
        zip && button('mod-help remove',{onclick:()=>change(b,null)},t('plugins.remove')),
        items.length>0 && toggle,
        about && h('p',{},label(b,about))),
      ...items.map(p=>component(p,owners.get(p)===b.id ? null : groups.get(owners.get(p)).bundle)),
      base.length>0 && h('div',{class:'mod-base'},h('b',{},t('plugins.base')),
        base.map(p=>h('span',{},label(p))),h('small',{},t('plugins.fixed'))));
  }
  function draw() {
    refresh.length=0;
    nav.replaceChildren();
    box.replaceChildren(...[...groups.values()].map(group));
    update();
    highlight();
  }
  sync();
  draw();
  const apply = await modal('',close=>[
    h('header',{class:'mod-top'},h('h3',{},managerTitle),input,
      button('btn',{onclick:()=>arrange(list,draft).then(update)},t('plugins.loadOrder')),
      button('btn',{onclick:()=>input.click(),title:t('plugins.zipHint')},t('plugins.import'))),
    status,
    h('div',{class:'mod-body'},h('aside',{},h('b',{},t('plugins.bundles')),nav,
      h('small',{},t('plugins.trustShort'))),box),
    warnings,...slot('settings',mods.current,{draft}),
    h('footer',{class:'foot'},h('small',{},t('plugins.policyHint')),
      button('btn',{onclick:()=>close(null)},t('plugins.back')),
      button('btn primary',{onclick:()=>close(true)},t('plugins.apply')))
  ],{id:'mod-manager',label:managerTitle,focus:()=>{highlight();return null;}});
  if (!apply) return;
  try {
    await updateLibrary(changes);
    for (const p of installed) {
      if (list.some(row=>row.installed && contentKey(row)===contentKey(p))) continue;
      delete prefs[contentKey(p)];
      if (p.pack && localStorage.getItem('haou-hd2d-pack')===p.id) localStorage.removeItem('haou-hd2d-pack');
    }
    localStorage.setItem(PREF_KEY,JSON.stringify({...prefs,...draft}));
  } catch { return toast(t('plugins.failed')); }
  location.reload();
}
