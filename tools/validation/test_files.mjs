// Keep short names for timing and affected-test rules, and full paths for Node.
import { readdirSync } from 'node:fs';
import { basename, sep } from 'node:path';

const suffix = '.test.mjs';
export const testFiles = new Map(readdirSync(new URL('../../tests/', import.meta.url), { recursive: true })
  .filter(file => file.endsWith(suffix)).sort()
  .map(file => [basename(file, suffix), file.split(sep).join('/')]));
