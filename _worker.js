const BOARDS = [""];
const KEEP=500,DAILY=2000,PER_VISITOR=20;
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
const take=(db,key,max)=>db.prepare('INSERT INTO quota(k,n) VALUES(?1,1) ON CONFLICT(k) DO UPDATE SET n=n+1 WHERE n<?2 RETURNING n').bind(key,max).first();
const clip=(v,n)=>Array.from(String(v??'').trim()).slice(0,n).join('');
export default{async fetch(req,env){
 const url=new URL(req.url);
 if(url.pathname!=='/api/notes')return env.ASSETS.fetch(req);
 const db=env.DB;if(!db)return json({error:'The guestbook database is not connected yet.'},503);
 try{
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,text TEXT,date TEXT)'),db.prepare('CREATE TABLE IF NOT EXISTS quota(k TEXT PRIMARY KEY,n INTEGER)')]);
  try{await db.prepare("ALTER TABLE notes ADD COLUMN board TEXT NOT NULL DEFAULT ''").run()}catch{}
  const board=url.searchParams.get('board')||'';if(!BOARDS.includes(board))return json({error:'Unknown board. Upload the latest export.'},404);
  if(req.method==='GET'){const before=+url.searchParams.get('before')||Number.MAX_SAFE_INTEGER;
   return json((await db.prepare('SELECT * FROM notes WHERE board=? AND id<? ORDER BY id DESC LIMIT 50').bind(board,before).all()).results)}
  if(req.method==='DELETE'){if(!env.ADMIN_KEY||req.headers.get('authorization')!=='Bearer '+env.ADMIN_KEY)return json({error:'Wrong key.'},403);
   await db.prepare('DELETE FROM notes WHERE id=?').bind(+url.searchParams.get('id')).run();return json({ok:true})}
  if(req.method!=='POST')return json({error:'Not allowed.'},405);
  if(req.headers.get('origin')!==url.origin)return json({error:'Not allowed.'},403);
  const raw=await req.text();if(raw.length>4000)return json({error:'Too long.'},413);
  let b;try{b=JSON.parse(raw)}catch{return json({error:'Bad request.'},400)}
  const text=clip(b?.text,board?2000:500);if(!text||b.website)return json({error:'Write a note first.'},400);
  const day=new Date().toISOString().slice(0,10);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(day+(req.headers.get('cf-connecting-ip')||'')+(env.ADMIN_KEY||'')));
  if(!await take(db,day+':'+btoa(String.fromCharCode(...new Uint8Array(hash))),PER_VISITOR))return json({error:'That is enough notes for today. Come back tomorrow!'},429);
  if(!await take(db,day,DAILY))return json({error:'The guestbook is full for today. Come back tomorrow!'},429);
  await db.batch([
   db.prepare('INSERT INTO notes(name,text,date,board) VALUES(?,?,?,?)').bind(clip(b.name,40)||'anonymous',text,day,board),
   db.prepare('DELETE FROM notes WHERE board=?1 AND id<=(SELECT id FROM notes WHERE board=?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)').bind(board,KEEP),
   db.prepare('DELETE FROM quota WHERE k<?').bind(day)]);
  return json({ok:true})
 }catch{return json({error:'The guestbook is resting. Try again later.'},500)}
}}
