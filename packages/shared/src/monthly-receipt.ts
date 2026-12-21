import type { State, Booking } from './domain.js';

export const RECEIPT_TIME_ZONE='Europe/Berlin';
const calendar=new Intl.DateTimeFormat('en',{timeZone:RECEIPT_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
export interface ReceiptPayer { id:string; name:string; kind:'member'|'guest'; consumed:number; paid:number; paymentCount:number; }
export interface ReceiptPayment { id:string; date:string; personId:string; name:string; amount:number; actor:string; method:'cash'|'bank'; }
export interface ReceiptCategory { name:string; quantity:number; revenue:number; }
export interface MonthlyReceipt {
  month:string; monthLabel:string; start:string; end:string; reference:string; createdAt:string; createdBy:string;
  payers:ReceiptPayer[];payments:ReceiptPayment[];categories:ReceiptCategory[];
  bankPayers:ReceiptPayer[];bankPayments:ReceiptPayment[];totalBank:number;totalReceived:number;
  totalCash:number;payerConsumption:number;totalConsumption:number;bookingCount:number;paymentCount:number;
}
export function receiptDay(timestamp:string):string {
  const date=new Date(timestamp);if(!Number.isFinite(date.getTime()))return '';
  const parts=calendar.formatToParts(date),part=(name:string)=>parts.find(p=>p.type===name)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function validReceiptMonth(month:string):boolean{return /^(?:[1-9][0-9]{3})-(?:0[1-9]|1[0-2])$/.test(month);}
function sumBooking(booking:Booking):number {
  return booking.lines.reduce((sum,line)=>{
    if(!Number.isSafeInteger(line.price)||line.price<0||!Number.isSafeInteger(line.quantity)||line.quantity===0||Math.abs(line.quantity)>99||(booking.reversalOf?line.quantity>0:line.quantity<0))throw Error('Eine Verzehrposition enthält einen ungültigen Betrag oder eine ungültige Menge.');
    const result=sum+line.price*line.quantity;if(!Number.isSafeInteger(result))throw Error('Der Verzehrbetrag ist zu groß.');return result;
  },0);
}
/**
 * Erstellt den Monatsbeleg mit getrennten Bar- und Bankeingängen sowie deren Gesamtsumme.
 * @param state - Bestätigter Datenbestand mit wirksamen Zahlungen und historischem Verzehr.
 * @param month - Berichtsmonat im Format YYYY-MM; maßgeblich ist das Zahlungsdatum in Europe/Berlin.
 * @param createdBy - Anzeigename der erstellenden Verwaltungsperson.
 * @param now - Zeitpunkt für den Datenstand des erzeugten Belegs.
 * @returns Getrennte Zahlungstabellen und Summen in ganzen Cent; Rechnungen allein zählen nicht als Einnahme.
 * @throws Error Bei ungültigen Daten, fehlenden Personenbezügen oder nicht sicher darstellbaren Summen.
 */
export function createMonthlyReceipt(state:State,month:string,createdBy:string,now=new Date()):MonthlyReceipt {
  if(!validReceiptMonth(month))throw Error('Bitte einen gültigen Berichtsmonat auswählen.');
  if(state.payments.some(p=>!receiptDay(p.date)))throw Error('Ein Zahlungseingang enthält kein gültiges Zahlungsdatum. Bitte die Zahlung prüfen.');
  const [year,index]=month.split('-').map(Number),lastDay=new Date(Date.UTC(year,index,0)).getUTCDate();
  const people=new Map(state.people.map(p=>[p.id,p])),monthBookings=state.bookings.filter(b=>b.status==='posted'&&receiptDay(b.date).slice(0,7)===month);
  const allPayments=state.payments.filter(p=>receiptDay(p.date).slice(0,7)===month).map(p=>{
    const method=p.method??'cash';
    if(method!=='cash'&&method!=='bank')throw Error('Ein Zahlungseingang enthält eine ungültige Zahlungsart. Bitte die Zahlung prüfen.');
    if(!Number.isSafeInteger(p.amount)||p.amount<=0)throw Error('Ein Zahlungseingang enthält einen ungültigen Betrag. Bitte die Zahlung prüfen.');
    const person=people.get(p.personId);if(!person)throw Error('Ein Zahlungseingang kann keiner Person zugeordnet werden.');
    return {id:p.id,date:p.date,personId:p.personId,name:`${person.first} ${person.last}`,amount:p.amount,actor:p.actor,method};
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const consumption=new Map<string,number>(),categories=new Map<string,ReceiptCategory>();
  let totalConsumption=0;
  for(const booking of monthBookings){const amount=sumBooking(booking);totalConsumption+=amount;consumption.set(booking.personId,(consumption.get(booking.personId)||0)+amount);for(const line of booking.lines){const row=categories.get(line.category)||{name:line.category,quantity:0,revenue:0};row.quantity+=line.quantity;row.revenue+=line.price*line.quantity;categories.set(line.category,row);}}
  const payments=allPayments.filter(p=>p.method==='cash'),bankPayments=allPayments.filter(p=>p.method==='bank');
  const payerMap=new Map<string,ReceiptPayer>();let totalCash=0;
  for(const payment of payments){const person=people.get(payment.personId)!,row=payerMap.get(person.id)||{id:person.id,name:payment.name,kind:person.kind,consumed:consumption.get(person.id)||0,paid:0,paymentCount:0};row.paid+=payment.amount;row.paymentCount++;totalCash+=payment.amount;payerMap.set(person.id,row);}
  if(!Number.isSafeInteger(totalCash)||!Number.isSafeInteger(totalConsumption))throw Error('Die Monatssumme ist zu groß.');
  const payers=[...payerMap.values()].sort((a,b)=>{const pa=people.get(a.id)!,pb=people.get(b.id)!;return pa.last.localeCompare(pb.last,'de')||pa.first.localeCompare(pb.first,'de');});
  const bankMap=new Map<string,ReceiptPayer>();let totalBank=0;
  for(const p of bankPayments){const person=people.get(p.personId)!,row=bankMap.get(p.personId)||{id:p.personId,name:p.name,kind:person.kind,consumed:consumption.get(p.personId)||0,paid:0,paymentCount:0};row.paid+=p.amount;row.paymentCount++;totalBank+=p.amount;bankMap.set(p.personId,row);}
  if(!Number.isSafeInteger(totalBank))throw Error('Die Überweisungssumme ist zu groß.');
  const totalReceived = totalCash + totalBank;
  if (!Number.isSafeInteger(totalReceived)) throw Error('Die Gesamteinnahmen sind zu groß.');
  const bankPayers=[...bankMap.values()].sort((a,b)=>{const pa=people.get(a.id)!,pb=people.get(b.id)!;return pa.last.localeCompare(pb.last,'de')||pa.first.localeCompare(pb.first,'de');});
  return {month,monthLabel:new Date(`${month}-01T12:00:00Z`).toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:RECEIPT_TIME_ZONE}),start:`${month}-01`,end:`${month}-${lastDay}`,reference:`GASTRO-${month}`,createdAt:now.toISOString(),createdBy,payers,payments,bankPayers,bankPayments,totalBank,totalReceived,categories:[...categories.values()].sort((a,b)=>b.revenue-a.revenue),totalCash,payerConsumption:payers.reduce((s,p)=>s+p.consumed,0),totalConsumption,bookingCount:monthBookings.length,paymentCount:payments.length};
}
