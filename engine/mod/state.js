export function prepare(plugin, game, prefs = {}, secrets = {}, loaded = false) {
  const { id, version, settings = {}, lifecycle } = plugin;
  // Legacy options have a single source of truth, even before start() (slot previews,
  // editor and simulations). Do not append empty plugin records to old saves.
  if (plugin.storage === 'record') return;
  const slots = game.mods ??= {};
  const prior = slots[id];
  const entry = prior ?? { version, data: {}, secrets: {}, settings: prefs[id]?.settings ?? {} };
  const defaults = Object.fromEntries(Object.entries(settings).map(([key, spec]) => [key, spec.default]));
  entry.settings = { ...defaults, ...entry.settings };
  for (const { type, value } of plugin.entries) {
    if (type === 'secret') entry.secrets[value.id] ??= secrets[id]?.[value.id] ?? (loaded && !prior ? true : value.default ?? false);
  }
  if (prior && version !== prior.version) {
    if (lifecycle.migrate) entry.data = lifecycle.migrate(structuredClone(prior.data), prior.version);
    entry.version = version;
  }
  slots[id] = entry;
}

export function stateContext(plugin, game) {
  const slot = game?.mods?.[plugin.id];
  return {
    settings: slot?.settings ?? {},
    secrets: plugin.storage === 'record' ? game ?? {} : slot?.secrets ?? {},
    state: {
      get: key => slot?.data[key],
      set: (key, value) => { if (slot) slot.data[key] = value; },
    },
  };
}
