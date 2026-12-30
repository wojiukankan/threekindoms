import { mods } from '../runtime.js';
import { buttons } from './components.js';
import { h } from '../../ui/components/ui.js';
import { local } from './manager.js';

// The loop owns animation and settlement. A controller supplies one decision
// per human slot. Switching modes detaches input and resumes the same slot.
export function controllers(battle, view, redraw, kindName) {
  let active = null, pending = null, turnPanel = null;
  const context = () => ({ ...mods.context(active.plugin, battle.g), battle, view, kindName });
  function interrupt() {
    if (!pending) return;
    const { resolve, abort } = pending;
    pending = null;
    abort.abort();
    turnPanel = null;
    resolve(null);
  }
  function select(entry) {
    interrupt();
    if (active) active.value.onExit?.(context());
    active = entry;
    if (active) active.value.onEnter?.(context());
  }
  async function decide(unit) {
    const entry = active;
    try {
      return await new Promise((resolve, reject) => {
        const abort = new AbortController();
        pending = { resolve, abort };
        const panel = h('div', { class:'tq-controller-panel' });
        turnPanel = panel;
        redraw();
        Promise.resolve(entry.value.onUnitTurn({ ...context(), unit, panel, signal:abort.signal })).then(resolve, reject);
      });
    } catch (error) {
      mods.report(entry.plugin.id, error);
      select(null);
      return null;
    } finally { interrupt(); redraw(); }
  }
  return {
    select, interrupt, decide,
    get active() { return active; },
    get panel() { return turnPanel; },
    controls(onSelect) {
      return [
        ...buttons('battle', battle.g, { battle }),
        ...mods.entries('controller').map(entry => h('button', {
          class:'tq-btn', 'data-controller':entry.plugin.id + '/' + entry.value.id,
          'data-pad':entry.value.pad, title:local(entry.value.description),
          onclick:() => onSelect(entry),
        }, local(entry.value.name))),
      ];
    },
  };
}
