import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MockService } from './mock.service';
import { Person, account, accountMonths, bookingSum, fullName } from './domain';
import { IconComponent } from './ui';

@Component({selector:'app-public-account',standalone:true,imports:[FormsModule,IconComponent],templateUrl:'./public-account.html'})
export class PublicAccountComponent {
  readonly store=inject(MockService);
  readonly person=input.required<Person>();
  readonly back=output();readonly order=output();readonly period=signal('all');
  readonly summary=computed(()=>account(this.store.state(),this.person().id));
  readonly months=computed(()=>accountMonths(this.store.state(),this.person().id));
  readonly previous=computed(()=>{const now=new Date(),current=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;return this.months().filter(m=>m.month<current).reduce((s,m)=>s+m.open,0);});
  readonly lastPayment=computed(()=>this.store.state().payments.filter(p=>p.personId===this.person().id).sort((a,b)=>b.date.localeCompare(a.date))[0]);
  readonly periods=computed(()=>{const s=this.store.state(),id=this.person().id;return [...new Set([...s.bookings.filter(b=>b.personId===id).map(b=>b.date.slice(0,7)),...s.payments.filter(p=>p.personId===id).map(p=>p.date.slice(0,7))])].sort().reverse();});
  readonly history=computed(()=>{
    const state=this.store.state(),id=this.person().id;
    const bookings=state.bookings.filter(b=>b.personId===id).map(b=>({id:b.id,date:b.date,type:b.status==='cancelled'?'Storniert':b.replaces?'Korrigierter Verzehr':'Verzehr',amount:bookingSum(b),cancelled:b.status==='cancelled',payment:false,lines:b.lines.map(l=>`${l.quantity} × ${l.name}${l.size?' · '+l.size:''} · ${this.money(l.price)} je Stück`),note:b.note}));
    const payments=state.payments.filter(p=>p.personId===id).map(p=>({id:p.id,date:p.date,type:'Barzahlung erhalten',amount:-p.amount,cancelled:false,payment:true,lines:['Deine Zahlung wurde von der Verwaltung erfasst.'],note:''}));
    return [...bookings,...payments].filter(x=>this.period()==='all'||x.date.slice(0,7)===this.period()).sort((a,b)=>b.date.localeCompare(a.date)||Number(b.payment)-Number(a.payment));
  });
  name=fullName;
  money(n:number){return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);}
  date(d:string){return new Date(d).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});}
  monthLabel(month:string){return new Date(month+'-01T12:00:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'});}
}
