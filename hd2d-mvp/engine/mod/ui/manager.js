import { h, modal, toast } from '../../ui/components/ui.js';
import { english } from '../../i18n/lang.js';
import { mods } from '../runtime.js';
import { preferences, PREF_KEY } from '../storage.js';
import { plan } from '../order.js';
import { t } from '../../i18n/i18n.js';

export const managerTitle = t('plugins.title');
export const local = text => typeof text === 'string' ? text : (english && text?.en) || text?.['zh-Hans'] || text?.en || '';

export async function manage(catalog) {
  const prefs = preferences();
  const rank = p => prefs[p.id]?.order ?? p.priority ?? 100;
  const list = [...catalog].sort((a,b) => rank(a) - rank(b));
  const draft = Object.fromEntries(list.map(p => [p.id, {
    enabled: prefs[p.id]?.enabled ?? p.enabledByDefault ?? false,
    settings: { ...prefs[p.id]?.settings },
  }]));
  const box = h('div', { class:'mod-list' });
  const draw = () => {
    list.forEach((p,i) => { draft[p.id].order = i; });
    const { ordered, unresolved } = plan(list, draft);
    box.replaceChildren(...list.map((p,i) => {
      const d = draft[p.id];
      const move = delta => {
        list.splice(i,1); list.splice(i + delta,0,p);
        draw();
        box.children[i + delta].querySelector('button').focus();
      };
      const toggle = h('button', { class:'btn', 'aria-pressed':String(d.enabled), 'data-mod':p.id,
        onclick() { d.enabled = !d.enabled; draw(); box.children[i].querySelector('button').focus(); } },
        (d.enabled ? '☑ ' : '☐ ') + local(p.name) + ' · ' + p.version);
      return h('section', {},
        h('div', { class:'mod-row' }, toggle,
          h('button', { class:'btn', disabled:i === 0, onclick:() => move(-1) }, '↑'),
          h('button', { class:'btn', disabled:i === list.length - 1, onclick:() => move(1) }, '↓')),
        h('p', {}, local(p.description), ' · ', p.author),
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
  const apply = await modal(managerTitle, close => [box, h('div', { class:'foot' },
    h('button', { class:'btn', onclick:() => close(true) }, t('plugins.apply')),
    h('button', { class:'btn', onclick:() => close(null) }, t('plugins.back')))], { id:'mod-manager' });
  if (!apply) return;
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...prefs, ...draft })); }
  catch { return toast(t('plugins.failed')); }
  location.reload();
}
