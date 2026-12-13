import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import request from 'supertest';
import {createApplication,createAdmin} from '../src/app.js';
import {attachReportSync,type SyncConfig} from '../src/report-sync.js';
import {createReportSnapshot} from '@svog/sync';
import type {State} from '@svog/shared';
const password='Only-for-report-tests-2026!',token='test-token-of-at-least-thirty-two-characters',secret='test-key-of-at-least-thirty-two-characters',sourceId='svog-tests';
const empty:State={people:[],articles:[],bookings:[],payments:[]};
function fixture(mode:'local'|'reports',extra:Partial<SyncConfig>={}){
 const dir=mkdtempSync(join(tmpdir(),'svog-sync-api-'));let publisher:ReturnType<typeof attachReportSync>;
 const config={mode,directory:join(dir,'reports'),...(mode==='reports'?{token,sourceId}:{}),...extra};
 const make=()=>createApplication({database:join(dir,'db.sqlite'),mode,configureRoutes:context=>(publisher=attachReportSync(context,config))});
 let instance=make();createAdmin(instance.database,{username:'test-user',displayName:'Testzugang',role:mode==='reports'?'viewer':'board',password},mode==='reports');
 return {dir,get instance(){return instance},get publisher(){return publisher!},restart(){instance.close();instance=make();},close(){instance.close();rmSync(dir,{recursive:true,force:true});}};
}
async function auth(f:ReturnType<typeof fixture>){const agent=request.agent(f.instance.app);const response=await agent.post('/api/v1/auth/login').set('X-SVOG-Request','1').send({username:'test-user',password});assert.equal(response.status,200);return {agent,csrf:response.body.csrfToken};}
test('receiver authenticates, minimizes anonymous data, persists replay-safe snapshot and stays read-only',async()=>{
 const f=fixture('reports');try{
 const snapshot=createReportSnapshot({...empty,people:[{id:'p1',first:'Private',last:'Member',kind:'member',memberNumber:'12340007'}]},{sourceId,sequence:1,secret});
 const send=(data:unknown,key=token)=>request(f.instance.app).post('/api/v1/sync/ingest').set('Authorization','Bearer '+key).send(data);
 assert.equal((await send(snapshot,'wrong')).status,401);assert.equal((await request(f.instance.app).get('/api/v1/sync/status')).status,401);
 assert.equal((await send(snapshot)).status,200);assert.equal((await send(snapshot)).body.replayed,true);
 assert.equal((await send({...snapshot,createdAt:'2026-01-01T00:00:00.000Z'})).status,409);
 assert.equal((await send({...snapshot,sequence:2,sourceId:'another-source'})).status,409);
 const anon=(await request(f.instance.app).get('/api/v1/bootstrap')).body;assert.deepEqual(anon.state,empty);
 const {agent,csrf}=await auth(f);const state=(await agent.get('/api/v1/admin/state')).body;assert.equal(state.state.people[0].first,'Person 001');assert.ok(state.snapshotAt);assert.doesNotMatch(JSON.stringify(state),/Private|Member|12340007/);
 assert.equal((await agent.post('/api/v1/guests').set('X-SVOG-Request','1').set('X-CSRF-Token',csrf).send({first:'X',last:'Y',pin:'1234'})).status,403);
 assert.equal((await agent.post('/api/v1/sync/publish').set('X-SVOG-Request','1').set('X-CSRF-Token',csrf).send({})).status,403);
 f.restart();assert.equal((await auth(f)).agent instanceof Object,true);const logged=await auth(f);assert.equal((await logged.agent.get('/api/v1/admin/state')).body.state.people.length,1);
 }finally{f.close();}
});
test('disabled publisher is explicit and admin/CSRF/origin protected',async()=>{
 const f=fixture('local');try{
 assert.equal((await request(f.instance.app).post('/api/v1/sync/publish').send({})).status,401);
 const {agent,csrf}=await auth(f);assert.equal((await agent.get('/api/v1/sync/status')).body.enabled,false);
 assert.equal((await agent.post('/api/v1/sync/publish').set('X-SVOG-Request','1').send({})).status,403);
 assert.equal((await agent.post('/api/v1/sync/publish').set('X-SVOG-Request','1').set('X-CSRF-Token',csrf).set('Origin','https://foreign.invalid').send({})).status,403);
 assert.equal((await agent.post('/api/v1/sync/publish').set('X-SVOG-Request','1').set('X-CSRF-Token',csrf).send({})).status,409);
 }finally{f.close();}
});
test('publisher retries identical persisted sequence after a lost response and advances only after acknowledgement',async()=>{
 const f=fixture('local',{url:'https://reports.example.invalid/api/v1/sync/ingest',token,sourceId,secret,intervalMs:3600000}),original=globalThis.fetch;const bodies:string[]=[];let fail=true;
 globalThis.fetch=async(_input,options)=>{bodies.push(String(options?.body));if(fail)throw Error('response lost');return new Response('{}',{status:200});};
 try{
 await assert.rejects(f.publisher.publish());assert.equal(JSON.parse(bodies[0]).sequence,1);f.restart();fail=false;await f.publisher.publish();assert.equal(bodies[1],bodies[0]);
 await f.publisher.publish();assert.equal(JSON.parse(bodies[2]).sequence,2);const ack=JSON.parse(readFileSync(join(f.dir,'reports','reports-delivery.json'),'utf8'));assert.equal(ack.sequence,2);
 }finally{globalThis.fetch=original;f.close();}
});
