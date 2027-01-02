// IDs belong to the content, never to the position of a row in an input file.
// Dynamic copies share their template's key; only a numeric query can name one.
export const NONE = 7;
// The first extra house skips the neutral city slot.
export const nextFactionId = factions => Math.max(NONE + 1, factions.length);
const indexes = new WeakMap();
function lookup(rows,key) {
  let index=indexes.get(rows);
  if (!index || index.sizeAtBuild!==rows.length) {
    const byKey=new Map();
    for (const row of rows) {
      if (row && !row.placeholder && !row.clone && row.key!=null) byKey.set(row.key,row.id);
    }
    index={byKey,sizeAtBuild:rows.length};
    indexes.set(rows,index);
  }
  return index.byKey.get(key);
}

export function resolveEntity(data,kind,ref) {
  const rows=data?.[kind];
  if (!Array.isArray(rows) || ref==null) return;
  const id=Number.isInteger(ref) ? ref : lookup(rows,ref);
  if (id==null || (kind==='factions' && id===NONE)) return;
  const row=rows[id]?.id===id ? rows[id] : rows.find(r=>r?.id===id);
  if (row && !row.placeholder) return row;
}

// 3 low bits in the original mesh, plus up to 3 high bits on large maps.
export const OWNER_SLOTS = 64;
export function ownerLayout(size) {
  const high = size>32 ? 3 : size>16 ? 2 : size>8 ? 1 : 0;
  return {high,slots:8<<high};
}

// A deterministic fallback for a scenario with no custom banner palette.
export function houseColor(id) {
  const hue = (id*137.508)%360;
  const channel = n => {
    const k = (n+hue/30)%12;
    return Math.round(255*(0.5-0.31*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
  };
  return '#'+channel(0)+channel(8)+channel(4);
}
