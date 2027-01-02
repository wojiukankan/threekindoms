import { t } from '../../i18n/i18n.js';
import { h, avatar, modal, message, toast, banner, pickOfficers, pickCity } from '../../ui/components/ui.js';
import { mods } from '../runtime.js';
import { local } from './manager.js';

export const ui = {
  h, avatar, t, message, toast, banner, panel:modal, selectOfficers:pickOfficers, selectCity:pickCity,
  choice: (title, choices, text = '') => modal(title, close => [
    h('p', {}, text),
    h('div', { class:'foot' }, choices.map((choice,i) =>
      h('button', { class:'btn', onclick:() => close(i) }, local(choice)))),
  ]),
  dialog: ({title, text, choices}) => choices ? ui.choice(title, choices, text) : message(title, text),
  table: (headers, rows) => h('table', {},
    h('thead', {}, h('tr', {}, headers.map(v => h('th', {}, v)))),
    h('tbody', {}, rows.map(row => h('tr', {}, row.map(v => h('td', {}, v)))))),
};

export function buttons(slot, game, detail = {}, run = fn => fn()) {
  return mods.entries('menu:' + slot).filter(({plugin,value}) => !value.visible || value.visible(mods.context(plugin,game))).map(({ plugin, value }) => {
    const ctx = { ...mods.context(plugin, game), ...detail };
    const command = !!value.execute;
    const id = plugin.id + '/' + value.id;
    return h('button', {
      class:command ? 'cmd' : 'btn', 'data-plugin-action':id,
      role:command ? 'menuitem' : null, 'data-act':command ? id : null,
      title:local(value.description),
      onclick:async () => {
        try { await run(() => (value.execute ?? value.onClick)(ctx), value); }
        catch (error) { mods.report(plugin.id, error); }
      },
    }, command ? h('b', {}, local(value.name)) : local(value.label),
    command ? h('small', {}, local(value.description)) : null);
  });
}
