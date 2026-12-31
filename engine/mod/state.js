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

// A stored settings/state slot alone does not make the plugin mandatory.
export function savePolicy(plugin) {
  return ['required','setup'].includes(plugin.savePolicy) ? plugin.savePolicy : 'optional';
}

function savedRequirements(game) {
  const rows = Array.isArray(game?.requiredMods) ? game.requiredMods : [];
  return new Map(rows.filter(p=>typeof p?.id === 'string').map(p=>[p.id,p]));
}

function expand(ids, byId) {
  for (const id of ids) {
    for (const child of byId.get(id)?.dependencies ?? []) ids.add(child);
  }
  return ids;
}

// A required plugin can depend on an otherwise optional plugin.
export function sessionRequirements(plugins, required = []) {
  const ids = new Set(required);
  for (const p of plugins.values()) if (savePolicy(p) === 'required') ids.add(p.id);
  return expand(ids,plugins);
}

// Stamp the session once. Every snapshot (including battle suspension) carries
// the same list. A later release may have removed a dependency from its manifest.
export function rememberRequirements(game, plugins, campaign = []) {
  const prior = savedRequirements(game);
  const ids = sessionRequirements(plugins,[...prior.keys(), ...campaign]);
  if (!ids.size) return;
  game.requiredMods = [...ids].map(id=>{
    const p = plugins.get(id) ?? prior.get(id);
    return {id, name:p?.name ?? id};
  });
}

// Test the actual loaded set, including failed registrations. Old records have
// no list, so only their scenario's explicit requirements apply.
export function missingRequirements(game, plugins, catalog, campaign = []) {
  if (!game?.requiredMods?.length && !campaign.length) return [];
  const prior = savedRequirements(game);
  const ids = expand(new Set([...prior.keys(), ...campaign]),catalog);
  return [...ids].filter(id=>!plugins.has(id)).map(id=>({
    id, name:catalog.get(id)?.name ?? prior.get(id)?.name ?? id,
  }));
}
