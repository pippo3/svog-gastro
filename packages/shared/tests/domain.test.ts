import { seed } from './fixtures.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { account, accountMonths, outstandingMonths, recordPayment, recordBooking, correctBooking, bookingSum } from '../src/domain.ts';
test('seed has consistent accounting, paid and partial accounts, multi-month data',()=>{
 const s=seed();assert.equal(s.people.filter(p=>p.kind==='member').length,25);assert.equal(s.people.filter(p=>p.kind==='guest').length,6);assert(s.articles.length>=15);assert(new Set(s.bookings.map(b=>b.date.slice(0,7))).size>=6);
 const rows=s.people.map(p=>account(s,p.id));assert(rows.some(a=>a.open===0));assert(rows.some(a=>a.payments>0&&a.open>0));assert(rows.every(a=>a.open>=0));
 assert.equal(rows.reduce((n,a)=>n+a.spent,0),s.bookings.filter(b=>b.status==='posted').reduce((n,b)=>n+bookingSum(b),0));
 for(const p of s.people)assert.equal(Object.values(outstandingMonths(s,p.id)).reduce((n,v)=>n+v,0),account(s,p.id).open);
});
test('partial and full payments reduce debt exactly; overpayment rejected',()=>{const s=seed(),id='p1',before=account(s,id).open;recordPayment(s,id,100,'test');assert.equal(account(s,id).open,before-100);recordPayment(s,id,before-100,'test');assert.equal(account(s,id).open,0);assert.throws(()=>recordPayment(s,id,1,'test'));assert.throws(()=>recordPayment(s,id,-1,'test'));});
test('price changes preserve historical prices; duplicate correction rejected',()=>{const s=seed(),b=recordBooking(s,'p1',{'a3':2});s.articles.find(a=>a.id==='a3')!.price=300;assert.equal(bookingSum(b),300);const before=account(s,'p1').open;correctBooking(s,b.id,[1],'Menge berichtigt');assert.equal(account(s,'p1').open,before-150);assert.equal(s.bookings.at(-1)!.lines[0].price,150);assert.equal(s.bookings.at(-1)!.replaces,b.id);assert.throws(()=>correctBooking(s,b.id,null,'nochmal'));});
test('inactive articles and invalid quantities rejected, zero quantity correction cancels',()=>{const s=seed();s.articles[0].active=false;assert.throws(()=>recordBooking(s,'p1',{'a1':1}));assert.throws(()=>recordBooking(s,'p1',{'a3':1.5}));assert.throws(()=>recordBooking(s,'p1',{}));const b=recordBooking(s,'p1',{'a3':1});const before=account(s,'p1').open;correctBooking(s,b.id,[0],'Versehentlich eingetragen');assert.equal(account(s,'p1').open,before-150);assert.equal(b.status,'posted');assert.ok(b.cancelledAt);assert.equal(s.bookings.at(-1)!.reversalOf,b.id);});
test('cancellation cannot silently create a prepaid credit',()=>{const s=seed();const b=recordBooking(s,'p2',{'a3':1});recordPayment(s,'p2',150,'test');assert.throws(()=>correctBooking(s,b.id,null,'bereits bezahlt'));assert.equal(b.status,'posted');});
test('account summary does not overwrite person surname',()=>{const s=seed(),p=s.people[0],row={...p,...account(s,p.id)};assert.equal(row.last,'Weber');assert(row.lastBooking.includes('T'));});
test('public monthly overview allocates later payments to oldest debts',()=>{
 const s=seed();s.bookings=s.bookings.filter(b=>b.personId!=='p1');s.payments=s.payments.filter(p=>p.personId!=='p1');
 const january=recordBooking(s,'p1',{'a3':2});january.date='2026-01-10T12:00:00.000Z';
 const february=recordBooking(s,'p1',{'a1':5});february.date='2026-02-10T12:00:00.000Z';
 recordPayment(s,'p1',450,'test');s.payments.at(-1)!.date='2026-03-10T12:00:00.000Z';
 assert.deepEqual(accountMonths(s,'p1'),[{month:'2026-02',spent:500,allocated:150,open:350},{month:'2026-01',spent:300,allocated:300,open:0}]);
 assert.equal(accountMonths(s,'p1').reduce((n,m)=>n+m.open,0),account(s,'p1').open);
});
test('public overview handles a new guest without bookings and excluded cancellations',()=>{
 const s=seed();s.people.push({id:'new-guest',first:'Test',last:'Gast',kind:'guest'});assert.deepEqual(accountMonths(s,'new-guest'),[]);assert.equal(account(s,'new-guest').open,0);
 const b=recordBooking(s,'new-guest',{'a3':2});correctBooking(s,b.id,null,'Fehleingabe');assert.deepEqual(accountMonths(s,'new-guest'),[]);assert.equal(account(s,'new-guest').spent,0);
});


test('correction preserves January revenue and posts signed February differences with FIFO settlement',()=>{
 const s=seed();s.bookings=[];s.payments=[];
 const original=recordBooking(s,'p1',{'a3':2});original.date='2026-01-10T12:00:00.000Z';
 const {reversal,replacement}=correctBooking(s,original.id,[1],'Menge korrigiert',new Date('2026-02-10T12:00:00Z'));
 assert.equal(original.status,'posted');assert.equal(original.date,'2026-01-10T12:00:00.000Z');assert.equal(original.note,'');assert.equal(bookingSum(original),300);
 assert.equal(reversal.reversalOf,original.id);assert.equal(bookingSum(reversal),-300);assert.equal(bookingSum(replacement!),150);assert.equal(account(s,'p1').spent,150);
 assert.deepEqual(accountMonths(s,'p1'),[{month:'2026-02',spent:-150,allocated:0,open:0},{month:'2026-01',spent:300,allocated:150,open:150}]);
 assert.throws(()=>correctBooking(s,original.id,null,'nochmal'));assert.throws(()=>correctBooking(s,reversal.id,null,'Gegenbuchung'));
 recordPayment(s,'p1',150,'Kasse');assert.equal(account(s,'p1').open,0);assert.throws(()=>correctBooking(s,replacement!.id,null,'bereits bezahlt'));
});
test('full later cancellation retains original positive turnover and negative current turnover',()=>{
 const s=seed();s.bookings=[];s.payments=[];const original=recordBooking(s,'p1',{'a3':2});original.date='2026-01-10T12:00:00Z';
 correctBooking(s,original.id,null,'Fehleingabe',new Date('2026-02-10T12:00:00Z'));
 assert.equal(account(s,'p1').spent,0);assert.deepEqual(outstandingMonths(s,'p1'),{'2026-01':0,'2026-02':0});
 assert.deepEqual(accountMonths(s,'p1'),[{month:'2026-02',spent:-300,allocated:0,open:0},{month:'2026-01',spent:300,allocated:300,open:0}]);
});
