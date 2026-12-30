import { locale } from '../i18n/i18n.js';
import { prepare, stateContext } from './state.js';
// One registration per plugin per page. Only plain data belongs to a campaign.
export class Runtime {
  plugins = new Map();
  handlers = new Map();
  errors = [];
  services = {};
  report(id, error) {
    this.errors.push({ id, message: String(error.message ?? error) });
    console.warn('[mod]', id, error);
  }

  async install(meta, module) {
    const plugin = { ...meta, entries: [], lifecycle: {} };
    const register = (type, value) => plugin.entries.push({ type, value });
    await module.register({
      id: meta.id, register, locale, asset:meta.asset, json:meta.json,
      emit:(name, game, detail) => this.emit(name, game, detail),
      t: (key, args = {}) => (meta.labels?.[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => args[k] ?? ''),
      lifecycle: handlers => Object.assign(plugin.lifecycle, handlers),
      ...this.api(register),
    });
    this.plugins.set(meta.id, plugin);
    this.handlers.clear();
  }

  entries(type) {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, [...this.plugins.values()].flatMap(plugin =>
        plugin.entries.filter(e => e.type === type).map(({ value }) => ({ plugin, value }))));
    }
    return this.handlers.get(type);
  }

  api(register) {
    return {
      rules: {
        register: (name, fn) => register('rule:' + name, fn),
        toggle: (name, fn) => register('rule:' + name, fn),
      },
      tactical: { registerController: spec => register('controller', spec) },
      commands: { register: spec => register('menu:' + (spec.category ?? 'city'), spec) },
      ui: { menu: (slot, spec) => register('menu:' + slot, spec) },
      secrets: { register: spec => register('secret', spec) },
      on: (name, fn) => register('on:' + name, fn),
      modify: (name, fn) => register('modify:' + name, fn),
    };
  }

  context(plugin, game) {
    return { game, ...this.services, actions: game && this.services.actions?.(game), ...stateContext(plugin, game), random: n => this.services.rng(game)(n) };
  }

  emit(name, game, detail = {}) {
    for (const { plugin, value } of this.entries('on:' + name)) {
      try { value({ ...this.context(plugin, game), ...detail }); }
      catch (error) { this.report(plugin.id, error); }
    }
  }

  async sequence(name, game, detail = {}) {
    for (const { plugin, value } of this.entries('on:' + name)) {
      try { await value({ ...this.context(plugin, game), ...detail }); }
      catch (error) { this.report(plugin.id, error); }
    }
  }

  // Unlike numeric modifiers, a rule can select a policy or explicitly return null.
  rule(name, game, initial, detail = {}) {
    let result = initial;
    for (const { plugin, value } of this.entries('rule:' + name)) {
      try {
        const next = value({ ...this.context(plugin, game), ...detail, previous:result });
        if (next !== undefined) result = next;
      } catch (error) { this.report(plugin.id, error); }
    }
    return result;
  }

  modify(name, game, initial, detail = {}) {
    let result = initial;
    for (const { plugin, value } of this.entries('modify:' + name)) {
      try {
        const next = value(result, { ...this.context(plugin, game), ...detail });
        if (Number.isFinite(next)) result = next;
      } catch (error) { this.report(plugin.id, error); }
    }
    return result;
  }

  notify(name, game) {
    for (const p of this.plugins.values()) {
      try { p.lifecycle[name]?.(this.context(p, game)); }
      catch (error) { this.report(p.id, error); }
    }
  }

  start(game, loaded, prefs, secrets) {
    this.exit();
    this.current = game;
    for (const p of this.plugins.values()) {
      try { prepare(p, game, prefs, secrets, loaded); }
      catch (error) { this.report(p.id, error); }
    }
    this.notify(loaded ? 'load' : 'new', game);
  }

  exit() {
    if (this.current) this.notify('exit', this.current);
    this.current = null;
  }

  dispose() {
    this.exit();
    this.notify('dispose');
    this.plugins.clear();
    this.handlers.clear();
  }
}
export const mods = new Runtime();
