// Wrap at registration only in debug mode. Keep just counters and the last
// numeric transition, never references to games, callback arguments or DOM.
export function instrument(type,row) {
  const fn=row.value;
  if (typeof fn !== 'function') return;
  const stats=row.stats={count:0,ms:0};
  row.value=(...args)=>{
    const start=performance.now();
    stats.count++;
    try {
      const out=fn(...args);
      if (type.startsWith('modify:')) {
        stats.before=args[0];
        stats.after=Number.isFinite(out)?out:args[0];
      }
      return out;
    } finally { stats.ms+=performance.now()-start; }
  };
}
