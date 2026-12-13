import { Injectable, OnDestroy, signal } from '@angular/core';
import type { AdminUser, Booking, State } from '@svog/shared';
const logoutKey='svog.logout-requested';
function storedLogout(){try{return localStorage.getItem(logoutKey)==='1';}catch{return false;}}
const empty=():State=>({people:[],articles:[],bookings:[],payments:[]});
export function requestId(){const bytes=new Uint8Array(24);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
export class ApiError extends Error {constructor(message:string,readonly status:number,readonly code='',readonly retryAfter=0){super(message);}}
interface Bootstrap {state:State;admin:AdminUser|null;csrfToken?:string;mode:'local'|'reports';serverTime:string;snapshotAt?:string;}
export interface AccountGrant {personId:string;state:State;expiresAt:string;csrfToken:string;}
@Injectable({providedIn:'root'})
export class AppStore implements OnDestroy {
  readonly state=signal<State>(empty());readonly admin=signal<AdminUser|null>(null);
  readonly mode=signal<'local'|'reports'>('local');readonly accountPerson=signal<string|null>(null);readonly accountExpires=signal(0);
  readonly loading=signal(true);readonly connectionError=signal('');readonly snapshotAt=signal('');readonly logoutPending=signal(storedLogout());
  private adminCsrf='';private accountCsrf='';private pendingLogoutCsrf='';private revision=0;private refreshing=false;
  private bookingAttempts=new Map<string,unknown>();
  private timer=setInterval(()=>void this.refresh(),30000);
  ngOnDestroy(){clearInterval(this.timer);}
  async request<T>(path:string,method='GET',body?:unknown,key?:string,scope:'admin'|'account'|'public'='admin'):Promise<T>{
    const headers:Record<string,string>={'X-SVOG-Request':'1'};
    if(body!==undefined)headers['Content-Type']='application/json';
    const csrf=scope==='account'?this.accountCsrf:scope==='admin'?(this.adminCsrf||this.pendingLogoutCsrf):'';
    if(csrf)headers['X-CSRF-Token']=csrf;if(key)headers['Idempotency-Key']=key;
    let response:Response;
    try {response=await fetch('/api/v1'+path,{method,headers,credentials:'same-origin',cache:'no-store',body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});}
    catch {this.connectionError.set('Keine Verbindung zum Vereinsserver. Bitte Verbindung prüfen.');throw new ApiError(method==='GET'?'Der Vereinsserver ist nicht erreichbar.':'Der Server konnte den Vorgang nicht bestätigen. Bitte denselben Vorgang erneut prüfen; nicht neu erfassen.',0,'NETWORK');}
    const data=await response.json().catch(()=>({}));
    if(!response.ok){if(response.status===401&&scope!=='public'){if(scope==='account')this.forgetAccount();else this.forgetAdmin();}throw new ApiError(data.error?.message||'Die Anfrage konnte nicht ausgeführt werden.',response.status,data.error?.code||'',data.error?.retryAfter||Number(response.headers.get('Retry-After'))||0);}
    this.connectionError.set('');return data as T;
  }
  async bootstrap(){if(this.logoutPending()){this.loading.set(false);try{await this.logout();}catch{}return;}const revision=++this.revision;this.loading.set(true);try {const data=await this.request<Bootstrap>('/bootstrap','GET',undefined,undefined,'public');if(revision!==this.revision)return;this.state.set(data.state);this.admin.set(data.admin);this.adminCsrf=data.csrfToken||'';this.mode.set(data.mode);this.snapshotAt.set(data.snapshotAt||'');}catch(error){this.connectionError.set((error as Error).message);}finally{if(revision===this.revision)this.loading.set(false);}}
  async refresh(){if(this.refreshing||this.loading()||this.logoutPending())return;this.refreshing=true;const revision=this.revision;try {
    if(this.accountPerson()){const grant=await this.request<AccountGrant>('/account/state','GET',undefined,undefined,'account');if(revision===this.revision&&this.accountPerson()===grant.personId)this.acceptAccount(grant);}
    else if(this.admin()){const data=await this.request<{state:State;snapshotAt?:string}>('/admin/state');if(revision===this.revision){this.state.set(data.state);if(data.snapshotAt)this.snapshotAt.set(data.snapshotAt);}}
    else {const data=await this.request<Bootstrap>('/bootstrap','GET',undefined,undefined,'public');if(revision===this.revision&&!this.admin()&&!this.accountPerson()){this.state.set(data.state);this.snapshotAt.set(data.snapshotAt||'');this.mode.set(data.mode);}}
  }catch{/* Request records connectivity and clears expired grants. */}finally{this.refreshing=false;}}
  async login(username:string,password:string){const data=await this.request<{user:AdminUser;csrfToken:string;state:State}>('/auth/login','POST',{username,password},undefined,'public');this.revision++;this.forgetAccount();this.adminCsrf=data.csrfToken;this.admin.set(data.user);this.state.set(data.state);return data.user;}
  async logout(){
    try{localStorage.setItem(logoutKey,'1');}catch{}
    this.pendingLogoutCsrf ||= this.adminCsrf;this.logoutPending.set(true);
    if(!this.pendingLogoutCsrf){const current=await this.request<Bootstrap>('/bootstrap','GET',undefined,undefined,'public');this.pendingLogoutCsrf=current.csrfToken||'';}
    try {await this.request('/auth/logout','POST',{});}catch(error){this.forgetAdmin();if(!(error instanceof ApiError&&error.status===401))throw error;}
    this.forgetAdmin();this.pendingLogoutCsrf='';try{localStorage.removeItem(logoutKey);}catch{}this.logoutPending.set(false);await this.bootstrap();
  }
  forgetAdmin(){this.revision++;this.adminCsrf='';this.admin.set(null);this.forgetAccount();this.state.set(empty());}
  forgetAccount(){this.revision++;this.accountPerson.set(null);this.accountExpires.set(0);this.accountCsrf='';if(!this.admin())this.state.update(s=>({people:s.people.map(p=>({id:p.id,first:p.first,last:p.last,kind:p.kind,hasPin:p.hasPin})),articles:s.articles.filter(a=>a.active),bookings:[],payments:[]}));}
  acceptAccount(grant:AccountGrant){this.accountPerson.set(grant.personId);this.accountExpires.set(Date.parse(grant.expiresAt));this.accountCsrf=grant.csrfToken;this.state.set(grant.state);}
  async openAccount(personId:string,pin:string){
    const revision=this.revision,data=await this.request<AccountGrant>('/account/login','POST',{personId,pin},undefined,'public');
    if(revision!==this.revision){
      try {await fetch('/api/v1/account/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-SVOG-Request':'1','X-CSRF-Token':data.csrfToken},body:'{}',signal:AbortSignal.timeout(5000)});}catch{}
      throw new ApiError('Die Kontoanfrage wurde abgebrochen.',409,'CANCELLED');
    }
    this.revision++;this.acceptAccount(data);return data;
  }
  async lockAccount(){const csrf=this.accountCsrf;this.forgetAccount();if(csrf)try {await fetch('/api/v1/account/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-SVOG-Request':'1','X-CSRF-Token':csrf},body:'{}',signal:AbortSignal.timeout(5000)});}catch{/* Personal data is already discarded; server cookie expires. */}}
  async mutate<T>(path:string,method:string,body:unknown,key=requestId(),scope:'admin'|'public'='admin'):Promise<T>{const revision=this.revision,adminId=this.admin()?.id;const data=await this.request<{result:T;state:State}>(path,method,body,key,scope);if(revision===this.revision&&(scope==='public'||(!!adminId&&this.admin()?.id===adminId))){this.revision++;if(data.state)this.state.set(data.state);}return data.result;}
  async book(personId:string,cart:Record<string,number>,key:string):Promise<Booking>{
    let payload=this.bookingAttempts.get(key);
    if(!payload){const items=Object.entries(cart).filter(([,quantity])=>quantity>0).map(([articleId,quantity])=>({articleId,quantity}));const expectedPrices=Object.fromEntries(items.map(i=>[i.articleId,this.state().articles.find(a=>a.id===i.articleId)?.price]));payload={personId,items,expectedPrices};if(this.bookingAttempts.size>=20)this.bookingAttempts.delete(this.bookingAttempts.keys().next().value!);this.bookingAttempts.set(key,payload);}
    try {const booking=await this.mutate<Booking>('/bookings','POST',payload,key,'public');this.bookingAttempts.delete(key);return booking;}
    catch(error){if(error instanceof ApiError&&error.status>=400&&error.status<500)this.bookingAttempts.delete(key);throw error;}
  }
}
