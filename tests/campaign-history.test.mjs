import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker,{hashPassword} from '../server/worker.mjs';
function adapter(sqlite){return {prepare(sql){const stmt=sqlite.prepare(sql);let args=[];const query={bind(...values){args=values;return query;},async first(){return stmt.get(...args)||null;},async all(){return {results:stmt.all(...args)};},async run(){return {meta:stmt.run(...args)};}};return query;},async batch(statements){sqlite.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};}
async function setup(t){const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());for(const name of ['0001_campanhas','0003_contact_details','0004_reserva_realizada'])sqlite.exec(await readFile('migrations/'+name+'.sql','utf8'));sqlite.prepare('INSERT INTO users(id,username,name,password_hash,role) VALUES(?,?,?,?,?)').run('staff','staff','Equipe',await hashPassword('test-password'),'operador');sqlite.exec("INSERT INTO contacts(id,name,phone,source_key,registered_at) VALUES('c1','Cliente','5591999991234','c1','2026-11-29');INSERT INTO campaigns(id,name,message,created_by) VALUES('m1','Mensagem 1','Olá, {nome}','staff'),('m2','Mensagem 2','Olá','staff')");const env={DB:adapter(sqlite)};const call=(path,method='GET',data,cookie)=>worker.fetch(new Request('https://curio.test/api/campanhas'+path,{method,headers:{Origin:'https://curio.test','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(data?{body:JSON.stringify(data)}:{})}),env);const login=await call('/login','POST',{username:'staff',password:'test-password'}),cookie=login.headers.get('Set-Cookie').split(';')[0];return {sqlite,call,cookie,dispatch:message=>worker.fetch(new Request('https://curio.test/api/campanhas/dispatch',{method:'POST',headers:{Origin:'https://curio.test','Content-Type':'application/x-www-form-urlencoded',Cookie:cookie},body:new URLSearchParams({contact_id:'c1',message_id:message})}),env)};}
test('campaign history tracks dispatch, undo, resend, outcomes and reservation globally and atomically',async t=>{
 const {sqlite,call,cookie,dispatch}=await setup(t);
 assert.equal((await call('/queue')).status,401);assert.equal(sqlite.prepare("SELECT name FROM sqlite_master WHERE name='campaign_contact_history'").get(),undefined);
 let response=await call('/queue','GET',null,cookie);assert.equal(response.status,200);let list=await response.json();assert.equal(list.rows[0].history[0].initial,true);assert.equal(list.rows[0].history[0].changed_at,'2026-11-29');
 assert.equal((await dispatch('m1')).status,303);assert.equal((await dispatch('m2')).status,409);
 assert.equal((await call('/return','POST',{id:'c1'},cookie)).status,200);assert.equal((await dispatch('m2')).status,303);
 assert.equal((await call('/outcome','POST',{id:'c1',status:'interessado',notes:'Retornar amanhã'},cookie)).status,200);
 assert.equal((await call('/outcome','POST',{id:'c1',status:'reserva_realizada',notes:'Confirmada'},cookie)).status,200);
 assert.equal((await call('/outcome','POST',{id:'c1',status:'sem_interesse'},cookie)).status,409);
 list=await (await call('/queue?tab=reservas','GET',null,cookie)).json();const history=list.rows[0].history;
 assert.deepEqual(history.map(h=>h.status),['nao_contatado','aguardando','nao_contatado','aguardando','interessado','reserva_realizada']);
 assert.equal(history[1].campaign_name,'Mensagem 1');assert.equal(history[3].campaign_name,'Mensagem 2');assert.equal(history[5].user_name,'Equipe');assert.equal(history[5].notes,'Confirmada');assert.equal(history[2].notes,'Devolvido à principal');assert.ok(history.slice(1).every(h=>h.changed_at));assert.ok(!JSON.stringify(history).includes('5591999991234'));
 sqlite.exec(await readFile('migrations/0015_campaign_contact_history.sql','utf8'));
 await call('/queue?tab=reservas','GET',null,cookie);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM campaign_contact_history').get().n,6);
 const summary=await (await call('/summary','GET',null,cookie)).json();assert.equal(summary.messaged_total,1);assert.equal(summary.reservas,1);
 sqlite.exec("INSERT INTO contacts(id,name,phone,source_key) VALUES('c2','Novo','5591999990000','c2')");assert.equal(sqlite.prepare("SELECT status FROM campaign_contact_history WHERE contact_id='c2'").get().status,'nao_contatado');
});
test('campaign history recovers known legacy timestamps without inventing missing registration dates',async t=>{
 const {sqlite,call,cookie}=await setup(t);sqlite.exec("INSERT INTO contacts(id,name,phone,source_key) VALUES('unknown','Sem data','5591999990000','unknown');INSERT INTO interactions(campaign_id,contact_id,status,sent_at,updated_at,updated_by,notes) VALUES('m1','c1','sem_resposta','2026-11-29 12:00:00','2026-11-30 12:00:00','staff','Sem retorno')");
 let list=await (await call('/queue?tab=sem_resposta','GET',null,cookie)).json();assert.deepEqual(list.rows[0].history.map(h=>h.status),['nao_contatado','aguardando','sem_resposta']);assert.equal(list.rows[0].history[1].user_name,null);assert.equal(list.rows[0].history[2].user_name,'Equipe');
 list=await (await call('/queue?tab=principal','GET',null,cookie)).json();assert.equal(list.rows[0].history[0].changed_at,null);
 sqlite.exec(await readFile('migrations/0015_campaign_contact_history.sql','utf8'));assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM campaign_contact_history WHERE contact_id='c1'").get().n,3);
 const summary=await (await call('/summary','GET',null,cookie)).json();assert.equal(summary.total,2);assert.equal(summary.messaged_total,1);assert.equal(summary.principal,1);assert.equal(summary.sem_resposta,1);
});
