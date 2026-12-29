const site = 'https://olahgabortamas.github.io';
const cors = {'Access-Control-Allow-Origin':site,'Cache-Control':'no-store'};
const reply = (data,status=200) => Response.json(data,{status,headers:cors});

export default {
  async fetch(request,env) {
    if(new URL(request.url).pathname!=='/total') return reply({},404);
    if(request.method==='OPTIONS') return new Response(null,{headers:{...cors,
      'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type'}});
    if(request.method==='POST' && request.headers.get('Origin')!==site) return reply({},403);
    if(!['GET','POST'].includes(request.method)) return reply({},405);
    return env.COUNTERS.getByName('public-total').fetch(request);
  }
};

export class ImpactCounter {
  constructor(ctx) {
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS calculations (id TEXT PRIMARY KEY, seconds INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS totals (id INTEGER PRIMARY KEY, calculations INTEGER, seconds INTEGER)');
    this.sql.exec('INSERT OR IGNORE INTO totals VALUES (1,0,0)');
    this.sql.exec('CREATE TRIGGER IF NOT EXISTS accumulate AFTER INSERT ON calculations BEGIN UPDATE totals SET calculations=calculations+1, seconds=seconds+NEW.seconds WHERE id=1; END');
  }
  async fetch(request) {
    if(request.method==='POST'){
      if(!request.headers.get('Content-Type')?.startsWith('application/json')) return reply({},415);
      let event;
      try{event=await request.json();}catch{return reply({},400);}
      if(typeof event?.id!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.id)
        || !Number.isSafeInteger(event.seconds) || event.seconds<0 || event.seconds>366*86400) return reply({},400);
      this.sql.exec('INSERT OR IGNORE INTO calculations VALUES (?,?)',event.id,event.seconds);
    }
    return reply(this.sql.exec('SELECT calculations,seconds FROM totals WHERE id=1').one());
  }
}
