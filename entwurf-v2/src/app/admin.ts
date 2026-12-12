import { Component, computed, effect, inject, input, output, signal, HostListener, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { DialogModule } from 'primeng/dialog';
import { ChartModule } from 'primeng/chart';
import { MockService } from './mock.service';
import { Person, Article, Booking, fullName, bookingSum, account, outstandingMonths, recordPayment, correctBooking } from './domain';
import { IconComponent } from './ui';
@Component({selector:'app-admin',standalone:true,imports:[FormsModule,TableModule,DialogModule,ChartModule,IconComponent],templateUrl:'./admin.html'})
export class AdminComponent implements OnDestroy {
 store=inject(MockService);readOnly=input(false);actor=input('Demo-Kassiererin');exit=output();logout=output();online=output();
 page=signal('dashboard');collapsed=false;query='';status='all';period=signal('month');category=signal('Alle');toast=signal('');private toastTimer:ReturnType<typeof setTimeout>|undefined;
 dialog=''; error=''; selectedPerson:Person|null=null;selectedBooking:Booking|null=null;editId='';first='';last='';personKind:'member'|'guest'='member';articleName='';articleSize='';articleCategory='Alkoholfrei';price:number|null=null;amount:number|null=null;payPerson='';reason='';quantities:number[]=[];
 private activity=Date.now();private idleTimer=setInterval(()=>{if(Date.now()-this.activity>600000)this.logout.emit();},10000);
 constructor(){effect(()=>{if(this.readOnly()){this.page.set('dashboard');this.dialog='';this.query='';this.category.set('Alle');}});}
 @HostListener('document:pointerdown') touch(){this.activity=Date.now();} @HostListener('document:keydown') key(){this.activity=Date.now();}
 ngOnDestroy(){clearInterval(this.idleTimer);clearTimeout(this.toastTimer);}
 nav=[['dashboard','th-large','Dashboard'],['members','users','Mitglieder'],['guests','user-plus','Gäste'],['articles','tags','Artikel und Preise'],['bookings','receipt','Buchungen'],['accounts','wallet','Mitgliederkonten'],['payments','money-bill','Barzahlungen'],['stats','chart-bar','Auswertungen'],['settings','cog','Einstellungen']];
 categories=['Alkoholfrei','Bier','Heißgetränke','Speisen','Sonstiges'];name=fullName;sum=bookingSum;
 money(n:number){return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);}
 date(d:string){return d?new Date(d).toLocaleDateString('de-DE'): '—';}
 nowDate(){return new Date().toISOString();}
 color(token:string){return getComputedStyle(document.documentElement).getPropertyValue(token).trim();}
 monthLabel(d:string){return new Date(d+'-01T12:00:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'});}
 heading(){return this.nav.find(n=>n[0]===this.page())?.[2]||'Dashboard';}
 description(){return ({dashboard:'Ein Überblick über euren Verzehr und die Vereinskasse.',members:'Mitglieder pflegen und ihre Verzehrkonten im Blick behalten.',guests:'Spontane Besuche. Einfache Verwaltung.',articles:'Euer Sortiment, eure Preise. Historische Buchungen bleiben erhalten.',bookings:'Jeder Verzehr nachvollziehbar – auch nach einer Korrektur.',accounts:'Alle Beträge bleiben über Monatsgrenzen hinweg nachvollziehbar.',payments:'Erhaltenes Bargeld dokumentieren und zuordnen.',stats:'Was wird gern gewählt? Eine Grundlage für euren nächsten Einkauf.',settings:'Demo-Einstellungen und Vorschau auf den lokalen Betrieb.'} as Record<string,string>)[this.page()];}
 go(id:string){this.page.set(id);this.query='';this.status='all';}
 matchesDate(d:string){const now=new Date(),date=new Date(d);return date.getFullYear()===now.getFullYear()&&(this.period()==='year'||date.getMonth()===now.getMonth());}
 ledger=computed(()=>this.store.state().bookings.filter(b=>b.status==='posted'));
 filtered=computed(()=>this.ledger().filter(b=>this.matchesDate(b.date)).map(b=>({...b,lines:b.lines.filter(l=>this.category()==='Alle'||l.category===this.category())})).filter(b=>b.lines.length));
 metrics=computed(()=>{const s=this.store.state(),rows=s.people.map(p=>account(s,p.id));return {revenue:this.filtered().reduce((s,b)=>s+bookingSum(b),0),open:rows.reduce((s,r)=>s+r.open,0),payments:s.payments.filter(p=>this.matchesDate(p.date)).reduce((s,p)=>s+p.amount,0),count:this.filtered().length,people:rows.filter(r=>r.open>0).length};});
 articleStats=computed(()=>{const map=new Map<string,{name:string;category:string;quantity:number;revenue:number}>();for(const b of this.filtered())for(const l of b.lines){const key=l.articleId;let a=map.get(key)||{name:l.name,category:l.category,quantity:0,revenue:0};a.quantity+=l.quantity;a.revenue+=l.quantity*l.price;map.set(key,a);}return [...map.values()].sort((a,b)=>b.quantity-a.quantity);});
 charts=computed(()=>{const now=new Date(),s=this.store.state(),months=Array.from({length:6},(_,i)=>new Date(now.getFullYear(),now.getMonth()-5+i,1));const labels=months.map(d=>d.toLocaleDateString('de-DE',{month:'short'}));const rev=months.map(d=>this.ledger().filter(b=>new Date(b.date).getFullYear()===d.getFullYear()&&new Date(b.date).getMonth()===d.getMonth()).reduce((v,b)=>v+bookingSum(b)/100,0));const debt=months.map(d=>{const cutoff=new Date(d.getFullYear(),d.getMonth()+1,1).toISOString();return this.ledger().filter(b=>b.date<cutoff).reduce((v,b)=>v+bookingSum(b)/100,0)-s.payments.filter(p=>p.date<cutoff).reduce((v,p)=>v+p.amount/100,0);});const top=this.articleStats().slice(0,5);const cats=this.categories.map(c=>this.articleStats().filter(a=>a.category===c).reduce((s,a)=>s+a.quantity,0));return {revenue:{labels,datasets:[{label:'Verzehrumsatz in Euro',data:rev,borderColor:this.color('--color-primary'),backgroundColor:this.color('--color-blue-soft'),fill:true,tension:.35,pointRadius:4,borderWidth:2}]},debt:{labels,datasets:[{label:'Offene Forderungen in Euro',data:debt,borderColor:this.color('--color-accent-dark'),backgroundColor:this.color('--color-background'),fill:true,tension:.35,pointRadius:3,borderWidth:2}]},top:{labels:top.map(a=>a.name),datasets:[{label:'Stück',data:top.map(a=>a.quantity),backgroundColor:[this.color('--color-primary'),this.color('--color-chart-secondary'),this.color('--color-chart-muted'),this.color('--color-accent'),this.color('--color-accent-dark')],borderRadius:5}]},categories:{labels:this.categories,datasets:[{data:cats,backgroundColor:[this.color('--color-primary'),this.color('--color-accent'),this.color('--color-chart-tertiary'),this.color('--color-accent-dark'),this.color('--color-chart-neutral')],borderWidth:0}]}};});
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
 personName(id:string){return fullName(this.store.state().people.find(p=>p.id===id)!);}
 articles(){return this.store.state().articles.filter(a=>`${a.name} ${a.category}`.toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de')));}
 personAccount(){return this.selectedPerson?account(this.store.state(),this.selectedPerson.id):null;}
 personHistory(){return this.store.state().bookings.filter(b=>b.personId===this.selectedPerson?.id).sort((a,b)=>b.date.localeCompare(a.date));}
 personPayments(){return this.store.state().payments.filter(p=>p.personId===this.selectedPerson?.id).sort((a,b)=>b.date.localeCompare(a.date));}
 personMonths(){return this.selectedPerson?Object.entries(outstandingMonths(this.store.state(),this.selectedPerson.id)).filter(([,n])=>n>0):[];}
 notify(message:string){this.toast.set(message);clearTimeout(this.toastTimer);this.toastTimer=setTimeout(()=>this.toast.set(''),4000);}
 guarded(fn:()=>void){if(this.readOnly())return;try{fn();}catch(e){this.error=(e as Error).message;}}
 openPerson(kind:'member'|'guest',person?:Person){if(this.readOnly())return;this.error='';this.dialog='person';this.editId=person?.id||'';this.first=person?.first||'';this.last=person?.last||'';this.personKind=kind;}
 savePerson(){this.guarded(()=>{const first=this.first.trim(),last=this.last.trim();if(!first||!last)throw Error('Bitte Vorname und Nachname eingeben.');if(this.store.state().people.some(p=>p.id!==this.editId&&fullName(p).toLocaleLowerCase('de')===`${first} ${last}`.toLocaleLowerCase('de')))throw Error('Es gibt bereits eine Person mit diesem Namen.');this.store.change(s=>{const old=s.people.find(p=>p.id===this.editId);if(old)Object.assign(old,{first,last,kind:this.personKind});else s.people.push({id:crypto.randomUUID(),first,last,kind:this.personKind});});this.dialog='';this.notify('Person gespeichert.');});}
 openArticle(a?:Article){if(this.readOnly())return;this.dialog='article';this.error='';this.editId=a?.id||'';this.articleName=a?.name||'';this.articleSize=a?.size||'';this.articleCategory=a?.category||'Alkoholfrei';this.price=a?a.price/100:null;}
 saveArticle(){this.guarded(()=>{if(!this.articleName.trim()||this.price===null||!Number.isFinite(this.price)||this.price<=0||this.price>999.99)throw Error('Bitte Artikelname und einen Preis zwischen 0,01 € und 999,99 € eingeben.');const entry={name:this.articleName.trim(),size:this.articleSize.trim(),category:this.articleCategory,price:Math.round(this.price*100)};this.store.change(s=>{const old=s.articles.find(a=>a.id===this.editId);if(old)Object.assign(old,entry);else s.articles.push({...entry,id:crypto.randomUUID(),active:true,art:entry.category==='Speisen'?'sandwich':'water'});});this.dialog='';this.notify('Artikel gespeichert. Bisherige Buchungspreise bleiben erhalten.');});}
 toggle(a:Article){this.guarded(()=>{this.store.change(s=>{s.articles.find(x=>x.id===a.id)!.active=!a.active;});this.notify(a.active?'Artikel deaktiviert.':'Artikel aktiviert.');});}
 promote(p:Person){this.guarded(()=>{this.store.change(s=>s.people.find(x=>x.id===p.id)!.kind='member');this.notify('Gast als Mitglied übernommen. Das Konto bleibt erhalten.');});}
 detail(p:Person){this.selectedPerson=p;this.dialog='detail';this.error='';}
 openPayment(p?:Person){if(this.readOnly())return;this.dialog='payment';this.error='';this.payPerson=p?.id||'';this.amount=p?account(this.store.state(),p.id).open/100:null;}
 paymentOpen(){return this.payPerson?account(this.store.state(),this.payPerson).open:0;}
 savePayment(){this.guarded(()=>{if(!this.payPerson||!this.amount||!Number.isFinite(this.amount))throw Error('Bitte eine Person und einen gültigen Betrag auswählen.');this.store.change(s=>recordPayment(s,this.payPerson,Math.round(this.amount!*100),this.actor()));this.dialog='';this.notify('Barzahlung erfasst. Älteste offene Beträge werden zuerst ausgeglichen.');});}
 correction(b:Booking,cancel=false){if(this.readOnly())return;this.dialog=cancel?'cancel':'correction';this.selectedBooking=b;this.quantities=b.lines.map(l=>l.quantity);this.reason='';this.error='';}
 saveCorrection(){this.guarded(()=>{this.store.change(s=>correctBooking(s,this.selectedBooking!.id,this.dialog==='cancel'?null:this.quantities,this.reason));this.dialog='';this.notify('Änderung nachvollziehbar erfasst. Der Originaleintrag bleibt erhalten.');});}
 download(kind:string){const decimal=(n:number)=>(n/100).toFixed(2).replace('.',',');let rows:unknown[][]=[];if(kind==='stats')rows=[['Artikel','Kategorie','Menge','Umsatz EUR'],...this.articleStats().map(a=>[a.name,a.category,a.quantity,decimal(a.revenue)])];else if(kind==='payments')rows=[['Datum','Person','Barzahlung EUR','Erfasst durch'],...this.payments().map(p=>[this.date(p.date),this.personName(p.personId),decimal(p.amount),p.actor])];else if(kind==='bookings')rows=[['Datum','Person','Artikel','Menge','Einzelpreis EUR','Status','Korrekturgrund'],...this.bookings().flatMap(b=>b.lines.map(l=>[this.date(b.date),this.personName(b.personId),l.name,l.quantity,decimal(l.price),b.status,b.note]))];else if(kind==='detail'&&this.selectedPerson)rows=[['Konto',fullName(this.selectedPerson)],['Offen EUR',decimal(this.personAccount()!.open)],[],['Datum','Typ','Artikel','Menge','Einzelpreis EUR','Betrag EUR','Hinweis'],...this.personHistory().flatMap(b=>b.lines.map(l=>[this.date(b.date),b.status==='cancelled'?'Storniert':'Verzehr',l.name,l.quantity,decimal(l.price),decimal(l.price*l.quantity),b.note])),...this.personPayments().map(p=>[this.date(p.date),'Barzahlung','','','',decimal(-p.amount),p.actor])];else rows=[['Person','Verzehr EUR','Zahlungen EUR','Offen EUR','Letzte Buchung'],...this.rows().map(p=>[p.name,decimal(p.spent),decimal(p.payments),decimal(p.open),this.date(p.lastBooking)])];const text='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');const blob=new Blob([text],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`SVOG-${kind}-Demo.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);this.notify('CSV-Datei heruntergeladen.');}
 reset(){this.guarded(()=>{this.store.reset();this.dialog='';this.notify('Demo auf die ursprünglichen Beispieldaten zurückgesetzt.');});}
}
