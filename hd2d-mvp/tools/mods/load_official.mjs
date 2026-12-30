// Node simulations and headless rule tests use the shipped catalog too.
import { readFileSync } from 'node:fs';
import { discover, loadPlugins } from '../../engine/mod/loader.js';
import { mods } from '../../engine/mod/runtime.js';

const catalog = await discover(mods, url => JSON.parse(readFileSync(url)));
await loadPlugins(catalog.filter(p => p.official));
if (mods.errors.length) console.warn(mods.errors);
