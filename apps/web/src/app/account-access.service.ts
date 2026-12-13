import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { ApiError, AppStore } from './app-store.service';
@Injectable({providedIn:'root'})
export class AccountAccessService implements OnDestroy {
  private store=inject(AppStore);readonly ready=signal(true);private now=signal(Date.now());private attempts=signal<Record<string,number>>({});
  private timer=setInterval(()=>{this.now.set(Date.now());if(this.store.accountPerson()&&this.store.accountExpires()<=Date.now())this.lock();},1000);
  ngOnDestroy(){clearInterval(this.timer);}
  async prepared(){}
  blockedSeconds(id:string){return Math.max(0,Math.ceil(((this.attempts()[id]||0)-this.now())/1000));}
  hasPin(id:string){return this.store.state().people.find(p=>p.id===id)?.hasPin!==false;}
  async verify(id:string,pin:string):Promise<boolean>{try {await this.store.openAccount(id,pin);this.attempts.update(a=>({...a,[id]:0}));return true;}catch(error){if(error instanceof ApiError){if(error.retryAfter)this.attempts.update(a=>({...a,[id]:Date.now()+error.retryAfter*1000}));if(error.status===401||error.status===429)return false;}throw error;}}
  unlock(_id:string){}
  canView(id:string){return this.store.accountPerson()===id&&this.store.accountExpires()>this.now();}
  lock(){void this.store.lockAccount();}
  async changePin(id:string,oldPin:string,newPin:string){if(!this.canView(id))throw Error('Bitte das Konto erneut mit deinem PIN öffnen.');await this.store.request('/account/pin','POST',{oldPin,newPin},undefined,'account');this.store.forgetAccount();await this.store.openAccount(id,newPin);}
}
