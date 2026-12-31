import { slot } from './slots.js';
import { h, modal, toast } from '../../ui/components/ui.js';
import { english } from '../../i18n/lang.js';
import { scopedText } from '../../i18n/bundle-hant.js';
import { mods } from '../runtime.js';
import { preferences, PREF_KEY } from '../storage.js';
import { unpack } from '../archive.js';
import { activeComponents, contentKey, overlay, updateLibrary } from '../library.js';
import { activeRuleset } from '../../core/ruleset.js';
import { missingCapabilities } from '../bundle.js';
import { plan } from '../order.js';
import { savePolicy, sessionRequirements } from '../state.js';
import { t } from '../../i18n/i18n.js';

export const managerTitle = t('plugins.title');
export const local = text => typeof text === 'string' ? text : (english && text?.en) || text?.['zh-Hans'] || text?.en || '';

export async function manage(bundled, initial = [], required = []) {
  const bundles = new Map(initial.map(b=>[b.id,b]));
  const installed = activeComponents(initial);
  const changes = new Map();
  const displayName = p => (p.installed ? t('plugins.'+p.kind) : '') + local(p.name) + ' · ' + p.version;
  const catalog = overlay(bundled, installed);
  const status = h('small', { role:'status', style:{display:'block'} });
  const input = h('input', { type:'file', hidden:true, multiple:true, accept:'.zip,application/zip,application/x-zip-compressed', onchange:async () => {
    const notes = [];
    for (const file of input.files) {
      if (notes.length) notes.push(' / ');
      try {
        const bytes = await file.arrayBuffer(), bundle = unpack(bytes);
        change(bundle,bytes);
        notes.push(scopedText(bundle,local(bundle.name)+' · '+bundle.version+' — '),
          ...bundle.items.map((p,i)=>scopedText(p,(i?', ':'')+displayName(p))));
        box.scrollTop = 0;
      } catch (error) { notes.push(file.name + ' · ' + error.message); }
    }
    status.replaceChildren(...notes);
    input.value = '';
  } });
  const prefs = preferences();
  const rank = p => prefs[contentKey(p)]?.order ?? p.priority ?? 100;
  const list = [...catalog].sort((a,b) => rank(a) - rank(b));
  const draft = Object.fromEntries(list.map(p => [contentKey(p), {
    enabled: prefs[contentKey(p)]?.enabled ?? p.enabledByDefault ?? false,
    settings: { ...prefs[contentKey(p)]?.settings },
  }]));
  const box = h('div', { class:'mod-list' });
  function change(bundle,bytes) {
    if (bytes) bundles.set(bundle.id,bundle);
    else bundles.delete(bundle.id);
    changes.set('bundle.'+bundle.id,bytes);
    const next = overlay(bundled,activeComponents([...bundles.values()]));
    const previous = new Map(list.map(p=>[contentKey(p),p]));
    for (const p of next) {
      const key = contentKey(p), old = previous.get(key);
      if (!old || old.installed !== p.installed) {
        draft[key] = {enabled:p.installed || !!p.enabledByDefault, settings:p.installed ? draft[key]?.settings??{} : {}};
      }
      previous.delete(key);
    }
    for (const key of previous.keys()) delete draft[key];
    const order = p=>draft[contentKey(p)].order??Infinity;
    list.splice(0,list.length,...next.sort((a,b)=>order(a)-order(b)));
    status.textContent = '';
    draw();
  }

  function bundleRow(b, owners) {
    const scripts = b.items.filter(p=>p.kind==='mod');
    const enabled = scripts.every(p=>draft[p.id].enabled);
    return h('section', {'data-bundle':b.id},
      h('div',{class:'mod-row'},
        h('strong',{},scopedText(b,local(b.name)+' · '+b.version)),
        scripts.length>0 && h('button',{class:'btn','aria-pressed':String(enabled),onclick(){
          for (const p of scripts) draft[p.id].enabled = !enabled;
          draw();
        }},t(enabled?'plugins.disableAll':'plugins.enableAll')),
        h('button',{class:'btn',onclick:()=>change(b,null)},t('plugins.remove'))),
      h('p',{},scopedText(b,[local(b.description),local(b.author)].filter(Boolean).join(' · '))),
      h('small',{},b.items.map((p,i)=>{
        const owner = owners.get(contentKey(p));
        return scopedText(p,(i?' / ':'')+displayName(p)+(owner===b ? '' : ' → '+local(owner.name)));
      })));
  }

  const draw = () => {
    list.forEach((p,i) => { draft[contentKey(p)].order = i; });
    const { ordered, unresolved } = plan(list.filter(p => !p.kind || p.kind==='mod'), draft);
    const linked = sessionRequirements(new Map(ordered.map(p=>[p.id,p])));
    const active = new Set(list);
    const owners = new Map();
    for (const b of bundles.values()) {
      for (const p of b.items) if (active.has(p)) owners.set(contentKey(p),b);
    }
    box.replaceChildren(...[...bundles.values()].map(b=>bundleRow(b,owners)), ...list.map((p,i) => {
      const d = draft[contentKey(p)];
      const move = delta => {
        list.splice(i,1); list.splice(i + delta,0,p);
        draw();
        box.children[bundles.size + i + delta].querySelector('button').focus();
      };
      const policy = contentKey(p) !== p.id ? 'content' : required.includes(p.id) ? 'campaign'
        : linked.has(p.id) ? 'required' : savePolicy(p);
      const needs=missingCapabilities(p,activeRuleset());
      const toggle = h('button', { class:'btn', disabled:contentKey(p)!==p.id, 'data-kind':p.kind??'mod', 'aria-pressed':String(d.enabled), 'data-mod':p.id,
        onclick() { d.enabled = !d.enabled; draw(); box.children[bundles.size + i].querySelector('button').focus(); } },
        h('span',{},scopedText(p,(contentKey(p)!==p.id ? '' : d.enabled ? '☑ ' : '☐ ') + displayName(p))),
        h('small',{'data-policy':policy},t('plugins.policy.'+policy)));
      return h('section', {},
        h('div', { class:'mod-row' }, toggle,
          h('button', { class:'btn', disabled:i === 0, onclick:() => move(-1) }, '↑'),
          h('button', { class:'btn', disabled:i === list.length - 1, onclick:() => move(1) }, '↓')),
        h('p', {}, scopedText(p,[local(p.description),local(p.author)].filter(Boolean).join(' · '))),
        needs.length ? h('p',{class:'mod-save-note'},t('plugins.capabilityGap',{list:needs.join(', ')})) : null,
        p.dependencies?.length ? h('small', {}, t('plugins.requires'), p.dependencies.join(', ')) : null,
        Object.entries(p.settings ?? {}).map(([key,s]) => h('label', {}, scopedText(p,local(s.name)),
          h('input', { type:'number', min:s.min, max:s.max, value:d.settings[key] ?? s.default,
            onchange: e => {
              const el = e.target;
              d.settings[key] = el.value !== '' && el.validity.valid ? el.valueAsNumber : s.default;
              el.value = d.settings[key];
            } }))));
    }), h('p', {}, t('plugins.order'), ordered.length ? ordered.map((p,i)=>scopedText(p,(i?' → ':'')+local(p.name))) : '—'),
    ...unresolved.map(p => h('p', {}, scopedText(p,local(p.name)), t('plugins.check'))),
    ...mods.errors.map(e => h('p', {}, e.id, ' · ', e.message)));
  };
  draw();
  const apply = await modal(managerTitle, close => [
    h('div', {}, input, h('button', { class:'btn', onclick:() => input.click() }, t('plugins.import')), h('small',{},' ',t('plugins.types')), status),
    h('small', {}, t('plugins.trust')), h('small', {class:'mod-save-note'}, t('plugins.policyHint')), box, ...slot('settings',mods.current,{draft}), h('div', { class:'foot' },
    h('button', { class:'btn', onclick:() => close(true) }, t('plugins.apply')),
    h('button', { class:'btn', onclick:() => close(null) }, t('plugins.back')))], { id:'mod-manager' });
  if (!apply) return;
  try {
    await updateLibrary(changes);
    for (const p of installed) {
      if (list.some(row=>row.installed && contentKey(row)===contentKey(p))) continue;
      delete prefs[contentKey(p)];
      if (p.pack && localStorage.getItem('haou-hd2d-pack')===p.id) localStorage.removeItem('haou-hd2d-pack');
    }
    localStorage.setItem(PREF_KEY, JSON.stringify({ ...prefs, ...draft })); }
  catch { return toast(t('plugins.failed')); }
  location.reload();
}
