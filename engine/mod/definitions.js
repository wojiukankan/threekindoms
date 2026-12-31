// Definition keys belong to the registering plugin. Keep code out of saved games.
export const collections = ['traits','skills','strategies','items','equipment','troops',
  'buildings','technologies','events','officers','factions','scenarios'];

export function definitionAPI(runtime,owner,register) {
  return Object.fromEntries(collections.map(kind=>{
    const type='definition:'+kind;
    return [kind,{
      register(spec,options) {
        const key=owner+'/'+spec.id;
        const entry={...spec,owner,key};
        register(type,entry,options);
        const active=ctx=>!entry.when || entry.when(ctx);
        for (const [name,fn] of Object.entries(entry.modifiers ?? {})) {
          register('modify:'+name,(n,ctx)=>active(ctx) ? fn(n,ctx) : n,options);
        }
        for (const [name,fn] of Object.entries(entry.on ?? {})) {
          register('on:'+name,ctx=>{ if (active(ctx)) return fn(ctx); },options);
        }
        return key;
      },
      list:()=>runtime.entries(type).map(row=>row.value),
      get:id=>runtime.definition(kind,id.includes('/') ? id : owner+'/'+id),
    }];
  }));
}
