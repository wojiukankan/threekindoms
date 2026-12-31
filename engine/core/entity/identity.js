// IDs belong to the content, never to the position of a row in an input file.
// Dynamic copies share their template's key; only a numeric query can name one.
export const NONE = 7;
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
