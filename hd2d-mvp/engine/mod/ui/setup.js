import { mods } from '../runtime.js';
import { h } from '../../ui/components/ui.js';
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

// Difficulty-bound options are transient. Only their effects enter the campaign.
export function levelOptions({ phone, levels, getLevel, choose, sound, notice }) {
  const choices = mods.entries('setup:level').map(({value}) => {
    let selected = false;
    const active = () => selected && getLevel() === value.level;
    const toggle = () => {
      selected = !active();
      if (selected && value.sound) sound(value.sound);
      choose(value.level);
    };
    const button = h('button', { class:phone ? 'cheat opt' : 'cheat', title:value.description,
      onclick:e => { e.stopPropagation(); toggle(); },
      onkeydown:phone ? null : e => e.stopPropagation(),
    }, h('i', {}), value.name);
    const code = value.sequence;
    if (code?.length) {
      const keys = [];
      const listen = e => {
        if (!levels.isConnected) return removeEventListener('keydown', listen);
        keys.push(e.key);
        if (keys.length > code.length) keys.shift();
        if (keys.length === code.length && code.every((k,i) => k === keys[i])) {
          keys.length = 0;
          if (!active()) { toggle(); if (value.notice) notice(value.notice); }
        }
      };
      addEventListener('keydown', listen);
    }
    return { active, value, button };
  });
  return {
    buttons:choices.map(c => c.button),
    at:i => choices.filter(c => c.value.level === i).map(c => c.button),
    refresh() {
      for (const c of choices) {
        c.button.classList.toggle('on', c.active());
        c.button.setAttribute('aria-pressed', String(c.active()));
      }
    },
    apply(game) { for (const c of choices) if (c.active()) c.value.apply(game); },
  };
}
