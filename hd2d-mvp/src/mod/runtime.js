// One registration per plugin per page. Only plain data belongs to a campaign.
export class Runtime {
  plugins = new Map();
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
      id: meta.id, register,
      lifecycle: handlers => Object.assign(plugin.lifecycle, handlers),
      ...this.api?.(plugin, register),
    });
    this.plugins.set(meta.id, plugin);
  }

  entries(type) {
    return [...this.plugins.values()].flatMap(plugin =>
      plugin.entries.filter(e => e.type === type).map(({ value }) => ({ plugin, value })));
  }

  context(plugin, game) { return { game, ...this.services }; }

  notify(name, game) {
    for (const p of this.plugins.values()) {
      try { p.lifecycle[name]?.(this.context(p, game)); }
      catch (error) { this.report(p.id, error); }
    }
  }

  dispose() {
    this.notify('dispose');
    this.plugins.clear();
  }
}
export const mods = new Runtime();
