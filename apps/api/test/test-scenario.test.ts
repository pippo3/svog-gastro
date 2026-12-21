import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase,repository} from '../src/db/database.js';
import {seedTestScenario} from '../src/test-scenario.js';
import {createInvoiceService} from '../src/invoices.js';
import {account} from '@svog/shared';
const issuer={name:'Testverein',street:'Testweg 1',postalCode:'00000',city:'Testort',iban:'DE000'};
test('test scenario retains three completed months, invoice archive and distinct balances',async()=>{
 const db=openDatabase(':memory:');
 try {
  for(let i=1;i<=3;i++) db.prepare('INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES(?,?,?,?,?,?)').run('p'+i,'Test',String(i),'member',null,null);
  db.prepare("INSERT INTO articles VALUES('a','Testartikel','','Test',100,1,'')").run();
  await assert.rejects(seedTestScenario(db,{issuer,testEnvironment:false}));
  assert.equal(repository(db).state().bookings.length,0);
  const result=await seedTestScenario(db,{issuer,testEnvironment:true,now:new Date('2026-12-19T12:00:00Z')});
  assert.deepEqual(result.months,['2026-09','2026-10','2026-11']);
  const state=repository(db).state(), svc=createInvoiceService(db,{issuer});
  assert.equal(state.bookings.length,9);
  assert.equal(svc.list().length,1);
  assert.equal(svc.list()[0].open,300);
  assert.ok(svc.pdf(result.invoiceId).subarray(0,4).toString()==='%PDF');
  assert.equal(svc.preview('p1','2026-11').total,800);
  assert.equal(svc.preview('p1','2026-11').previousInvoices[0].open,300);
  assert.equal(account(state,'p2').open,800);
  assert.equal(account(state,'p3').open,0);
  await assert.rejects(seedTestScenario(db,{issuer,testEnvironment:true}));
  assert.equal(repository(db).state().bookings.length,9);
 } finally {db.close();}
});
