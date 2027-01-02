// Keep short names for timing and affected-test rules, and full paths for Node.
import { readdirSync } from 'node:fs';
import { basename, sep } from 'node:path';

const suffix = '.test.mjs';
const files = readdirSync(new URL('../../tests/', import.meta.url), { recursive: true })
  .filter(file => file.endsWith(suffix)).sort().map(file => file.split(sep).join('/'));
const names = new Set(files.map(file => basename(file, suffix)));
export const testFiles = new Map();
for (const file of files) {
  const short = basename(file, suffix);
  // Reserve short names for existing selectors. Disambiguate duplicates in log filenames too.
  let key = short;
  if (testFiles.has(key)) {
    key = file.slice(0, -suffix.length).replaceAll('/', '-');
    while (names.has(key) || testFiles.has(key)) key = '-' + key;
  }
  testFiles.set(key, file);
}
