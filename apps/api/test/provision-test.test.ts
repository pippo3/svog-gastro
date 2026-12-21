import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDatabase} from '../src/db/database.js';
import {provisionTest} from '../src/provision-test.js';
test('provision refuses missing test authorization, production paths and existing destinations',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'provision-'));try{
 const source=join(dir,'source.db');openDatabase(source).close();const issuer={name:'Test',street:'Test 1',postalCode:'00000',city:'Test',iban:'TEST'};
 await assert.rejects(provisionTest({source,target:join(dir,'new.db'),issuer,testEnvironment:false}),/Explicit/);
 await assert.rejects(provisionTest({source,target:join(dir,'new.db'),issuer,testEnvironment:true}),/Target must/);
 const parent=join(dir,'svog-gastro-test');mkdirSync(parent);const target=join(parent,'existing.db');writeFileSync(target,'DO NOT OVERWRITE');
 await assert.rejects(provisionTest({source,target,issuer,testEnvironment:true}),/EEXIST/);assert.equal(readFileSync(target,'utf8'),'DO NOT OVERWRITE');
 }finally{rmSync(dir,{recursive:true,force:true});}
});test('new test provisioning copies masters and hashes only, seeds TEST ledger, preserves source',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'provision-full-'));try{
 const source=join(dir,'source.db'),src=openDatabase(source);
 for(let n=0;n<3;n++)src.prepare('INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES(?,?,?,?,?,?)').run('p'+n,'Synthetic','Person'+n,'member','M'+n,'private-pin-hash');
 src.prepare('INSERT INTO articles VALUES(?,?,?,?,?,?,?)').run('a','Water','small','drink',150,1,'');
 src.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run('u','board','Board','board','private-password-hash');
 src.prepare('INSERT INTO billing_profiles VALUES(?,?)').run('p0',JSON.stringify({street:'Private source 1',postalCode:'00000',city:'Test'}));
 src.prepare('INSERT INTO payments VALUES(?,?,?,?,?,?)').run('PRODUCTION-PAYMENT','p0','2026-01-01T12:00:00Z',42,'REAL','cash');
 src.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run('secret-session','admin','u','secret-csrf',9999999999,1);
 src.close();const parent=join(dir,'svog-gastro-test');mkdirSync(parent);const target=join(parent,'new.db');
 await provisionTest({source,target,issuer:{name:'Test',street:'Test 1',postalCode:'00000',city:'Test',iban:'TEST'},testEnvironment:true,now:new Date('2026-12-19T12:00:00Z')});
 const dest=openDatabase(target);try{
 assert.equal((dest.prepare('SELECT password_hash FROM users').get() as any).password_hash,'private-password-hash');
 assert.equal((dest.prepare('SELECT count(*) n FROM people').get() as any).n,3);
 assert.equal((dest.prepare('SELECT count(*) n FROM sessions').get() as any).n,0);
 assert.equal(dest.prepare("SELECT id FROM payments WHERE id='PRODUCTION-PAYMENT'").get(),undefined);
 assert.ok((dest.prepare('SELECT count(*) n FROM payments WHERE actor=\'TEST\'').get() as any).n>0);
 const snapshot=JSON.parse((dest.prepare('SELECT snapshot FROM invoices').get() as any).snapshot);assert.equal(snapshot.testEnvironment,true);assert.equal(snapshot.billing.street,'Private source 1');
 assert.deepEqual(JSON.parse((dest.prepare('SELECT summary FROM test_scenarios').get() as any).summary).months,['2026-09','2026-10','2026-11']);
 }finally{dest.close();}
 const check=openDatabase(source);try{assert.equal((check.prepare('SELECT count(*) n FROM payments').get() as any).n,1);assert.equal((check.prepare('SELECT count(*) n FROM invoices').get() as any).n,0);}finally{check.close();}
 }finally{rmSync(dir,{recursive:true,force:true});}
});
