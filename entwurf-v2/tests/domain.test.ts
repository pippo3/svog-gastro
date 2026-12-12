import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed, account, outstandingMonths, recordPayment, recordBooking, correctBooking, bookingSum } from '../src/app/domain.ts';
test('seed has consistent accounting, paid and partial accounts, multi-month data',()=>{
 const s=seed();assert.equal(s.people.filter(p=>p.kind==='member').length,25);assert.equal(s.people.filter(p=>p.kind==='guest').length,6);assert(s.articles.length>=15);assert(new Set(s.bookings.map(b=>b.date.slice(0,7))).size>=6);
 const rows=s.people.map(p=>account(s,p.id));assert(rows.some(a=>a.open===0));assert(rows.some(a=>a.payments>0&&a.open>0));assert(rows.every(a=>a.open>=0));
 assert.equal(rows.reduce((n,a)=>n+a.spent,0),s.bookings.filter(b=>b.status==='posted').reduce((n,b)=>n+bookingSum(b),0));
 for(const p of s.people)assert.equal(Object.values(outstandingMonths(s,p.id)).reduce((n,v)=>n+v,0),account(s,p.id).open);
});
test('partial and full payments reduce debt exactly; overpayment rejected',()=>{const s=seed(),id='p1',before=account(s,id).open;recordPayment(s,id,100,'test');assert.equal(account(s,id).open,before-100);recordPayment(s,id,before-100,'test');assert.equal(account(s,id).open,0);assert.throws(()=>recordPayment(s,id,1,'test'));assert.throws(()=>recordPayment(s,id,-1,'test'));});
test('price changes preserve historical prices; duplicate correction rejected',()=>{const s=seed(),b=recordBooking(s,'p1',{'a3':2});s.articles.find(a=>a.id==='a3')!.price=300;assert.equal(bookingSum(b),300);const before=account(s,'p1').open;correctBooking(s,b.id,[1],'Menge berichtigt');assert.equal(account(s,'p1').open,before-150);assert.equal(s.bookings.at(-1)!.lines[0].price,150);assert.equal(s.bookings.at(-1)!.replaces,b.id);assert.throws(()=>correctBooking(s,b.id,null,'nochmal'));});
test('inactive articles and invalid quantities rejected, zero quantity correction cancels',()=>{const s=seed();s.articles[0].active=false;assert.throws(()=>recordBooking(s,'p1',{'a1':1}));assert.throws(()=>recordBooking(s,'p1',{'a3':1.5}));assert.throws(()=>recordBooking(s,'p1',{}));const b=recordBooking(s,'p1',{'a3':1});const before=account(s,'p1').open;correctBooking(s,b.id,[0],'Versehentlich eingetragen');assert.equal(account(s,'p1').open,before-150);assert.equal(b.status,'cancelled');});
test('cancellation cannot silently create a prepaid credit',()=>{const s=seed();const b=recordBooking(s,'p2',{'a3':1});recordPayment(s,'p2',150,'test');assert.throws(()=>correctBooking(s,b.id,null,'bereits bezahlt'));assert.equal(b.status,'posted');});
test('account summary does not overwrite person surname',()=>{const s=seed(),p=s.people[0],row={...p,...account(s,p.id)};assert.equal(row.last,'Weber');assert(row.lastBooking.includes('T'));});
