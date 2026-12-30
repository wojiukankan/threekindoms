import { mods } from '../runtime.js';
import { h } from '../../ui.js';
import { local } from './manager.js';

export function secretButtons(choices, pressed) {
  return mods.entries('secret').map(({plugin, value:s}) => {
    const flags = choices[plugin.id] ??= {};
    const on = flags[s.id] ??= s.default ?? false;
    return h('button', { class:'cheat opt' + (on ? ' on' : ''), title:local(s.description),
      'data-secret':plugin.id + '/' + s.id, 'aria-pressed':String(on),
      onclick(e) { pressed(e.currentTarget, flags[s.id] = !flags[s.id]); } },
    h('i', {}), local(s.name));
  });
}

export function secretRows(game, item) {
  return mods.entries('secret').map(({ plugin, value:s }) => {
    const flags = game.mods?.[plugin.id]?.secrets;
    if (!flags) return null;
    const label = () => (flags[s.id] ? '☑ ' : '☐ ') + local(s.name);
    return item(label, b => { flags[s.id] = !flags[s.id]; b.textContent = label(); }, local(s.description));
  });
}

export const secretNames = game => mods.entries('secret')
  .filter(({plugin,value}) => game.mods?.[plugin.id]?.secrets?.[value.id])
  .map(({value}) => local(value.name));
