import { Injectable, signal } from '@angular/core';
import { State, seed } from './domain';
const KEY = 'svog-design-v2-demo-1';
@Injectable({providedIn:'root'})
export class MockService {
  readonly state=signal<State>(this.load());
  storageWarning=signal('');
  private load(): State { try { const raw=localStorage.getItem(KEY); if(raw){const s=JSON.parse(raw);if(Array.isArray(s.people)&&Array.isArray(s.articles)&&Array.isArray(s.bookings)&&Array.isArray(s.payments))return s;} } catch {} return seed(); }
  change<T>(fn:(state:State)=>T):T {const next=structuredClone(this.state());const result=fn(next);this.state.set(next);try{localStorage.setItem(KEY,JSON.stringify(next));this.storageWarning.set('');}catch{this.storageWarning.set('Der Browser kann Demo-Änderungen nicht dauerhaft speichern.');}return result;}
  reset(){const next=seed();this.state.set(next);try{localStorage.setItem(KEY,JSON.stringify(next));}catch{}}
}
