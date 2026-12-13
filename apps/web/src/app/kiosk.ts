import { Component, inject, signal, OnDestroy, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { AppStore, ApiError, requestId } from './app-store.service';
import { Person, Booking, fullName, bookingSum } from './domain';
import { IconComponent, ProductArtComponent } from './ui';
import { PublicAccountComponent } from './public-account';
import { AccountAccessService } from './account-access.service';
import { memberInitialPin, normalizeMemberNumber, validPin } from './pin';
@Component({selector:'app-kiosk',standalone:true,imports:[FormsModule,DialogModule,IconComponent,ProductArtComponent,PublicAccountComponent],templateUrl:'./kiosk.html'})
export class KioskComponent implements OnDestroy {
  store=inject(AppStore); person=signal<Person|null>(null); success=signal<Booking|null>(null); cart=signal<Record<string,number>>({});
  access=inject(AccountAccessService);
  intent=signal<'order'|'account'>('order');accountOpen=signal(false);
  query=''; kind='all'; category='Alle Artikel'; guestDialog=false; first=''; last=''; error=''; duplicate:Person|null=null; basketOpen=false; busy=false;
  bookingUncertain=false;private bookingKey=requestId();private guestKey=requestId();guestNumber='';guestPin='';guestPinConfirmation='';guestBusy=false;private guestRequest=0;pinDialog=false;enteredPin='';pinError='';pinBusy=false;private pinRequest=0;private pinOrigin:'selection'|'order'='selection';
  idle=signal(false); countdown=signal(20); remaining=signal(5);private lastActivity=Date.now();private resetAt=0;
  categories=['Alle Artikel','Alkoholfrei','Bier','Heißgetränke','Speisen','Sonstiges'];
  private timer=setInterval(()=>{
    if(this.pinDialog&&Date.now()-this.lastActivity>90000){this.finish();return;}
    if(this.success()){this.remaining.set(Math.max(0,5-Math.floor((Date.now()-this.resetAt)/1000)));if(this.remaining()===0)this.finish();}
    else if(this.person()&&!this.guestDialog){const elapsed=Date.now()-this.lastActivity;if(elapsed>90000){this.idle.set(true);this.countdown.set(Math.max(0,20-Math.floor((elapsed-90000)/1000)));if(this.countdown()===0)this.finish();}}
  },1000);
  @HostListener('document:pointerdown') activity(){if(!this.idle())this.lastActivity=Date.now();}
  @HostListener('document:keydown') keyActivity(){this.activity();}
  @HostListener('document:wheel') scrollActivity(){this.activity();}
  ngOnDestroy(){clearInterval(this.timer);this.pinRequest++;this.access.lock();this.enteredPin='';}
  name=fullName;sum=bookingSum;
  money(n:number){return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);}
  people(){return this.store.state().people.filter(p=>(this.kind==='all'||p.kind===this.kind)&&fullName(p).toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de'))).sort((a,b)=>a.last.localeCompare(b.last,'de')||a.first.localeCompare(b.first,'de'));}
  articles(){return this.store.state().articles.filter(a=>a.active&&(this.category==='Alle Artikel'||a.category===this.category));}
  lines(){return this.store.state().articles.filter(a=>this.cart()[a.id]>0).map(a=>({...a,quantity:this.cart()[a.id]}));}
  total(){return this.lines().reduce((s,a)=>s+a.price*a.quantity,0);}
  count(){return Object.values(this.cart()).reduce((s,q)=>s+q,0);}
  choose(p:Person){if(this.busy)return;this.bookingKey=requestId();this.bookingUncertain=false;this.access.lock();this.person.set(p);this.cart.set({});this.accountOpen.set(false);this.category='Alle Artikel';this.error='';this.lastActivity=Date.now();if(this.intent()==='account')this.promptPin('selection');}
  setIntent(value:'order'|'account'){this.intent.set(value);this.query='';}
  showAccount(){this.promptPin('order');}
  showOrder(){this.access.lock();this.accountOpen.set(false);this.intent.set('order');this.lastActivity=Date.now();}
  promptPin(origin:'selection'|'order'){
    this.pinRequest++;this.access.lock();this.pinOrigin=origin;this.enteredPin='';this.pinError='';this.pinBusy=false;this.pinDialog=true;
    if(origin==='selection')this.accountOpen.set(true);this.lastActivity=Date.now();
  }
  cancelPin(){this.pinRequest++;this.access.lock();this.enteredPin='';this.pinError='';this.pinDialog=false;this.pinBusy=false;if(this.pinOrigin==='selection')this.finish();}
  async submitPin(){
    if(this.pinBusy||!this.person())return;if(!validPin(this.enteredPin)){this.pinError='Bitte deinen vierstelligen PIN eingeben.';return;}
    const request=this.pinRequest,id=this.person()!.id,pin=this.enteredPin;this.pinBusy=true;this.pinError='';
    try{
      const correct=await this.access.verify(id,pin);
      if(request!==this.pinRequest||this.person()?.id!==id||!this.pinDialog)return;
      if(!correct){this.pinError=this.access.blockedSeconds(id)?'Zu viele Fehlversuche. Bitte 30 Sekunden warten.':'Der PIN stimmt nicht. Bitte versuche es erneut.';this.enteredPin='';return;}
      this.access.unlock(id);this.accountOpen.set(true);this.pinDialog=false;this.enteredPin='';this.lastActivity=Date.now();
    }catch(error){if(request===this.pinRequest)this.pinError=(error as Error).message;}
    finally{if(request===this.pinRequest)this.pinBusy=false;}
  }
  quantity(id:string,delta:number){if(this.busy||this.bookingUncertain)return;this.cart.update(c=>({...c,[id]:Math.min(99,Math.max(0,(c[id]||0)+delta))}));}
  remove(id:string){if(this.busy||this.bookingUncertain)return;this.cart.update(c=>({...c,[id]:0}));}
  finish(){if(this.busy)return;this.bookingUncertain=false;this.bookingKey=requestId();this.pinRequest++;this.access.lock();this.pinDialog=false;this.enteredPin='';this.pinError='';this.pinBusy=false;this.person.set(null);this.cart.set({});this.success.set(null);this.accountOpen.set(false);this.intent.set('order');this.query='';this.error='';this.basketOpen=false;this.idle.set(false);this.lastActivity=Date.now();}
  continue(){this.idle.set(false);this.lastActivity=Date.now();}
  openGuest(){this.guestKey=requestId();this.guestRequest++;this.first='';this.last='';this.guestNumber='';this.guestPin='';this.guestPinConfirmation='';this.error='';this.duplicate=null;this.guestBusy=false;this.guestDialog=true;}
  guestInitialPin(){try{return memberInitialPin(this.guestNumber);}catch{return '—';}}
  async addGuest(){
    if(this.guestBusy)return;const first=this.first.trim(),last=this.last.trim();this.error='';this.duplicate=null;
    if(!first||!last){this.error='Bitte Vorname und Nachname eingeben.';return;}
    const normalized=`${first} ${last}`.toLocaleLowerCase('de');this.duplicate=this.store.state().people.find(p=>fullName(p).toLocaleLowerCase('de')===normalized)||null;
    if(this.duplicate){this.error='Diese Person gibt es bereits. Bitte nutze das vorhandene Konto.';return;}
    let number:string|undefined;
    try{if(this.guestNumber.trim())number=normalizeMemberNumber(this.guestNumber);}catch(error){this.error=(error as Error).message;return;}
    if(number&&this.store.state().people.some(p=>p.memberNumber===number)){this.error='Diese SV-Mitgliedsnummer ist bereits hinterlegt. Bitte das vorhandene Konto verwenden.';return;}
    if(!number&&!validPin(this.guestPin)){this.error='Bitte einen PIN mit genau vier Ziffern festlegen.';return;}
    if(!number&&this.guestPin!==this.guestPinConfirmation){this.error='Die beiden PIN-Eingaben stimmen nicht überein.';return;}
    this.guestBusy=true;const request=this.guestRequest;
    try{const p=await this.store.mutate<Person>('/guests','POST',{first,last,...(number?{memberNumber:number}:{pin:this.guestPin})},this.guestKey,'public');if(!this.guestDialog||request!==this.guestRequest)return;this.guestPin='';this.guestPinConfirmation='';this.guestDialog=false;this.intent.set('order');this.choose(p);}
    catch(error){if(request===this.guestRequest)this.error=(error as Error).message;}finally{if(request===this.guestRequest)this.guestBusy=false;}
  }
  async book(){
    if(this.busy||!this.person()||this.total()<=0)return;this.busy=true;
    try{const b=await this.store.book(this.person()!.id,this.cart(),this.bookingKey);this.bookingUncertain=false;this.success.set(b);this.cart.set({});this.resetAt=Date.now();this.remaining.set(5);this.basketOpen=false;}
    catch(error){this.error=(error as Error).message;this.bookingUncertain=error instanceof ApiError&&(error.status===0||error.status>=500);if(!this.bookingUncertain){this.bookingKey=requestId();if(error instanceof ApiError&&error.status===409)await this.store.refresh();}}
    finally{this.busy=false;}
  }
}
