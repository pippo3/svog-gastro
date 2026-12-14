import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReportSnapshot, parseReportSnapshot, SnapshotStore, publishSnapshot } from '../src/index.js';
import type { State } from '@svog/shared';
const at='2026-01-02T12:00:00.000Z';
const state:State={people:[{id:'secret-Alice-id',first:'Alice',last:'Private',kind:'member',memberNumber:'123456789',hasPin:true}],articles:[{id:'beer',name:'Beer',size:'0.3l',category:'Drinks',price:150,active:true,art:'data:private-image'}],bookings:[{id:'Alice-booking',personId:'secret-Alice-id',date:at,lines:[{articleId:'beer',name:'Beer',size:'0.3l',price:150,quantity:2,category:'Drinks'}],status:'posted',note:'private medical note'}],payments:[{id:'Alice-payment',personId:'secret-Alice-id',date:at,amount:200,actor:'Treasurer Bob'}]};
const snapshot=(sequence=1)=>createReportSnapshot(state,{sourceId:'club-1',sequence,secret:'s'.repeat(32),now:new Date(at)});
test('signed correction ledger preserves historical consumption and private reversal links',()=>{
  const corrected=structuredClone(state);
  const correctionDate='2026-02-02T12:00:00.000Z';
  corrected.bookings[0].cancelledAt=correctionDate;
  corrected.bookings.push({...structuredClone(corrected.bookings[0]),id:'Alice-private-reversal',date:correctionDate,cancelledAt:undefined,reversalOf:'Alice-booking',lines:corrected.bookings[0].lines.map(l=>({...l,quantity:-l.quantity}))});
  corrected.bookings.push({...structuredClone(corrected.bookings[0]),id:'Alice-private-replacement',date:correctionDate,cancelledAt:undefined,replaces:'Alice-booking',lines:corrected.bookings[0].lines.map(l=>({...l,quantity:1}))});
  const s=createReportSnapshot(corrected,{sourceId:'club-1',sequence:2,secret:'s'.repeat(32),now:new Date(at)});
  assert.equal(s.state.bookings[0].status,'posted');
  assert.equal(s.state.bookings[0].cancelledAt,correctionDate);
  assert.equal(s.state.bookings[1].reversalOf,s.state.bookings[0].id);
  assert.equal(s.state.bookings[2].replaces,s.state.bookings[0].id);
  assert.equal(s.state.bookings[1].lines[0].quantity,-2);
  const feb=s.state.bookings.filter(b=>b.date.startsWith('2026-02')).reduce((n,b)=>n+b.lines.reduce((a,l)=>a+l.quantity*l.price,0),0);
  assert.equal(feb,-150);
  for(const secret of ['Alice','private','123456789','Treasurer Bob']) assert.ok(!JSON.stringify(s).includes(secret));
  assert.deepEqual(parseReportSnapshot(s),s);
  for(const mutate of [
    (x:any)=>delete x.state.bookings[1].reversalOf,
    (x:any)=>x.state.bookings[1].reversalOf='h_'+'0'.repeat(64),
    (x:any)=>x.state.bookings[1].reversalOf=x.state.bookings[1].id,
    (x:any)=>x.state.bookings[1].lines[0].quantity=1,
    (x:any)=>x.state.bookings[1].lines[0].quantity=-100,
    (x:any)=>x.state.bookings[1].lines[0].price=-150,
    (x:any)=>x.state.bookings[1].lines[0].price=Number.MAX_SAFE_INTEGER,
  ]) {const invalid=structuredClone(s);mutate(invalid);assert.throws(()=>parseReportSnapshot(invalid));}
});
test('allowlisted projection removes personal fields and pseudonymizes all IDs',()=>{
  const s=snapshot(), serialized=JSON.stringify(s);
  for(const secret of ['Alice','Private','123456789','hasPin','data:private-image','private medical note','Treasurer Bob','memberNumber']) assert.ok(!serialized.includes(secret),secret);
  assert.equal(s.state.people[0].first,'Person 001');
  assert.equal(s.state.bookings[0].personId,s.state.people[0].id);
  assert.equal(s.state.bookings[0].lines[0].articleId,s.state.articles[0].id);
  assert.equal(s.state.bookings[0].lines[0].price,150);
  assert.deepEqual(s,snapshot());
  assert.notEqual(s.state.people[0].id,createReportSnapshot(state,{sourceId:'club-1',sequence:1,secret:'x'.repeat(32)}).state.people[0].id);
});
test('strict validation rejects unknown fields, dates, numeric overflow and broken links',()=>{
  for(const mutate of [
    (s:any)=>s.schemaVersion=2,(s:any)=>s.sequence=-1,(s:any)=>s.createdAt='2026-02-30T12:00:00.000Z',
    (s:any)=>s.state.people[0].pin='1234',(s:any)=>s.state.people[0].first='Alice',
    (s:any)=>s.state.payments[0].amount=Number.MAX_SAFE_INTEGER+1,
    (s:any)=>s.state.bookings[0].lines[0].price=Number.MAX_SAFE_INTEGER,
    (s:any)=>s.state.bookings[0].personId='h_'+'0'.repeat(64),
    (s:any)=>s.state.payments[0].actor='Bob',(s:any)=>s.state.articles[0].art='image',
    (s:any)=>s.state.people.push(s.state.people[0]),(s:any)=>s.state.bookings[0].date='2026-01-02',
  ]) {const s=snapshot();mutate(s);assert.throws(()=>parseReportSnapshot(s));}
  const s=snapshot(),parsed=parseReportSnapshot(s);parsed.state.people[0].first='changed';assert.equal(s.state.people[0].first,'Person 001');
});
test('atomic store accepts monotonic snapshots, rejects conflict/downgrade/source and retains valid file',()=>{
  const dir=mkdtempSync(join(tmpdir(),'svog-sync-'));
  try {
    const path=join(dir,'current.json'),store=new SnapshotStore(path,{sourceId:'club-1'});
    assert.equal(store.read(),null);assert.deepEqual(store.accept(snapshot()),{accepted:true,replayed:false});
    assert.deepEqual(store.accept(snapshot()),{accepted:false,replayed:true});
    const conflict=snapshot();conflict.createdAt='2026-01-03T12:00:00.000Z';assert.throws(()=>store.accept(conflict));
    store.accept(snapshot(2));assert.throws(()=>store.accept(snapshot(1)));
    const other=snapshot(3);other.sourceId='other';assert.throws(()=>store.accept(other));
    writeFileSync(path+'.abandoned.tmp','{"broken":');assert.equal(store.read()?.sequence,2);
    assert.deepEqual(readdirSync(dir).sort(),['current.json','current.json.abandoned.tmp']);
    writeFileSync(path,'{corrupt');assert.throws(()=>store.read());assert.throws(()=>store.accept(snapshot(3)));
    const bad=join(dir,'directory');mkdirSync(bad);assert.throws(()=>new SnapshotStore(bad).accept(snapshot()));
  } finally {rmSync(dir,{recursive:true,force:true});}
});
test('publisher rejects insecure destinations and redirects, sends auth and aborts timeout',async()=>{
  const original=globalThis.fetch;let calls=0;
  try {
    globalThis.fetch=async (_url,init)=>{calls++;assert.equal(init?.redirect,'error');assert.equal((init?.headers as any).authorization,'Bearer token');return new Response(null,{status:204});};
    for(const url of ['http://example.test','https://user:pass@example.test','https://example.test/#secret']) await assert.rejects(publishSnapshot(snapshot(),{url,token:'token'}));
    assert.equal(calls,0);assert.deepEqual(await publishSnapshot(snapshot(),{url:'https://example.test',token:'token'}),{ok:true,status:204});
    globalThis.fetch=async (_url,init)=>new Promise((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
    await assert.rejects(publishSnapshot(snapshot(),{url:'https://example.test',token:'token',timeoutMs:5}),/timed out/);
  } finally {globalThis.fetch=original;}
});
