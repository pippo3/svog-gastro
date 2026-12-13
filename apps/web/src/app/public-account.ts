import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppStore } from './app-store.service';
import { Person, account, accountMonths, bookingSum, fullName, paymentLabel, berlinDay } from './domain';
import { IconComponent } from './ui';
import { DialogModule } from 'primeng/dialog';
import { AccountAccessService } from './account-access.service';
import { validPin } from './pin';

@Component({selector:'app-public-account',standalone:true,imports:[FormsModule,IconComponent,DialogModule],templateUrl:'./public-account.html'})
export class PublicAccountComponent {
  readonly store=inject(AppStore);
  readonly access=inject(AccountAccessService);
  pinChange=false;oldPin='';newPin='';newPinConfirmation='';pinError='';pinBusy=false;pinNotice=signal('');
  readonly person=input.required<Person>();
  readonly back=output();readonly order=output();readonly period=signal('all');
  readonly summary=computed(()=>this.access.canView(this.person().id)?account(this.store.state(),this.person().id):{spent:0,payments:0,open:0,lastBooking:''});
  readonly months=computed(()=>this.access.canView(this.person().id)?accountMonths(this.store.state(),this.person().id):[]);
  readonly previous=computed(()=>{const current=berlinDay().slice(0,7);return this.months().filter(m=>m.month<current).reduce((s,m)=>s+m.open,0);});
  readonly lastPayment=computed(()=>this.access.canView(this.person().id)?this.store.state().payments.filter(p=>p.personId===this.person().id).sort((a,b)=>b.date.localeCompare(a.date))[0]:undefined);
  readonly periods=computed(()=>{if(!this.access.canView(this.person().id))return [];const s=this.store.state(),id=this.person().id;return [...new Set([...s.bookings.filter(b=>b.personId===id).map(b=>berlinDay(b.date).slice(0,7)),...s.payments.filter(p=>p.personId===id).map(p=>berlinDay(p.date).slice(0,7))])].sort().reverse();});
  readonly history=computed(()=>{
    if(!this.access.canView(this.person().id))return [];
    const state=this.store.state(),id=this.person().id;
    const bookings=state.bookings.filter(b=>b.personId===id).map(b=>({id:b.id,date:b.date,type:b.reversalOf?'Gegenbuchung':b.cancelledAt?'Ursprünglicher Verzehr':b.status==='cancelled'?'Storniert':b.replaces?'Korrigierter Verzehr':'Verzehr',amount:bookingSum(b),cancelled:b.status==='cancelled',payment:false,lines:b.lines.map(l=>`${l.quantity} × ${l.name}${l.size?' · '+l.size:''} · ${this.money(l.price)} je Stück`),note:b.note}));
    const payments=state.payments.filter(p=>p.personId===id).map(p=>({id:p.id,date:p.date,type:paymentLabel(p)+' erhalten',amount:-p.amount,cancelled:false,payment:true,lines:['Deine Zahlung wurde von der Verwaltung erfasst.'],note:''}));
    return [...bookings,...payments].filter(x=>this.period()==='all'||berlinDay(x.date).slice(0,7)===this.period()).sort((a,b)=>b.date.localeCompare(a.date)||Number(b.payment)-Number(a.payment));
  });
  name=fullName;paymentLabel=paymentLabel;
  openPinChange(){this.oldPin='';this.newPin='';this.newPinConfirmation='';this.pinError='';this.pinNotice.set('');this.pinChange=true;}
  closePinChange(){this.oldPin='';this.newPin='';this.newPinConfirmation='';this.pinError='';this.pinChange=false;}
  async savePin(){
    if(this.pinBusy)return;this.pinError='';
    if(!validPin(this.oldPin)||!validPin(this.newPin)){this.pinError='Bitte jeweils genau vier Ziffern eingeben.';return;}
    if(this.newPin!==this.newPinConfirmation){this.pinError='Die beiden neuen PIN-Eingaben stimmen nicht überein.';return;}
    if(this.oldPin===this.newPin){this.pinError='Bitte einen anderen PIN als bisher wählen.';return;}
    this.pinBusy=true;try{await this.access.changePin(this.person().id,this.oldPin,this.newPin);this.closePinChange();this.pinNotice.set('Dein PIN wurde geändert. Beim nächsten Öffnen gilt dein neuer PIN.');}
    catch(error){this.pinError=(error as Error).message;}finally{this.pinBusy=false;}
  }
  money(n:number){return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);}
  date(d:string){return new Date(d).toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'});}
  monthLabel(month:string){return new Date(month+'-01T12:00:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'});}
}
