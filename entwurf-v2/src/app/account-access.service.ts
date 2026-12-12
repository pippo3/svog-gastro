import { Injectable, effect, inject, signal, OnDestroy } from '@angular/core';
import { MockService } from './mock.service';
import { Person, seed } from './domain';
import { createPinCredential, isPinCredential, memberInitialPin, verifyPinCredential } from './pin';

/** Prototype flow only. Production authorization must be enforced by the local server. */
@Injectable({providedIn:'root'})
export class AccountAccessService implements OnDestroy {
  private readonly store=inject(MockService);
  readonly ready=signal(false);readonly initializationError=signal('');
  private readonly grant=signal<{id:string;hash:string;expires:number}|null>(null);
  private readonly attempts=signal<Record<string,{failures:number;until:number}>>({});
  private readonly now=signal(Date.now());
  private readonly timer=setInterval(()=>this.now.set(Date.now()),1000);
  private readonly examples=seed().people;
  private preparing=false;private preparation:Promise<void>=Promise.resolve();
  constructor(){effect(()=>{const people=this.store.state().people;if(this.preparing)return;if(people.some(p=>!p.pinCredential&&this.initialPin(p))){this.preparation=this.prepare();}else this.ready.set(true);});}
  ngOnDestroy(){clearInterval(this.timer);}
  private initialPin(person:Person):{pin:string;memberNumber?:string}|null {
    if(person.memberNumber){try{return {pin:memberInitialPin(person.memberNumber)};}catch{return null;}}
    const example=this.examples.find(p=>p.id===person.id&&p.first===person.first&&p.last===person.last&&p.kind===person.kind);
    if(!example)return null;
    if(example.memberNumber)return {pin:memberInitialPin(example.memberNumber),memberNumber:example.memberNumber};
    const index=this.examples.filter(p=>p.kind==='guest').findIndex(p=>p.id===person.id);
    return index>=0?{pin:String(6001+index)}:null;
  }
  private async prepare(){
    this.preparing=true;this.ready.set(false);this.initializationError.set('');
    try{
      const updates=await Promise.all(this.store.state().people.filter(p=>!p.pinCredential).map(async p=>{const initial=this.initialPin(p);return initial?{id:p.id,initial,credential:await createPinCredential(initial.pin)}:null;}));
      if(updates.some(Boolean))this.store.change(s=>{for(const update of updates){if(!update)continue;const person=s.people.find(p=>p.id===update.id);if(person&&!person.pinCredential){person.pinCredential=update.credential;if(!person.memberNumber&&update.initial.memberNumber)person.memberNumber=update.initial.memberNumber;}}});
    }catch(error){this.initializationError.set((error as Error).message);}
    finally{this.preparing=false;this.ready.set(true);}
  }
  async prepared(){await this.preparation;if(this.initializationError())throw Error(this.initializationError());}
  blockedSeconds(id:string){return Math.max(0,Math.ceil(((this.attempts()[id]?.until||0)-this.now())/1000));}
  hasPin(id:string){return isPinCredential(this.store.state().people.find(p=>p.id===id)?.pinCredential);}
  async verify(id:string,pin:string):Promise<boolean>{
    await this.prepared();const seconds=this.blockedSeconds(id);if(seconds)throw Error(`Zu viele Fehlversuche. Bitte noch ${seconds} Sekunden warten.`);
    const person=this.store.state().people.find(p=>p.id===id);
    if(!person||!isPinCredential(person.pinCredential))throw Error('Für dieses Konto ist noch kein PIN hinterlegt. Bitte die Kassiererin um Einrichtung bitten.');
    const credential=person.pinCredential,correct=await verifyPinCredential(pin,credential);
    if(this.store.state().people.find(p=>p.id===id)?.pinCredential?.hash!==credential.hash)return false;
    if(correct){this.attempts.update(a=>({...a,[id]:{failures:0,until:0}}));return true;}
    const previous=this.attempts()[id],failures=(previous?.until&&previous.until<=Date.now()?0:previous?.failures||0)+1;
    this.attempts.update(a=>({...a,[id]:{failures,until:failures>=5?Date.now()+30000:0}}));return false;
  }
  unlock(id:string){const credential=this.store.state().people.find(p=>p.id===id)?.pinCredential;if(!isPinCredential(credential))return;this.grant.set({id,hash:credential.hash,expires:Date.now()+300000});}
  canView(id:string){const grant=this.grant(),person=this.store.state().people.find(p=>p.id===id);return !!grant&&grant.id===id&&grant.expires>this.now()&&grant.hash===person?.pinCredential?.hash;}
  lock(){this.grant.set(null);}
  async changePin(id:string,oldPin:string,newPin:string){
    if(!this.canView(id))throw Error('Bitte das Konto erneut mit deinem PIN öffnen.');
    if(!await this.verify(id,oldPin))throw Error('Der bisherige PIN stimmt nicht.');
    const credential=await createPinCredential(newPin);
    if(!this.canView(id))throw Error('Die Kontoansicht wurde gesperrt. Bitte erneut anmelden.');
    this.store.change(s=>{const person=s.people.find(p=>p.id===id)!;person.pinCredential=credential;});this.unlock(id);
  }
}
