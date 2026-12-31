// Resource paths are relative to the game root in both WebView and Node.
export const DEFAULT_MAP = 'vanilla-30';
export const mapCatalog = read => read('maps/index.json');
export async function readMap(read, binding = DEFAULT_MAP) {
  const id = typeof binding === 'string' ? binding : binding.id;
  const manifest = await read('maps/' + id + '/map.json');
  const parts = await Promise.all(Object.entries(manifest.files).map(async ([key, path]) =>
    [key, await read(path)]));
  return { manifest, ...Object.fromEntries(parts) };
}
