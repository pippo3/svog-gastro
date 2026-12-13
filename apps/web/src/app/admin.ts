import { Component, computed, effect, inject, input, output, signal, HostListener, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { DialogModule } from 'primeng/dialog';
import { ChartModule } from 'primeng/chart';
import { AppStore, requestId } from './app-store.service';
import type { AdminUser } from '@svog/shared';
interface AuditEvent {id:string;at:string;actor:string;action:string;entityId:string;reason?:string;}
import { Person, Article, Booking, fullName, bookingSum, account, outstandingMonths, PaymentMethod, paymentMethod, paymentLabel } from './domain';
import { IconComponent } from './ui';
import { DateRange, PeriodPreset, dayKey, withinRange, presetRange, previousRange, previousYearRange, rangeError, rangeLabel, rangeBuckets } from './date-range';
import { AccountAccessService } from './account-access.service';
import { memberInitialPin, normalizeMemberNumber, validPin } from './pin';
import { MonthlyReceiptComponent } from './monthly-receipt.component';
@Component({selector:'app-admin',standalone:true,imports:[FormsModule,TableModule,DialogModule,ChartModule,IconComponent,MonthlyReceiptComponent],templateUrl:'./admin.html'})
export class AdminComponent implements OnDestroy {
 store=inject(AppStore);readOnly=input(false);actor=input('Verwaltung');exit=output();logout=output();online=output();
 access=inject(AccountAccessService);memberNumber='';personPin='';personPinConfirmation='';resetPersonPin=false;personBusy=false;private personRequest=0;
 page=signal('dashboard');collapsed=false;query='';status='all';period=signal<PeriodPreset>('month');category=signal('Alle');toast=signal('');private toastTimer:ReturnType<typeof setTimeout>|undefined;
 range=signal<DateRange>(presetRange('month'));comparison=signal<DateRange|null>(null);
 startDate=this.range().start;endDate=this.range().end;compareMode:'none'|'previous'|'year'|'custom'='none';compareStart='';compareEnd='';rangeErrorMessage='';
 dialog=''; error=''; selectedPerson:Person|null=null;selectedBooking:Booking|null=null;editId='';first='';last='';personKind:'member'|'guest'='member';articleName='';articleSize='';articleCategory='Alkoholfrei';price:number|null=null;amount:number|null=null;payPerson='';payMethod:PaymentMethod='cash';payDate='';reason='';quantities:number[]=[];
 mutationBusy=false;private commandKey=requestId();selectedPaymentId='';oldPassword='';newPassword='';confirmPassword='';settingsError='';newUserName='';newUserDisplay='';newUserPassword='';newUserRole:'cashier'|'board'='cashier';users=signal<import('@svog/shared').AdminUser[]>([]);auditEvents=signal<{id:string;at:string;actor:string;action:string;entityId:string;reason?:string}[]>([]);
 private activity=Date.now();private idleTimer=setInterval(()=>{if(Date.now()-this.activity>600000)this.logout.emit();},10000);
 constructor(){effect(()=>{if(this.readOnly()){this.page.set('dashboard');this.dialog='';this.query='';this.category.set('Alle');}});}
 @HostListener('document:pointerdown') touch(){this.activity=Date.now();} @HostListener('document:keydown') key(){this.activity=Date.now();}
 ngOnDestroy(){clearInterval(this.idleTimer);clearTimeout(this.toastTimer);}
 nav=[['dashboard','th-large','Dashboard'],['members','users','Mitglieder'],['guests','user-plus','Gäste'],['articles','tags','Artikel und Preise'],['bookings','receipt','Buchungen'],['accounts','wallet','Mitgliederkonten'],['payments','money-bill','Zahlungen'],['receipt','file-pdf','Monatsbeleg'],['stats','chart-bar','Auswertungen'],['settings','cog','Einstellungen']];
 categories=['Alkoholfrei','Bier','Heißgetränke','Speisen','Sonstiges'];name=fullName;sum=bookingSum;paymentLabel=paymentLabel;
 money(n:number){return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);}
 date(d:string){return d?new Date(d).toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'}): '—';}
 nowDate(){return new Date().toISOString();}
 color(token:string){return getComputedStyle(document.documentElement).getPropertyValue(token).trim();}
 monthLabel(d:string){return new Date(d+'-01T12:00:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'});}
 heading(){return this.nav.find(n=>n[0]===this.page())?.[2]||'Dashboard';}
 description(){return ({dashboard:'Ein Überblick über euren Verzehr und die Vereinskasse.',members:'Mitglieder pflegen und ihre Verzehrkonten im Blick behalten.',guests:'Spontane Besuche. Einfache Verwaltung.',articles:'Euer Sortiment, eure Preise. Historische Buchungen bleiben erhalten.',bookings:'Jeder Verzehr nachvollziehbar – auch nach einer Korrektur.',accounts:'Alle Beträge bleiben über Monatsgrenzen hinweg nachvollziehbar.',payments:'Bargeld und eingegangene Banküberweisungen dokumentieren und zuordnen.',receipt:'Der monatliche Beleg über tatsächlich erhaltenes Bargeld mit separater Überweisungsübersicht und PDF-Export.',stats:'Was wird gern gewählt? Eine Grundlage für euren nächsten Einkauf.',settings:'Persönlicher Zugang, Verwaltungskonten und nachvollziehbare Änderungen.'} as Record<string,string>)[this.page()];}
 go(id:string){this.page.set(id);this.query='';this.status='all';this.error='';if(id==='settings')void this.loadSettings();}
 matchesDate(d:string){return withinRange(d,this.range());}
 labelRange=rangeLabel;
 setPeriod(preset:PeriodPreset){this.period.set(preset);if(preset==='custom')return;const r=presetRange(preset);this.startDate=r.start;this.endDate=r.end;this.applyDates();}
 editDate(field:'start'|'end',value:string){if(field==='start')this.startDate=value;else this.endDate=value;this.period.set('custom');this.rangeErrorMessage='';}
 setComparison(mode:'none'|'previous'|'year'|'custom'){
  this.compareMode=mode;this.rangeErrorMessage='';if(mode==='none'){this.comparison.set(null);return;}
  const r=mode==='previous'?previousRange(this.range()):mode==='year'?previousYearRange(this.range()):this.comparison()||previousYearRange(this.range());
  this.compareStart=r.start;this.compareEnd=r.end;this.comparison.set(r);
 }
 applyDates(){
  const r={start:this.startDate,end:this.endDate};this.rangeErrorMessage=rangeError(r);if(this.rangeErrorMessage)return;
  let compare:DateRange|null=null;
  if(this.compareMode==='previous')compare=previousRange(r);
  if(this.compareMode==='year')compare=previousYearRange(r);
  if(this.compareMode==='custom'){compare={start:this.compareStart,end:this.compareEnd};const error=rangeError(compare);if(error){this.rangeErrorMessage='Vergleich: '+error;return;}}
  this.range.set(r);this.comparison.set(compare);if(compare){this.compareStart=compare.start;this.compareEnd=compare.end;}
 }
 datesPending(){return this.startDate!==this.range().start||this.endDate!==this.range().end||(this.compareMode==='custom'&&(this.compareStart!==this.comparison()?.start||this.compareEnd!==this.comparison()?.end));}
 articlesInRange(range:DateRange){
  const map=new Map<string,{id:string;name:string;category:string;quantity:number;revenue:number}>();
  for(const b of this.ledger().filter(b=>withinRange(b.date,range)))for(const l of b.lines){if(this.category()!=='Alle'&&l.category!==this.category())continue;const a=map.get(l.articleId)||{id:l.articleId,name:l.name,category:l.category,quantity:0,revenue:0};a.quantity+=l.quantity;a.revenue+=l.quantity*l.price;map.set(l.articleId,a);}
  return [...map.values()].sort((a,b)=>b.quantity-a.quantity);
 }
 ledger=computed(()=>this.store.state().bookings.filter(b=>b.status==='posted'));
 filtered=computed(()=>this.ledger().filter(b=>this.matchesDate(b.date)).map(b=>({...b,lines:b.lines.filter(l=>this.category()==='Alle'||l.category===this.category())})).filter(b=>b.lines.length));
 metrics=computed(()=>{const s=this.store.state(),rows=s.people.map(p=>account(s,p.id));return {revenue:this.filtered().reduce((s,b)=>s+bookingSum(b),0),open:rows.reduce((s,r)=>s+r.open,0),payments:s.payments.filter(p=>paymentMethod(p)==='cash'&&this.matchesDate(p.date)).reduce((s,p)=>s+p.amount,0),count:this.filtered().length,people:rows.filter(r=>r.open>0).length};});
 articleStats=computed(()=>this.articlesInRange(this.range()));
 referenceStats=computed(()=>this.comparison()?this.articlesInRange(this.comparison()!):[]);
 referenceMetrics=computed(()=>{const r=this.comparison();if(!r)return {revenue:0,payments:0,count:0};return {revenue:this.referenceStats().reduce((s,a)=>s+a.revenue,0),payments:this.store.state().payments.filter(p=>paymentMethod(p)==='cash'&&withinRange(p.date,r)).reduce((s,p)=>s+p.amount,0),count:this.ledger().filter(b=>withinRange(b.date,r)&&b.lines.some(l=>this.category()==='Alle'||l.category===this.category())).length};});
 comparisonRows=computed(()=>[{label:'Verzehrumsatz',value:this.metrics().revenue,reference:this.referenceMetrics().revenue,money:true},{label:'Barzahlungen (alle Kategorien)',value:this.metrics().payments,reference:this.referenceMetrics().payments,money:true},{label:'Verzehrbuchungen',value:this.metrics().count,reference:this.referenceMetrics().count,money:false}]);
 articleComparison=computed(()=>{const current=this.articleStats(),reference=this.referenceStats(),ids=new Set([...current.map(a=>a.id),...reference.map(a=>a.id)]);return [...ids].map(id=>{const a=current.find(x=>x.id===id),b=reference.find(x=>x.id===id);return {id,name:(a||b)!.name,currentQuantity:a?.quantity||0,referenceQuantity:b?.quantity||0,currentRevenue:a?.revenue||0,referenceRevenue:b?.revenue||0};}).sort((a,b)=>b.currentQuantity-a.currentQuantity||b.referenceQuantity-a.referenceQuantity);});
 comparisonValue(value:number,money:boolean){return money?this.money(value):value.toLocaleString('de-DE');}
 comparisonDelta(value:number,reference:number,money:boolean){const diff=value-reference;return (diff>0?'+':'')+this.comparisonValue(diff,money);}
 comparisonPercent(value:number,reference:number){if(reference===0)return value===0?'0 %':'Keine prozentuale Basis';const difference=(value-reference)/reference;return `${difference>0?'+':''}${(difference*100).toLocaleString('de-DE',{maximumFractionDigits:1})} %`;}
 charts=computed(()=>{
  const s=this.store.state(),buckets=rangeBuckets(this.range()),labels=buckets.map(b=>b.label);
  const rev=buckets.map(bucket=>this.filtered().filter(b=>withinRange(b.date,bucket)).reduce((v,b)=>v+bookingSum(b)/100,0));
  const debt=buckets.map(bucket=>this.ledger().filter(b=>dayKey(new Date(b.date))<=bucket.end).reduce((v,b)=>v+bookingSum(b)/100,0)-s.payments.filter(p=>dayKey(new Date(p.date))<=bucket.end).reduce((v,p)=>v+p.amount/100,0));
  const top=this.articleStats().slice(0,5),cats=this.categories.map(c=>this.articleStats().filter(a=>a.category===c).reduce((s,a)=>s+a.quantity,0));
  return {revenue:{labels,datasets:[{label:'Verzehrumsatz in Euro',data:rev,borderColor:this.color('--color-primary'),backgroundColor:this.color('--color-blue-soft'),fill:true,tension:.35,pointRadius:4,borderWidth:2}]},debt:{labels,datasets:[{label:'Offene Forderungen bis Abschnittsende in Euro',data:debt,borderColor:this.color('--color-accent-dark'),backgroundColor:this.color('--color-background'),fill:true,tension:.35,pointRadius:3,borderWidth:2}]},top:{labels:top.map(a=>a.name),datasets:[{label:'Stück',data:top.map(a=>a.quantity),backgroundColor:[this.color('--color-primary'),this.color('--color-chart-secondary'),this.color('--color-chart-muted'),this.color('--color-accent'),this.color('--color-accent-dark')],borderRadius:5}]},categories:{labels:this.categories,datasets:[{data:cats,backgroundColor:[this.color('--color-primary'),this.color('--color-accent'),this.color('--color-chart-tertiary'),this.color('--color-accent-dark'),this.color('--color-chart-neutral')],borderWidth:0}]}};
 });
 chartOptions={
  responsive:true,maintainAspectRatio:false,
  animation:{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:180},
  plugins:{legend:{display:false}},
  scales:{
   x:{grid:{display:false},ticks:{color:this.color('--color-text-secondary'),font:{family:'Inter Variable',size:11}}},
   y:{beginAtZero:true,grid:{color:this.color('--color-border')},ticks:{color:this.color('--color-text-secondary'),font:{family:'Inter Variable',size:11}}}
  }
 };
 doughnutOptions={
  responsive:true,maintainAspectRatio:false,cutout:'68%',
  animation:{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:180},
  plugins:{legend:{position:'right' as const,labels:{usePointStyle:true,boxWidth:8,padding:16,color:this.color('--color-text-secondary'),font:{family:'Inter Variable',size:12}}}}
 };
 rows(){return this.store.state().people.map(p=>({...p,...account(this.store.state(),p.id),name:fullName(p)})).filter(p=>p.name.toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de'))&&(this.status==='all'||(this.status==='open'?p.open>0:p.open===0)));}
 people(kind:'member'|'guest'){return this.rows().filter(p=>p.kind===kind);}
 bookings(){return [...this.store.state().bookings].filter(b=>this.matchesDate(b.date)&&`${this.personName(b.personId)} ${b.id} ${b.lines.map(l=>l.name).join(' ')}`.toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de'))).sort((a,b)=>b.date.localeCompare(a.date));}
 payments(){return [...this.store.state().payments].filter(p=>this.matchesDate(p.date)&&this.personName(p.personId).toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de'))).sort((a,b)=>b.date.localeCompare(a.date));}
 latestBookings(){return this.bookings().filter(b=>b.status==='posted').slice(0,5);}
 personName(id:string){const person=this.store.state().people.find(p=>p.id===id);return person?fullName(person):'Unbekannte Person';}
 articles(){return this.store.state().articles.filter(a=>`${a.name} ${a.category}`.toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de')));}
 personAccount(){return this.selectedPerson?account(this.store.state(),this.selectedPerson.id):null;}
 personHistory(){return this.store.state().bookings.filter(b=>b.personId===this.selectedPerson?.id).sort((a,b)=>b.date.localeCompare(a.date));}
 personPayments(){return this.store.state().payments.filter(p=>p.personId===this.selectedPerson?.id).sort((a,b)=>b.date.localeCompare(a.date));}
 personMonths(){return this.selectedPerson?Object.entries(outstandingMonths(this.store.state(),this.selectedPerson.id)).filter(([,n])=>n>0):[];}
 notify(message:string){this.toast.set(message);clearTimeout(this.toastTimer);this.toastTimer=setTimeout(()=>this.toast.set(''),4000);}
 async guarded(fn:()=>Promise<void>){if(this.readOnly()||this.mutationBusy)return;this.mutationBusy=true;this.error='';try{await fn();}catch(e){this.error=(e as Error).message;}finally{this.mutationBusy=false;}}
 openPerson(kind:'member'|'guest',person?:Person){if(this.readOnly())return;this.commandKey=requestId();this.personRequest++;this.error='';this.dialog='person';this.editId=person?.id||'';this.first=person?.first||'';this.last=person?.last||'';this.personKind=kind;this.memberNumber=person?.memberNumber||'';this.personPin='';this.personPinConfirmation='';this.resetPersonPin=false;this.personBusy=false;}
 initialPinPreview(){try{return memberInitialPin(this.memberNumber);}catch{return '—';}}
 async savePerson(){
  if(this.readOnly()||this.personBusy)return;this.error='';const request=this.personRequest,id=this.editId,kind=this.personKind,first=this.first.trim(),last=this.last.trim();
  if(!first||!last){this.error='Bitte Vorname und Nachname eingeben.';return;}this.personBusy=true;
  try{const number=kind==='member'||this.memberNumber.trim()?normalizeMemberNumber(this.memberNumber):undefined;
   if(kind==='guest'&&this.personPin){if(!validPin(this.personPin))throw Error('Bitte einen PIN mit genau vier Ziffern eingeben.');if(this.personPin!==this.personPinConfirmation)throw Error('Die beiden PIN-Eingaben stimmen nicht überein.');}
   await this.store.mutate('/people'+(id?'/'+encodeURIComponent(id):''),id?'PATCH':'POST',{first,last,kind,...(number?{memberNumber:number}:{}),...(this.personPin?{pin:this.personPin}:{}),resetPin:this.resetPersonPin},this.commandKey);
   if(request!==this.personRequest)return;this.personPin='';this.personPinConfirmation='';this.dialog='';this.notify('Person und PIN-Zugang gespeichert.');
  }catch(error){if(request===this.personRequest)this.error=(error as Error).message;}finally{if(request===this.personRequest)this.personBusy=false;}
 }

 openArticle(a?:Article){if(this.readOnly())return;this.commandKey=requestId();this.dialog='article';this.error='';this.editId=a?.id||'';this.articleName=a?.name||'';this.articleSize=a?.size||'';this.articleCategory=a?.category||'Alkoholfrei';this.price=a?a.price/100:null;}
 saveArticle(){void this.guarded(async()=>{if(!this.articleName.trim()||this.price===null||!Number.isFinite(this.price)||this.price<=0||this.price>999.99||Math.abs(this.price*100-Math.round(this.price*100))>0.000001)throw Error('Bitte Artikelname und Preis mit höchstens zwei Nachkommastellen eingeben.');const old=this.store.state().articles.find(a=>a.id===this.editId);const entry={name:this.articleName.trim(),size:this.articleSize.trim(),category:this.articleCategory,price:Math.round(this.price*100),active:old?.active??true,art:old?.art||(this.articleCategory==='Speisen'?'sandwich':'water')};await this.store.mutate('/articles'+(this.editId?'/'+encodeURIComponent(this.editId):''),this.editId?'PATCH':'POST',entry,this.commandKey);this.dialog='';this.notify('Artikel gespeichert. Bisherige Buchungspreise bleiben erhalten.');});}
 toggle(a:Article){void this.guarded(async()=>{const {name,size,category,price,art}=a;await this.store.mutate('/articles/'+encodeURIComponent(a.id),'PATCH',{name,size,category,price,art,active:!a.active});this.notify(a.active?'Artikel deaktiviert.':'Artikel aktiviert.');});}

 promote(p:Person){this.openPerson('member',p);}
 detail(p:Person){this.selectedPerson=p;this.dialog='detail';this.error='';}
 openPayment(p?:Person){if(this.readOnly())return;this.commandKey=requestId();this.dialog='payment';this.error='';this.payPerson=p?.id||'';this.payMethod='cash';this.payDate=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});this.amount=p?account(this.store.state(),p.id).open/100:null;}
 paymentOpen(){return this.payPerson?account(this.store.state(),this.payPerson).open:0;}
 savePayment(){void this.guarded(async()=>{if(!this.payDate)throw Error('Bitte das Eingangsdatum angeben.');if(!this.payPerson||!this.amount||!Number.isFinite(this.amount)||Math.abs(this.amount*100-Math.round(this.amount*100))>0.000001)throw Error('Bitte Person und Betrag mit höchstens zwei Nachkommastellen auswählen.');await this.store.mutate('/payments','POST',{personId:this.payPerson,amount:Math.round(this.amount*100),method:this.payMethod,receivedOn:this.payDate},this.commandKey);this.dialog='';this.notify((this.payMethod==='bank'?'Banküberweisung':'Barzahlung')+' erfasst. Älteste offene Beträge werden zuerst ausgeglichen.');});}
 correction(b:Booking,cancel=false){if(this.readOnly())return;this.commandKey=requestId();this.dialog=cancel?'cancel':'correction';this.selectedBooking=b;this.quantities=b.lines.map(l=>l.quantity);this.reason='';this.error='';}
 reversePayment(id:string){this.commandKey=requestId();this.selectedPaymentId=id;this.reason='';this.error='';this.dialog='reversePayment';}
 saveCorrection(){void this.guarded(async()=>{if(!this.reason.trim())throw Error('Bitte einen Grund angeben.');if(this.dialog==='reversePayment'){await this.store.mutate('/payments/'+encodeURIComponent(this.selectedPaymentId)+'/reversal','POST',{note:this.reason},this.commandKey);}else{await this.store.mutate('/bookings/'+encodeURIComponent(this.selectedBooking!.id)+'/correction','POST',{quantities:this.dialog==='cancel'?null:this.quantities,note:this.reason},this.commandKey);}this.dialog='';this.notify('Änderung nachvollziehbar erfasst. Der Originaleintrag bleibt erhalten.');});}
 async loadSettings(){try{const audit=await this.store.request<{events:AuditEvent[]}>('/admin/audit');this.auditEvents.set(audit.events);if(this.store.admin()?.role==='board'){const result=await this.store.request<{users:AdminUser[]}>('/admin/users');this.users.set(result.users);}}catch(error){this.settingsError=(error as Error).message;}}
 async changePassword(){if(this.mutationBusy)return;this.settingsError='';if(this.newPassword.length<12||this.newPassword!==this.confirmPassword){this.settingsError='Das neue Passwort braucht mindestens zwölf Zeichen und muss in beiden Feldern übereinstimmen.';return;}this.mutationBusy=true;try{await this.store.request('/auth/password','POST',{oldPassword:this.oldPassword,newPassword:this.newPassword});this.oldPassword='';this.newPassword='';this.confirmPassword='';this.notify('Passwort geändert. Andere Sitzungen wurden abgemeldet.');}catch(error){this.settingsError=(error as Error).message;}finally{this.mutationBusy=false;}}
 async createUser(){if(this.mutationBusy)return;this.settingsError='';this.mutationBusy=true;try{await this.store.request('/admin/users','POST',{username:this.newUserName,displayName:this.newUserDisplay,password:this.newUserPassword,role:this.newUserRole});this.newUserName='';this.newUserDisplay='';this.newUserPassword='';await this.loadSettings();this.notify('Verwaltungskonto angelegt.');}catch(error){this.settingsError=(error as Error).message;}finally{this.mutationBusy=false;}}

 download(kind:string){
  const decimal=(n:number)=>(n/100).toFixed(2).replace('.',',');let rows:unknown[][]=[];
  if(kind==='stats'&&this.comparison())rows=[['Artikel','Menge Auswahl','Menge Vergleich','Umsatz Auswahl EUR','Umsatz Vergleich EUR'],...this.articleComparison().map(a=>[a.name,a.currentQuantity,a.referenceQuantity,decimal(a.currentRevenue),decimal(a.referenceRevenue)])];
  else if(kind==='stats')rows=[['Artikel','Kategorie','Menge','Umsatz EUR'],...this.articleStats().map(a=>[a.name,a.category,a.quantity,decimal(a.revenue)])];
  else if(kind==='payments')rows=[['Datum','Person','Zahlungsart','Betrag EUR','Erfasst durch'],...this.payments().map(p=>[this.date(p.date),this.personName(p.personId),paymentLabel(p),decimal(p.amount),p.actor])];
  else if(kind==='bookings')rows=[['Datum','Person','Artikel','Menge','Einzelpreis EUR','Status','Korrekturgrund'],...this.bookings().flatMap(b=>b.lines.map(l=>[this.date(b.date),this.personName(b.personId),l.name,l.quantity,decimal(l.price),b.status,b.note]))];
  else if(kind==='detail'&&this.selectedPerson)rows=[['Konto',fullName(this.selectedPerson)],['Offen EUR',decimal(this.personAccount()!.open)],[],['Datum','Typ','Artikel','Menge','Einzelpreis EUR','Betrag EUR','Hinweis'],...this.personHistory().flatMap(b=>b.lines.map(l=>[this.date(b.date),b.status==='cancelled'?'Storniert':'Verzehr',l.name,l.quantity,decimal(l.price),decimal(l.price*l.quantity),b.note])),...this.personPayments().map(p=>[this.date(p.date),paymentLabel(p),'','','',decimal(-p.amount),p.actor])];
  else rows=[['Person','Verzehr EUR','Zahlungen EUR','Offen EUR','Letzte Buchung'],...this.rows().map(p=>[p.name,decimal(p.spent),decimal(p.payments),decimal(p.open),this.date(p.lastBooking)])];
  if(['stats','payments','bookings'].includes(kind)){
   const metadata:unknown[][]=[['Zeitraum',this.range().start,this.range().end]];
   if(kind==='stats'){metadata.push(['Kategorie',this.category()]);const compare=this.comparison();if(compare)metadata.push(['Vergleich',compare.start,compare.end]);}
   rows=[...metadata,[],...rows];
  }
  const text='\ufeff'+rows.map(r=>r.map(v=>'"'+this.csvCell(v).replace(/"/g,'""')+'"').join(';')).join('\r\n');
  const blob=new Blob([text],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`SVOG-${kind}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);this.notify('CSV-Datei heruntergeladen.');
 }
 csvCell(value:unknown){const text=String(value??'');const dangerous=/^\s*[=+@]/.test(text)||/^[\t\r\n]/.test(text)||(/^\s*-/.test(text)&&!/^-[0-9]+(?:,[0-9]+)?$/.test(text));return dangerous?"'"+text:text;}
}
