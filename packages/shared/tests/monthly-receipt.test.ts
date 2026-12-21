import { correctBooking } from '../src/domain.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {State} from '../src/domain.ts';
import {account,recordPayment,outstandingMonths,paymentMethod} from '../src/domain.ts';
import {createMonthlyReceipt,receiptDay,validReceiptMonth} from '../src/monthly-receipt.ts';
const state=():State=>({people:[{id:'m1',first:'Anna',last:'Müller',kind:'member'},{id:'m2',first:'Ben',last:'Unbezahlt',kind:'member'},{id:'g1',first:'Cora',last:'Gast',kind:'guest'}],articles:[],bookings:[
 {id:'old',personId:'m1',date:'2026-01-15T12:00:00Z',lines:[{articleId:'a1',name:'Cola',size:'0,33 l',category:'Getränke',price:100,quantity:20}],status:'posted',note:''},
 {id:'current',personId:'m1',date:'2026-02-01T10:00:00Z',lines:[{articleId:'a1',name:'Cola',size:'0,33 l',category:'Getränke',price:100,quantity:3}],status:'posted',note:''},
 {id:'unpaid',personId:'m2',date:'2026-02-15T12:00:00Z',lines:[{articleId:'a2',name:'Kuchen',size:'Stück',category:'Speisen',price:200,quantity:4}],status:'posted',note:''},
 {id:'cancelled',personId:'m1',date:'2026-02-10T12:00:00Z',lines:[{articleId:'a3',name:'Fehleintrag',size:'Stück',category:'Speisen',price:500,quantity:10}],status:'cancelled',note:'Storniert'}
],payments:[{id:'p1',personId:'m1',date:'2026-02-01T00:00:00+01:00',amount:500,actor:'Kasse'},{id:'p2',personId:'m1',date:'2026-02-28T23:59:59+01:00',amount:700,actor:'Vorstand'},{id:'pg',personId:'g1',date:'2026-02-15T12:00:00Z',amount:200,actor:'Kasse'},{id:'outside',personId:'m2',date:'2026-03-01T00:00:00+01:00',amount:100,actor:'Kasse'}]});
test('cash report counts actual monthly payments, including old debts and guests with no current consumption',()=>{const r=createMonthlyReceipt(state(),'2026-02','Testkasse',new Date('2026-03-01T10:00:00Z'));assert.equal(r.totalCash,1400);assert.equal(r.paymentCount,3);assert.equal(r.payers.length,2);assert(!r.payers.some(p=>p.id==='m2'));assert.equal(r.payers.find(p=>p.id==='m1')!.paid,1200);assert.equal(r.payers.find(p=>p.id==='m1')!.consumed,300);assert.equal(r.payers.find(p=>p.id==='g1')!.consumed,0);assert.equal(r.totalConsumption,1100);assert.equal(r.payerConsumption,300);assert.equal(r.bookingCount,2);assert.equal(r.payers.reduce((s,p)=>s+p.paid,0),r.totalCash);assert.equal(r.payments.reduce((s,p)=>s+p.amount,0),r.totalCash);assert.equal(r.categories.reduce((s,p)=>s+p.revenue,0),r.totalConsumption);});
test('cash report uses Berlin month boundaries independent of host timezone',()=>{assert.equal(receiptDay('2026-01-31T23:00:00Z'),'2026-02-01');assert.equal(receiptDay('2026-02-28T23:00:00Z'),'2026-03-01');assert.equal(receiptDay('2026-07-31T22:00:00Z'),'2026-08-01');assert.equal(createMonthlyReceipt(state(),'2026-02','Kasse').totalCash,1400);});
test('no payments means no payer rows even if there is monthly consumption',()=>{const s=state();s.payments=[];const r=createMonthlyReceipt(s,'2026-02','Kasse');assert.equal(r.totalCash,0);assert.deepEqual(r.payers,[]);assert.equal(r.totalConsumption,1100);assert.equal(r.paymentCount,0);});
test('months are validated and leap-year end dates are correct',()=>{assert(!validReceiptMonth('2026-13'));assert(!validReceiptMonth(''));assert.throws(()=>createMonthlyReceipt(state(),'2026-1','Kasse'));assert.equal(createMonthlyReceipt(state(),'2024-02','Kasse').end,'2024-02-29');assert.equal(createMonthlyReceipt(state(),'2026-02','Kasse').end,'2026-02-28');});
test('unassigned or malformed monthly cash is rejected rather than silently omitted',()=>{const s=state();s.payments[0].personId='missing';assert.throws(()=>createMonthlyReceipt(s,'2026-02','Kasse'));s.payments[0].personId='m1';s.payments[0].amount=-100;assert.throws(()=>createMonthlyReceipt(s,'2026-02','Kasse'));});
test('report is a detached snapshot without member numbers or PIN credentials',()=>{const s=state();s.people[0].memberNumber='12340007';const r=createMonthlyReceipt(s,'2026-02','Kasse');s.payments[0].amount=9000;s.people[0].first='Geändert';assert.equal(r.totalCash,1400);assert.equal(r.payers.find(p=>p.id==='m1')!.name,'Anna Müller');assert(!JSON.stringify(r).includes('12340007'));assert(!JSON.stringify(r).includes('pinCredential'));});

test('bank-only and mixed payers are separate from cash, including Berlin month boundaries',()=>{
 const s=state();s.payments.push({id:'bank-mixed',personId:'m1',date:'2026-02-28T22:59:59Z',amount:400,actor:'Kasse',method:'bank'},{id:'bank-only',personId:'m2',date:'2026-01-31T23:00:00Z',amount:500,actor:'Kasse',method:'bank'},{id:'bank-outside',personId:'m2',date:'2026-02-28T23:00:00Z',amount:50,actor:'Kasse',method:'bank'});
 const r=createMonthlyReceipt(s,'2026-02','Kasse');assert.equal(r.totalCash,1400);assert.equal(r.paymentCount,3);assert.equal(r.totalBank,900);assert.equal(r.bankPayments.length,2);assert.equal(r.bankPayers.length,2);assert(!r.payers.some(p=>p.id==='m2'));assert.equal(r.bankPayers.find(p=>p.id==='m2')!.consumed,800);assert.equal(r.bankPayers.find(p=>p.id==='m1')!.paid,400);assert.equal(r.totalConsumption,1100);assert.equal(r.bankPayers.reduce((n,p)=>n+p.paid,0),r.totalBank);
 s.payments=s.payments.filter(p=>p.method==='bank');const only=createMonthlyReceipt(s,'2026-02','Kasse');assert.equal(only.totalCash,0);assert.deepEqual(only.payers,[]);assert.equal(only.totalBank,900);
});
test('bank transfer settles an account and oldest debt without creating cash receipts',()=>{
 const s=state(),before=account(s,'m1').open;recordPayment(s,'m1',before,'Kasse','bank','2026-02-15');assert.equal(account(s,'m1').open,0);assert(Object.values(outstandingMonths(s,'m1')).every(n=>n===0));const r=createMonthlyReceipt(s,'2026-02','Kasse');assert.equal(r.totalCash,1400);assert.equal(r.totalBank,before);assert.equal(paymentMethod(s.payments[0]),'cash');assert.equal(s.payments.at(-1)!.method,'bank');assert.throws(()=>recordPayment(s,'m1',1,'Kasse','bank'));
});
test('invalid methods and incoming dates are rejected before changing the ledger',()=>{
 const s=state(),size=s.payments.length;
 assert.throws(()=>recordPayment(s,'m1',1,'Kasse','other' as any));
 for(const day of ['2026-02-30','bad','2999-01-01'])assert.throws(()=>recordPayment(s,'m1',1,'Kasse','bank',day));
 assert.equal(s.payments.length,size);s.payments[0].method='other' as any;assert.throws(()=>createMonthlyReceipt(s,'2026-02','Kasse'));
});


test('signed correction receipt retains historical revenue and nets current quantities',()=>{
 const original={id:'signed-original',personId:'p',date:'2026-01-10T12:00:00Z',status:'posted' as const,note:'',lines:[{articleId:'a',name:'Wasser',size:'',category:'Drink',price:150,quantity:2}]};
 const state={people:[{id:'p',first:'Test',last:'Person',kind:'member' as const}],articles:[],bookings:[original],payments:[]};
 correctBooking(state,original.id,[1],'Korrektur',new Date('2026-02-10T12:00:00Z'));
 assert.equal(createMonthlyReceipt(state,'2026-01','Kasse').totalConsumption,300);
 const feb=createMonthlyReceipt(state,'2026-02','Kasse');assert.equal(feb.totalConsumption,-150);assert.deepEqual(feb.categories,[{name:'Drink',quantity:-1,revenue:-150}]);
 const cancelled={...state,bookings:[structuredClone(original)]};cancelled.bookings[0].cancelledAt=undefined;correctBooking(cancelled,original.id,null,'Storno',new Date('2026-02-10T12:00:00Z'));assert.equal(createMonthlyReceipt(cancelled,'2026-02','Kasse').totalConsumption,-300);
});

test('monthly receipt totals combine cash and bank once, including invoice-linked transfers',
 /** Prüft die Monatseinnahmen ohne doppelte Anrechnung einer beglichenen Rechnung. */
 () => {
  const data = state();
  data.payments.push({ id: 'bank-receipt', personId: 'm1', date: '2026-02-20T12:00:00Z', amount: 900, actor: 'Kasse', method: 'bank', invoiceId: 'invoice-1' });
  const report = createMonthlyReceipt(data, '2026-02', 'Kasse');
  assert.equal(report.totalCash, 1400);
  assert.equal(report.totalBank, 900);
  assert.equal(report.totalReceived, 2300);
 });

test('monthly receipt totals include bank-only months and are zero without incoming payments',
 /** Prüft Monate ohne Bargeld und Monate mit ausschließlich unbezahltem Verzehr. */
 () => {
  const data = state();
  data.payments = [{ id: 'bank-only', personId: 'm1', date: '2026-02-20T12:00:00Z', amount: 900, actor: 'Kasse', method: 'bank' }];
  assert.equal(createMonthlyReceipt(data, '2026-02', 'Kasse').totalReceived, 900);
  data.payments = [];
  assert.equal(createMonthlyReceipt(data, '2026-02', 'Kasse').totalReceived, 0);
 });

test('combined monthly receipts reject overflow even when each payment method total is safe',
 /** Verhindert eine ungenaue Gesamtsumme aus zwei noch einzeln darstellbaren Zahlungssummen. */
 () => {
  const data = state();
  data.payments = [
   { id: 'large-cash', personId: 'm1', date: '2026-02-20T12:00:00Z', amount: Number.MAX_SAFE_INTEGER, actor: 'Kasse', method: 'cash' },
   { id: 'bank-cent', personId: 'm1', date: '2026-02-20T12:00:00Z', amount: 1, actor: 'Kasse', method: 'bank' },
  ];
  assert.throws(() => createMonthlyReceipt(data, '2026-02', 'Kasse'), /Gesamteinnahmen/);
 });
