import { slot } from './slots.js';
import { h, modal, toast } from '../../ui/components/ui.js';
import { english } from '../../i18n/lang.js';
import { mods } from '../runtime.js';
import { preferences, PREF_KEY } from '../storage.js';
import { unpack } from '../archive.js';
import { contentKey, overlay, updateLibrary } from '../library.js';
import { plan } from '../order.js';
import { t } from '../../i18n/i18n.js';

export const managerTitle = t('plugins.title');
export const local = text => typeof text === 'string' ? text : (english && text?.en) || text?.['zh-Hans'] || text?.en || '';

export async function manage(bundled, installed = []) {
  const changes = new Map();
  const displayName = p => (p.installed ? t('plugins.'+p.kind) : '') + local(p.name) + ' · ' + p.version;
  const catalog = overlay(bundled, installed);
  const status = h('small', { role:'status', style:{display:'block'} });
  const input = h('input', { type:'file', hidden:true, multiple:true, accept:'.zip,application/zip,application/x-zip-compressed', onchange:async () => {
    const notes = [];
    for (const file of input.files) {
      try {
        const bytes = await file.arrayBuffer(), p = unpack(bytes);
        const key=contentKey(p);
        const i = list.findIndex(x => contentKey(x) === key);
        if (i < 0) list.push(p);
        else {
          p.storageKey=list[i].storageKey;
          list[i]=p;
        }
        draft[key] = { enabled:true, settings:draft[key]?.settings ?? {} };
        // Legacy archives used the bare id for either a pack or a script.
        // Preferences stay keyed by script id, but new disk keys always carry the type.
        const storageKey=p.kind+'.'+p.id;
        changes.set(storageKey,bytes);
        if (p.storageKey && p.storageKey!==storageKey) changes.set(p.storageKey,null);
        p.storageKey=storageKey;
        notes.push(displayName(p));
        draw();
        box.children[i < 0 ? list.length-1 : i].scrollIntoView({block:'nearest'});
      } catch (error) { notes.push(file.name + ' · ' + error.message); }
    }
    status.textContent = notes.join(' / ');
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
  const draw = () => {
    list.forEach((p,i) => { draft[contentKey(p)].order = i; });
    const { ordered, unresolved } = plan(list.filter(p => !p.kind || p.kind==='mod'), draft);
    box.replaceChildren(...list.map((p,i) => {
      const d = draft[contentKey(p)];
      const move = delta => {
        list.splice(i,1); list.splice(i + delta,0,p);
        draw();
        box.children[i + delta].querySelector('button').focus();
      };
      const toggle = h('button', { class:'btn', disabled:contentKey(p)!==p.id, 'data-kind':p.kind??'mod', 'aria-pressed':String(d.enabled), 'data-mod':p.id,
        onclick() { d.enabled = !d.enabled; draw(); box.children[i].querySelector('button').focus(); } },
        (contentKey(p)!==p.id ? '' : d.enabled ? '☑ ' : '☐ ') + displayName(p));
      return h('section', {},
        h('div', { class:'mod-row' }, toggle,
          h('button', { class:'btn', disabled:i === 0, onclick:() => move(-1) }, '↑'),
          h('button', { class:'btn', disabled:i === list.length - 1, onclick:() => move(1) }, '↓')),
        h('p', {}, local(p.description), ' · ', local(p.author), p.installed && h('button', { class:'btn', onclick:() => {
          changes.set(p.storageKey??contentKey(p),null);
          const original = bundled.find(x => contentKey(x) === contentKey(p));
          if (original) list[i] = original; else list.splice(i,1);
          delete draft[contentKey(p)];
          if (original) draft[contentKey(p)] = {enabled:original.enabledByDefault,settings:{}};
          status.textContent = ''; draw();
        } }, t('plugins.remove'))),
        p.dependencies?.length ? h('small', {}, t('plugins.requires'), p.dependencies.join(', ')) : null,
        Object.entries(p.settings ?? {}).map(([key,s]) => h('label', {}, local(s.name),
          h('input', { type:'number', min:s.min, max:s.max, value:d.settings[key] ?? s.default,
            onchange: e => {
              const el = e.target;
              d.settings[key] = el.value !== '' && el.validity.valid ? el.valueAsNumber : s.default;
              el.value = d.settings[key];
            } }))));
    }), h('p', {}, t('plugins.order'), ordered.map(p => local(p.name)).join(' → ') || '—'),
    ...unresolved.map(p => h('p', {}, local(p.name), t('plugins.check'))),
    ...mods.errors.map(e => h('p', {}, e.id, ' · ', e.message)));
  };
  draw();
  const apply = await modal(managerTitle, close => [
    h('div', {}, input, h('button', { class:'btn', onclick:() => input.click() }, t('plugins.import')), h('small',{},' ',t('plugins.types')), status),
    h('small', {}, t('plugins.trust')), box, ...slot('settings',mods.current,{draft}), h('div', { class:'foot' },
    h('button', { class:'btn', onclick:() => close(true) }, t('plugins.apply')),
    h('button', { class:'btn', onclick:() => close(null) }, t('plugins.back')))], { id:'mod-manager' });
  if (!apply) return;
  try {
    await updateLibrary(changes);
    for (const p of installed) {
      if (changes.get(p.storageKey)!==null || list.some(row=>row.installed && contentKey(row)===contentKey(p))) continue;
      delete prefs[contentKey(p)];
      if (p.pack && localStorage.getItem('haou-hd2d-pack')===p.id) localStorage.removeItem('haou-hd2d-pack');
    }
    localStorage.setItem(PREF_KEY, JSON.stringify({ ...prefs, ...draft })); }
  catch { return toast(t('plugins.failed')); }
  location.reload();
}
