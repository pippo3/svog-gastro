import { berlinDay } from './time.js';
import { unpaidLines, type InvoiceClaim } from './invoices.js';
export interface Person { id: string; first: string; last: string; kind: 'member' | 'guest'; memberNumber?: string; hasPin?: boolean; deleted?: boolean; }
export interface Article { id: string; name: string; size: string; category: string; price: number; active: boolean; art: string; }
export interface Line { articleId: string; name: string; size: string; price: number; quantity: number; category: string; }
export interface Booking { id: string; personId: string; date: string; lines: Line[]; status: 'posted' | 'cancelled'; note: string; replaces?: string; reversalOf?: string; cancelledAt?: string; }
export type PaymentMethod = 'cash' | 'bank';
export interface Payment { id: string; personId: string; date: string; amount: number; actor: string; method?: PaymentMethod; invoiceId?: string; }
// Existing demo payments without a method were recorded as cash.
export const paymentMethod = (p: Payment): PaymentMethod => p.method ?? 'cash';
export const paymentLabel = (p: Payment): string => paymentMethod(p)==='bank'?'Banküberweisung':'Barzahlung';
export interface State { people: Person[]; articles: Article[]; bookings: Booking[]; payments: Payment[]; invoiceClaims?: InvoiceClaim[]; }
export const cents = (n: number) => Number.isSafeInteger(n) && n > 0;
export const fullName = (p: Person) => `${p.first} ${p.last}`;
export const bookingSum = (b: Booking) => b.lines.reduce((s, l) => s + l.price * l.quantity, 0);
export function account(s: State, id: string) {
  const bookings = s.bookings.filter(b => b.personId === id && b.status === 'posted');
  const spent = bookings.reduce((n, b) => n + bookingSum(b), 0);
  const payments = s.payments.filter(p => p.personId === id).reduce((n, p) => n + p.amount, 0);
  return { spent, payments, open: spent - payments, lastBooking: bookings.map(b => b.date).sort().at(-1) || '' };
}
function monthlyConsumption(s:State,id:string):Record<string,number> {
 const months:Record<string,number>={};
 for(const booking of s.bookings.filter(b=>b.personId===id&&b.status==='posted')) {
  const month=berlinDay(booking.date).slice(0,7);months[month]=(months[month]??0)+bookingSum(booking);
 }
 return months;
}
export function outstandingMonths(s: State, id: string) {
 if(s.invoiceClaims?.length){const result:Record<string,number>={};for(const line of unpaidLines(s,id,s.invoiceClaims)){const month=berlinDay(line.date).slice(0,7);result[month]=(result[month]??0)+line.amount;}return result;}
 const months=monthlyConsumption(s,id);
 let credit=account(s,id).payments+Object.values(months).reduce((sum,value)=>sum+Math.max(0,-value),0);
 const result:Record<string,number>={};
 for(const month of Object.keys(months).sort()){
  const debt=Math.max(0,months[month]),used=Math.min(debt,credit);credit-=used;result[month]=debt-used;
 }
 return result;
}
export function accountMonths(s: State, id: string) {
 const remaining=outstandingMonths(s,id),spent=monthlyConsumption(s,id);
 return Object.entries(spent).filter(([,total])=>total!==0).map(([month,total])=>({month,spent:total,allocated:Math.max(total,0)-(remaining[month]??0),open:remaining[month]??0})).sort((a,b)=>b.month.localeCompare(a.month));
}
export function recordPayment(s: State, personId: string, amount: number, actor: string, method: PaymentMethod = 'cash', receivedOn?: string) {
  if (method !== 'cash' && method !== 'bank') throw Error('Bitte eine gültige Zahlungsart auswählen.');
  const now=new Date(),today=now.toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
  if(receivedOn && (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)||!Number.isFinite(Date.parse(receivedOn))||new Date(receivedOn).toISOString().slice(0,10)!==receivedOn||receivedOn>today))throw Error('Bitte ein gültiges Eingangsdatum bis einschließlich heute auswählen.');
  if (!s.people.some(p => p.id === personId && !p.deleted)) throw Error('Person nicht gefunden.');
  if (!cents(amount) || amount > account(s, personId).open) throw Error('Der Betrag muss größer als null sein und darf den offenen Betrag nicht übersteigen.');
  // Historic entries use noon UTC to keep the selected calendar day in Berlin, also during DST.
  const date=receivedOn&&receivedOn!==today?receivedOn+'T12:00:00.000Z':now.toISOString();
  s.payments.push({ id: crypto.randomUUID(), personId, amount, actor, method, date });
}
export function recordBooking(s: State, personId: string, cart: Record<string, number>) {
  if (!s.people.some(p => p.id === personId && !p.deleted)) throw Error('Bitte eine Person auswählen.');
  const lines: Line[] = Object.entries(cart).filter(([,q]) => q > 0).map(([id,quantity]) => {
    const a = s.articles.find(a => a.id === id);
    if (!a?.active || !Number.isInteger(quantity) || quantity > 99) throw Error('Ein Artikel ist nicht verfügbar oder die Menge ist ungültig.');
    return { articleId: id, name: a.name, size: a.size, price: a.price, quantity, category: a.category };
  });
  if (!lines.length) throw Error('Bitte mindestens einen Artikel auswählen.');
  const b: Booking = { id: crypto.randomUUID(), personId, date: new Date().toISOString(), lines, status: 'posted', note: '' };
  s.bookings.push(b); return b;
}
export function correctBooking(s: State, id: string, quantities: number[] | null, note: string, at=new Date()) {
 const original=s.bookings.find(b=>b.id===id);
 if(!original||original.status!=='posted'||original.cancelledAt||original.reversalOf)throw Error('Diese Buchung wurde bereits korrigiert oder storniert.');
 if(s.people.find(p=>p.id===original.personId)?.deleted)throw Error('Für gelöschte Personen sind keine neuen Korrekturen möglich.');
 if(!note.trim())throw Error('Bitte einen Grund angeben.');
 if(quantities!==null&&(quantities.length!==original.lines.length||quantities.some(q=>!Number.isInteger(q)||q<0||q>99)))throw Error('Bitte alle Korrekturmengen zwischen 0 und 99 angeben.');
 const lines=quantities===null?[]:original.lines.map((line,i)=>({...line,quantity:quantities[i]})).filter(line=>line.quantity>0);
 const next=lines.reduce((sum,line)=>sum+line.price*line.quantity,0);
 if(account(s,original.personId).open-bookingSum(original)+next<0)throw Error('Diese Aenderung wuerde ein Guthaben erzeugen. Zuerst die Zahlung klaeren.');
 const date=at.toISOString(),reason=note.trim();
 const reversal:Booking={id:crypto.randomUUID(),personId:original.personId,date,status:'posted',note:reason,reversalOf:original.id,lines:original.lines.map(line=>({...line,quantity:-line.quantity}))};
 const replacement:Booking|null=lines.length?{id:crypto.randomUUID(),personId:original.personId,date,status:'posted',note:reason,replaces:original.id,lines}:null;
 original.cancelledAt=date;
 s.bookings.push(reversal);if(replacement)s.bookings.push(replacement);
 return {reversal,replacement};
}
