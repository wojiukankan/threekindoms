import { mods } from '../runtime.js';
import { h } from '../../ui.js';
import { local } from './manager.js';

const flagsFor = (game, plugin) => plugin.storage === 'record' ? game : game.mods?.[plugin.id]?.secrets;

export function applyOptions(game, options) {
  for (const {plugin, value:s} of mods.entries('secret')) {
    if (plugin.storage === 'record' && options[s.id] === true) game[s.id] = true;
  }
}

export function secretButtons(options, pressed) {
  return mods.entries('secret').map(({plugin, value:s}) => {
    const flags = plugin.storage === 'record' ? options : (options.modSecrets[plugin.id] ??= {});
    const on = flags[s.id] = (flags[s.id] ?? s.default) === true;
    return h('button', { class:'cheat opt' + (on ? ' on' : ''), title:local(s.description),
      'data-secret':plugin.id + '/' + s.id, 'data-category':s.category, 'aria-pressed':String(on),
      onclick(e) { pressed(e.currentTarget, flags[s.id] = !flags[s.id]); } },
    h('i', {}), local(s.name));
  });
}

export function secretRows(game, item, refresh) {
  return mods.entries('secret').map(({ plugin, value:s }) => {
    const flags = flagsFor(game, plugin);
    if (!flags) return null;
    const label = () => s.label ? s.label(!!flags[s.id]) : (flags[s.id] ? '☑ ' : '☐ ') + local(s.name);
    return item(label, b => {
      flags[s.id] = !flags[s.id];
      s.change?.(game, flags[s.id]);
      b.textContent = label();
      refresh[s.refresh]?.();
    }, local(s.title ?? s.description));
  });
}

export const secretNames = game => mods.entries('secret')
  .filter(({plugin,value}) => flagsFor(game, plugin)?.[value.id])
  .map(({value}) => local(value.record ?? value.name));
