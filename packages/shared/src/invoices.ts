import type { State } from './domain.js';
import { berlinDay } from './time.js';
export interface BillingProfile {street:string;postalCode:string;city:string;country?:string;email?:string}
export interface InvoiceLine {bookingId:string;position:number;date:string;name:string;size:string;quantity:number;unitPrice:number;originalGross:number;paidBeforeIssue:number;amount:number}
export interface InvoiceSummary {id:string;number:string;personId:string;month:string;issuedAt:string;dueOn:string;total:number;open:number;status:'issued'|'paid'|'cancelled';cancelReason?:string}
export interface InvoicePreview {previewToken?:string;personId:string;personName:string;month:string;issuedAt:string;dueOn:string;billing:BillingProfile|null;lines:InvoiceLine[];originalGross:number;paidBeforeIssue:number;total:number;previousInvoices:InvoiceSummary[]}
export interface InvoiceDetail extends InvoiceSummary {snapshot:InvoicePreview}
export interface InvoiceClaim {id:string;personId:string;cancelled:boolean;lines:{bookingId:string;position:number;amount:number}[]}
/** Allocate effective payments to historical booking lines; explicit invoice references have priority. */
export function unpaidLines(state:State,personId:string,claims:InvoiceClaim[]=[]) {
 const rows=state.bookings.filter(b=>b.personId===personId&&b.status==='posted'&&!b.reversalOf&&!b.cancelledAt).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).flatMap(b=>b.lines.map((l,position)=>({bookingId:b.id,position,date:b.date,name:l.name,size:l.size,quantity:l.quantity,unitPrice:l.price,originalGross:l.price*l.quantity,paidBeforeIssue:0,amount:l.price*l.quantity})));
 const remaining=rows.map(r=>r.amount);
 const effective=claims.filter(c=>c.personId===personId&&!c.cancelled);
 const settle=(amount:number,indices:number[])=>{for(const i of indices){const used=Math.min(amount,remaining[i]);remaining[i]-=used;amount-=used;if(!amount)break;}return amount;};
 const all=rows.map((_,i)=>i);
 for(const p of [...state.payments].filter(p=>p.personId===personId).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))){
  const claim=effective.find(c=>c.id===p.invoiceId);
  let amount=p.amount;
  if(claim)amount=settle(amount,all.filter(i=>claim.lines.some(l=>l.bookingId===rows[i].bookingId&&l.position===rows[i].position)));
  settle(amount,all);
 }
 return rows.map((r,i)=>({...r,paidBeforeIssue:r.originalGross-remaining[i],amount:remaining[i]}));
}
export function invoiceEligibleLines(state:State,personId:string,month:string,claims:InvoiceClaim[]=[]) {
 if(!/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(month))throw Error('Ungültiger Rechnungsmonat.');
 return unpaidLines(state,personId,claims).filter(r=>r.amount>0&&berlinDay(r.date).slice(0,7)<=month&&!claims.some(c=>!c.cancelled&&c.lines.some(l=>l.bookingId===r.bookingId&&l.position===r.position)));
}
