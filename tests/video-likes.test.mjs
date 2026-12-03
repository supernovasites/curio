import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../server/worker.mjs';
test('shared video likes are per visitor, idempotent, reversible and validated',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const env={DB:{prepare(sql){const stmt=db.prepare(sql);let args=[];return {bind(...values){args=values;return this},async run(){return stmt.run(...args)},async all(){return {results:stmt.all(...args)}}}}}};
 const call=(data,cookie,origin='https://curio.test')=>worker.fetch(new Request('https://curio.test/api/video-likes',{method:data?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(data?{body:JSON.stringify(data)}:{})}),env);
 const initial=await call(),cookie=initial.headers.get('Set-Cookie').split(';')[0];assert.equal(initial.status,200);assert.equal((await initial.json()).videos[0].count,0);
 const payload={video:'quartos',liked:true};assert.equal((await call(payload)).status,409);assert.equal((await call(payload,cookie,'https://evil.test')).status,403);assert.equal((await call({video:'bad',liked:true},cookie)).status,400);
 for(let i=0;i<2;i++){const d=await (await call(payload,cookie)).json();assert.equal(d.videos[0].count,1);assert.equal(d.videos[0].liked,true);assert.equal(d.videos[1].count,0)}
 const other=await call(),otherCookie=other.headers.get('Set-Cookie').split(';')[0];const d=await other.json();assert.equal(d.videos[0].count,1);assert.equal(d.videos[0].liked,false);
 assert.equal((await (await call(payload,otherCookie)).json()).videos[0].count,2);
 assert.equal((await (await call({video:'quartos',liked:false},cookie)).json()).videos[0].count,1);
 assert.equal((await (await call({video:'quartos',liked:false},cookie)).json()).videos[0].count,1);
 assert.equal((await (await call(null,otherCookie)).json()).videos[0].liked,true);
});
