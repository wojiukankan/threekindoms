// Only older tooling needs this combined export. The map lives in database/maps.
import { mkdirSync, writeFileSync } from 'node:fs';
import { readOpening } from '../database/read_base.mjs';

const out = new URL('../legacy/', import.meta.url);
const { data } = await readOpening();
mkdirSync(out, { recursive: true });
writeFileSync(new URL('game-data.json', out), JSON.stringify(data));
