import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invoiceEligibleLines,unpaidLines,type InvoiceClaim} from '../src/invoices.ts';
import type {State} from '../src/domain.ts';
const state=():State=>({people:[],articles:[],bookings:['2026-10-10','2026-11-10','2026-12-10'].map((day,i)=>({id:'b'+i,personId:'p',date:day+'T12:00:00Z',status:'posted',note:'',lines:[{articleId:'a',name:'Wasser',size:'',price:100,quantity:2,category:'Getränke'}]})),payments:[]});
test('November excludes December while deducting December receipts from oldest debt',()=>{
 const s=state();s.payments.push({id:'p1',personId:'p',date:'2026-12-12T12:00:00Z',amount:250,actor:'admin',method:'bank'});
 const lines=invoiceEligibleLines(s,'p','2026-11');assert.equal(lines.length,1);assert.equal(lines[0].bookingId,'b1');assert.equal(lines[0].amount,150);
});
test('issued claims excluded, cancellation releases the unpaid booking line',()=>{
 const s=state(),claim:InvoiceClaim={id:'i',personId:'p',cancelled:false,lines:[{bookingId:'b0',position:0,amount:200}]};
 assert.deepEqual(invoiceEligibleLines(s,'p','2026-11',[claim]).map(l=>l.bookingId),['b1']);
 claim.cancelled=true;assert.equal(invoiceEligibleLines(s,'p','2026-11',[claim]).length,2);
});
test('explicit invoice payment settles its newer debt before oldest legacy debt',()=>{
 const s=state(),claim:InvoiceClaim={id:'i',personId:'p',cancelled:false,lines:[{bookingId:'b1',position:0,amount:200}]};
 s.payments.push({id:'p1',personId:'p',date:'2026-12-12T12:00:00Z',amount:150,actor:'admin',invoiceId:'i'});
 assert.deepEqual(unpaidLines(s,'p',[claim]).map(l=>l.amount),[200,50,200]);
});
test('partial line preserves booked gross, original unit price and explicit deduction',()=>{
 const s=state();s.payments.push({id:'p1',personId:'p',date:'2026-12-12T12:00:00Z',amount:150,actor:'admin'});
 const line=invoiceEligibleLines(s,'p','2026-10')[0];assert.equal(line.quantity,2);assert.equal(line.unitPrice,100);assert.equal(line.originalGross,200);assert.equal(line.paidBeforeIssue,150);assert.equal(line.amount,50);
});
test('partially claimed line remains entirely reserved until cancelled and later receipts reduce its remainder',()=>{
 const s=state(),claim:InvoiceClaim={id:'i',personId:'p',cancelled:false,lines:[{bookingId:'b0',position:0,amount:50}]};
 s.payments.push({id:'p1',personId:'p',date:'2026-10-12T12:00:00Z',amount:150,actor:'admin'});
 s.payments.push({id:'p2',personId:'p',date:'2026-12-12T12:00:00Z',amount:25,actor:'admin',invoiceId:'i'});
 assert.equal(unpaidLines(s,'p',[claim])[0].amount,25);assert.equal(invoiceEligibleLines(s,'p','2026-10',[claim]).length,0);
 claim.cancelled=true;assert.equal(invoiceEligibleLines(s,'p','2026-10',[claim])[0].amount,25);
});
