import { Component, inject, signal, OnDestroy, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { MockService } from './mock.service';
import { Person, Booking, fullName, recordBooking, bookingSum } from './domain';
import { IconComponent, ProductArtComponent } from './ui';
import { PublicAccountComponent } from './public-account';
@Component({selector:'app-kiosk',standalone:true,imports:[FormsModule,DialogModule,IconComponent,ProductArtComponent,PublicAccountComponent],templateUrl:'./kiosk.html'})
export class KioskComponent implements OnDestroy {
  store=inject(MockService); person=signal<Person|null>(null); success=signal<Booking|null>(null); cart=signal<Record<string,number>>({});
  intent=signal<'order'|'account'>('order');accountOpen=signal(false);
  query=''; kind='all'; category='Alle Artikel'; guestDialog=false; first=''; last=''; error=''; duplicate:Person|null=null; basketOpen=false; busy=false;
  idle=signal(false); countdown=signal(20); remaining=signal(5);private lastActivity=Date.now();private resetAt=0;
  categories=['Alle Artikel','Alkoholfrei','Bier','Heißgetränke','Speisen','Sonstiges'];
  private timer=setInterval(()=>{
    if(this.success()){this.remaining.set(Math.max(0,5-Math.floor((Date.now()-this.resetAt)/1000)));if(this.remaining()===0)this.finish();}
    else if(this.person()&&!this.guestDialog){const elapsed=Date.now()-this.lastActivity;if(elapsed>90000){this.idle.set(true);this.countdown.set(Math.max(0,20-Math.floor((elapsed-90000)/1000)));if(this.countdown()===0)this.finish();}}
  },1000);
  @HostListener('document:pointerdown') activity(){if(!this.idle())this.lastActivity=Date.now();}
  @HostListener('document:keydown') keyActivity(){this.activity();}
  @HostListener('document:wheel') scrollActivity(){this.activity();}
  ngOnDestroy(){clearInterval(this.timer);}
  name=fullName;sum=bookingSum;
  money(n:number){return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);}
  people(){return this.store.state().people.filter(p=>(this.kind==='all'||p.kind===this.kind)&&fullName(p).toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de'))).sort((a,b)=>a.last.localeCompare(b.last,'de')||a.first.localeCompare(b.first,'de'));}
  articles(){return this.store.state().articles.filter(a=>a.active&&(this.category==='Alle Artikel'||a.category===this.category));}
  lines(){return this.store.state().articles.filter(a=>this.cart()[a.id]>0).map(a=>({...a,quantity:this.cart()[a.id]}));}
  total(){return this.lines().reduce((s,a)=>s+a.price*a.quantity,0);}
  count(){return Object.values(this.cart()).reduce((s,q)=>s+q,0);}
  choose(p:Person){this.person.set(p);this.cart.set({});this.accountOpen.set(this.intent()==='account');this.category='Alle Artikel';this.error='';this.lastActivity=Date.now();}
  setIntent(value:'order'|'account'){this.intent.set(value);this.query='';}
  showAccount(){this.accountOpen.set(true);this.lastActivity=Date.now();}
  showOrder(){this.accountOpen.set(false);this.intent.set('order');this.lastActivity=Date.now();}
  quantity(id:string,delta:number){this.cart.update(c=>({...c,[id]:Math.min(99,Math.max(0,(c[id]||0)+delta))}));}
  remove(id:string){this.cart.update(c=>({...c,[id]:0}));}
  finish(){this.person.set(null);this.cart.set({});this.success.set(null);this.accountOpen.set(false);this.intent.set('order');this.query='';this.error='';this.basketOpen=false;this.idle.set(false);this.lastActivity=Date.now();}
  continue(){this.idle.set(false);this.lastActivity=Date.now();}
  openGuest(){this.first='';this.last='';this.error='';this.duplicate=null;this.guestDialog=true;}
  addGuest(){const first=this.first.trim(),last=this.last.trim();this.error='';this.duplicate=null;if(!first||!last){this.error='Bitte Vorname und Nachname eingeben.';return;}const normalized=`${first} ${last}`.toLocaleLowerCase('de');this.duplicate=this.store.state().people.find(p=>fullName(p).toLocaleLowerCase('de')===normalized)||null;if(this.duplicate){this.error='Diese Person gibt es bereits. Bitte nutze das vorhandene Konto.';return;}const p:Person={id:crypto.randomUUID(),first,last,kind:'guest'};this.store.change(s=>s.people.push(p));this.guestDialog=false;this.choose(p);}
  book(){if(this.busy||!this.person()||this.total()<=0)return;this.busy=true;try{const b=this.store.change(s=>recordBooking(s,this.person()!.id,this.cart()));this.success.set(b);this.cart.set({});this.resetAt=Date.now();this.remaining.set(5);this.basketOpen=false;}catch(e){this.error=(e as Error).message;}finally{this.busy=false;}}
}
