import type { PinCredential } from './pin';
export interface Person { id: string; first: string; last: string; kind: 'member' | 'guest'; memberNumber?: string; pinCredential?: PinCredential; }
export interface Article { id: string; name: string; size: string; category: string; price: number; active: boolean; art: string; }
export interface Line { articleId: string; name: string; size: string; price: number; quantity: number; category: string; }
export interface Booking { id: string; personId: string; date: string; lines: Line[]; status: 'posted' | 'cancelled'; note: string; replaces?: string; cancelledAt?: string; }
export type PaymentMethod = 'cash' | 'bank';
export interface Payment { id: string; personId: string; date: string; amount: number; actor: string; method?: PaymentMethod; }
// Existing demo payments without a method were recorded as cash.
export const paymentMethod = (p: Payment): PaymentMethod => p.method ?? 'cash';
export const paymentLabel = (p: Payment): string => paymentMethod(p)==='bank'?'Banküberweisung':'Barzahlung';
export interface State { people: Person[]; articles: Article[]; bookings: Booking[]; payments: Payment[]; }
export const cents = (n: number) => Number.isInteger(n) && n > 0;
export const fullName = (p: Person) => `${p.first} ${p.last}`;
export const bookingSum = (b: Booking) => b.lines.reduce((s, l) => s + l.price * l.quantity, 0);
export function account(s: State, id: string) {
  const bookings = s.bookings.filter(b => b.personId === id && b.status === 'posted');
  const spent = bookings.reduce((n, b) => n + bookingSum(b), 0);
  const payments = s.payments.filter(p => p.personId === id).reduce((n, p) => n + p.amount, 0);
  return { spent, payments, open: spent - payments, lastBooking: bookings.map(b => b.date).sort().at(-1) || '' };
}
export function outstandingMonths(s: State, id: string) {
  let paid = account(s, id).payments;
  const months: Record<string, number> = {};
  s.bookings.filter(b => b.personId === id && b.status === 'posted').sort((a,b) => a.date.localeCompare(b.date)).forEach(b => {
    const sum = bookingSum(b); const used = Math.min(sum, paid); paid -= used;
    months[b.date.slice(0,7)] = (months[b.date.slice(0,7)] || 0) + sum - used;
  });
  return months;
}
export function accountMonths(s: State, id: string) {
  const remaining=outstandingMonths(s,id), spent:Record<string,number>={};
  for(const b of s.bookings.filter(b=>b.personId===id&&b.status==='posted')) {
    const month=b.date.slice(0,7);spent[month]=(spent[month]||0)+bookingSum(b);
  }
  return Object.entries(spent).map(([month,total])=>({month,spent:total,allocated:total-(remaining[month]||0),open:remaining[month]||0})).sort((a,b)=>b.month.localeCompare(a.month));
}
export function recordPayment(s: State, personId: string, amount: number, actor: string, method: PaymentMethod = 'cash', receivedOn?: string) {
  if (method !== 'cash' && method !== 'bank') throw Error('Bitte eine gültige Zahlungsart auswählen.');
  const now=new Date(),today=now.toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
  if(receivedOn && (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)||!Number.isFinite(Date.parse(receivedOn))||new Date(receivedOn).toISOString().slice(0,10)!==receivedOn||receivedOn>today))throw Error('Bitte ein gültiges Eingangsdatum bis einschließlich heute auswählen.');
  if (!s.people.some(p => p.id === personId)) throw Error('Person nicht gefunden.');
  if (!cents(amount) || amount > account(s, personId).open) throw Error('Der Betrag muss größer als null sein und darf den offenen Betrag nicht übersteigen.');
  // Historic entries use noon UTC to keep the selected calendar day in Berlin, also during DST.
  const date=receivedOn&&receivedOn!==today?receivedOn+'T12:00:00.000Z':now.toISOString();
  s.payments.push({ id: crypto.randomUUID(), personId, amount, actor, method, date });
}
export function recordBooking(s: State, personId: string, cart: Record<string, number>) {
  if (!s.people.some(p => p.id === personId)) throw Error('Bitte eine Person auswählen.');
  const lines: Line[] = Object.entries(cart).filter(([,q]) => q > 0).map(([id,quantity]) => {
    const a = s.articles.find(a => a.id === id);
    if (!a?.active || !Number.isInteger(quantity) || quantity > 99) throw Error('Ein Artikel ist nicht verfügbar oder die Menge ist ungültig.');
    return { articleId: id, name: a.name, size: a.size, price: a.price, quantity, category: a.category };
  });
  if (!lines.length) throw Error('Bitte mindestens einen Artikel auswählen.');
  const b: Booking = { id: crypto.randomUUID(), personId, date: new Date().toISOString(), lines, status: 'posted', note: '' };
  s.bookings.push(b); return b;
}
export function correctBooking(s: State, id: string, quantities: number[] | null, note: string) {
  const b = s.bookings.find(b => b.id === id);
  if (!b || b.status !== 'posted') throw Error('Diese Buchung wurde bereits korrigiert oder storniert.');
  if (!note.trim()) throw Error('Bitte einen Grund angeben.');
  const lines = quantities === null ? [] : b.lines.map((l,i) => ({...l, quantity: quantities[i]})).filter(l => l.quantity > 0);
  if (quantities && quantities.some(q => !Number.isInteger(q) || q < 0 || q > 99)) throw Error('Mengen müssen zwischen 0 und 99 liegen.');
  const next = lines.reduce((s,l) => s+l.quantity*l.price,0);
  if (account(s,b.personId).open - bookingSum(b) + next < 0) throw Error('Diese Änderung würde ein Guthaben erzeugen. Die zugehörige Zahlung muss zuerst geklärt werden.');
  b.status = 'cancelled'; b.note = note.trim(); b.cancelledAt = new Date().toISOString();
  if (lines.length) s.bookings.push({ id: crypto.randomUUID(), personId: b.personId, date: new Date().toISOString(), lines, status:'posted', replaces:b.id, note:note.trim() });
}
export function seed(): State {
  const names = [['Thomas','Weber'],['Sabine','Fischer'],['Michael','Becker'],['Petra','Schmidt'],['Christian','Hoffmann'],['Andrea','Wagner'],['Frank','Müller'],['Julia','Braun'],['Martin','Koch'],['Claudia','Neumann'],['Stefan','Richter'],['Karin','Wolf'],['Andreas','Schulz'],['Monika','Keller'],['Jürgen','Hartmann'],['Birgit','Lange'],['Peter','Schäfer'],['Susanne','König'],['Matthias','Krüger'],['Heike','Schwarz'],['Uwe','Zimmermann'],['Anja','Schmitt'],['Dirk','Werner'],['Nicole','Ludwig'],['Ralf','Böhm'],['Lena','Bergmann'],['Jonas','Vogel'],['Marie','Sommer'],['Felix','Winter'],['Laura','Franke'],['Ben','Wolff']];
  const articles: Article[] = [
    ['Kaffee','Tasse','Heißgetränke',100,'coffee'],['Tee','Tasse','Heißgetränke',100,'tea'],['Cola','0,33 l','Alkoholfrei',150,'cola'],['Fanta','0,33 l','Alkoholfrei',150,'orange'],['Sprite','0,33 l','Alkoholfrei',150,'lemon'],['Mineralwasser','0,5 l','Alkoholfrei',100,'water'],['Apfelschorle','0,5 l','Alkoholfrei',180,'apple'],['Flaschenbier','0,33 l','Bier',150,'beer'],['Radler','0,33 l','Bier',150,'radler'],['Alkoholfreies Bier','0,33 l','Bier',150,'zero'],['Hefeweizen','0,5 l','Bier',250,'wheat'],['Glühwein','Becher','Sonstiges',200,'wine'],['Kuchen','Stück','Speisen',120,'cake'],['Belegtes Brötchen','Ganz','Speisen',180,'sandwich'],['Belegtes Brötchen','Halb','Speisen',120,'half'],['Brezel','Stück','Speisen',150,'pretzel'],['Schokoriegel','Stück','Speisen',100,'chocolate']
  ].map((a,i)=>({id:`a${i+1}`,name:a[0] as string,size:a[1] as string,category:a[2] as string,price:a[3] as number,art:a[4] as string,active:true}));
  const s: State = {people:names.map(([first,last],i)=>({id:`p${i+1}`,first,last,kind:i<25?'member':'guest',...(i<25?{memberNumber:String(41001000+i)}:{})})),articles,bookings:[],payments:[]};
  const now = new Date(); const year=now.getFullYear(), month=now.getMonth();
  for(let m=5;m>=0;m--) for(let i=0;i<names.length;i++) for(let visit=0;visit<3;visit++) {
    const day=m===0?Math.min(now.getDate(),1+visit*4):4+visit*8;
    let a=articles[(i*3+visit*2+m)%articles.length];
    if(a.art==='zero' && i%5!==0) a=articles[2];
    const b: Booking={id:`b${m}-${i}-${visit}`,personId:`p${i+1}`,date:new Date(year,month-m,day,14,visit*12).toISOString(),lines:[{articleId:a.id,name:a.name,size:a.size,price:a.price,quantity:1+(i+visit)%3,category:a.category}],status:'posted',note:''};
    s.bookings.push(b);
  }
  // An auditable historical correction: original is retained, replacement uses original price.
  const original=s.bookings[5]; original.status='cancelled';original.note='Menge von 3 auf 1 berichtigt';original.cancelledAt=original.date;
  s.bookings.push({...original,id:'b-correction',status:'posted',replaces:original.id,lines:original.lines.map(l=>({...l,quantity:1}))});
  for(let i=0;i<names.length;i++) {
    const personId=`p${i+1}`,spent=account(s,personId).spent;
    const amount=i%4===0?0:i%4===1?spent:Math.floor(spent*(i%4===2?0.65:0.85));
    if(amount)s.payments.push({id:`pay${i}`,personId,amount,date:new Date(year,month,Math.min(now.getDate(),8),18).toISOString(),actor:'Demo-Kassiererin',method:i%5===1?'bank':'cash'});
  }
  return s;
}
