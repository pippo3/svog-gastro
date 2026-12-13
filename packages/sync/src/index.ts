import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync, openSync, writeFileSync, fsyncSync, closeSync, renameSync, unlinkSync, mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import type { State } from '@svog/shared';
export interface ReportSnapshot { schemaVersion: 1; sourceId: string; sequence: number; createdAt: string; state: State }
const MAX_BYTES = 16 * 1024 * 1024;
const fail = (): never => { throw new Error('Invalid report snapshot'); };
const str = (v: unknown, max = 256): string => typeof v === 'string' && v.length <= max ? v : fail();
const num = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : fail();
const obj = (v: unknown, required: string[], optional: string[] = []): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return fail();
  const o = v as Record<string, unknown>;
  if (required.some(k => !Object.hasOwn(o,k)) || Object.keys(o).some(k => !required.includes(k) && !optional.includes(k))) return fail();
  return o;
};
const arr = (v: unknown, max = 100000): unknown[] => Array.isArray(v) && v.length <= max ? v : fail();
const id = (v: unknown): string => /^h_[a-f0-9]{64}$/.test(str(v,66)) ? v as string : fail();
const date = (v: unknown): string => {
  const s = str(v,24);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s ? s : fail();
};
const source = (v: unknown): string => /^[a-zA-Z0-9_-]{1,64}$/.test(str(v,64)) ? v as string : fail();
const literal = <T extends string>(v: unknown, choices: readonly T[]): T => choices.includes(v as T) ? v as T : fail();
const bool = (v: unknown): boolean => typeof v === 'boolean' ? v : fail();
/** Strict allowlist; returns a detached copy. Receiver must authenticate before calling. */
export function parseReportSnapshot(input: unknown): ReportSnapshot {
  if (Buffer.byteLength(JSON.stringify(input) ?? '') > MAX_BYTES) fail();
  const s = obj(input,['schemaVersion','sourceId','sequence','createdAt','state']);
  if (s.schemaVersion !== 1) fail();
  const state = obj(s.state,['people','articles','bookings','payments']);
  const people = arr(state.people).map(v => {
    const p = obj(v,['id','first','last','kind']);
    if (!/^Person \d{3,6}$/.test(str(p.first)) || p.last !== '') fail();
    return {id:id(p.id),first:p.first as string,last:'',kind:literal(p.kind,['member','guest'])};
  });
  const articles = arr(state.articles,10000).map(v => {
    const a = obj(v,['id','name','size','category','price','active','art']);
    if(a.art !== '') fail();
    return {id:id(a.id),name:str(a.name),size:str(a.size),category:str(a.category),price:num(a.price),active:bool(a.active),art:''};
  });
  const bookings = arr(state.bookings).map(v => {
    const b = obj(v,['id','personId','date','lines','status','note'],['replaces','reversalOf','cancelledAt']);
    if(b.note !== '') fail();
    const reversalOf=b.reversalOf === undefined?undefined:id(b.reversalOf);
    const lines = arr(b.lines,1000).map(v => {
      const l = obj(v,['articleId','name','size','price','quantity','category']);
      const price=num(l.price), quantity=reversalOf?num(l.quantity,-99,-1):num(l.quantity,1,99); num(price*quantity,-Number.MAX_SAFE_INTEGER);
      return {articleId:id(l.articleId),name:str(l.name),size:str(l.size),price,quantity,category:str(l.category)};
    });
    num(lines.reduce((sum,l)=>sum+l.price*l.quantity,0),-Number.MAX_SAFE_INTEGER);
    return {id:id(b.id),personId:id(b.personId),date:date(b.date),lines,status:literal(b.status,['posted','cancelled']),note:'',...(b.replaces === undefined?{}:{replaces:id(b.replaces)}),...(reversalOf === undefined?{}:{reversalOf}),...(b.cancelledAt === undefined?{}:{cancelledAt:date(b.cancelledAt)})};
  });
  const payments = arr(state.payments).map(v => {
    const p=obj(v,['id','personId','date','amount','actor','method']); if(p.actor !== '') fail();
    return {id:id(p.id),personId:id(p.personId),date:date(p.date),amount:num(p.amount,1),actor:'',method:literal(p.method,['cash','bank'])};
  });
  for(const rows of [people,articles,bookings,payments]) if(new Set(rows.map(r=>r.id)).size!==rows.length) fail();
  const personIds=new Set(people.map(p=>p.id)), bookingIds=new Set(bookings.map(b=>b.id));
  for(const b of bookings) if(!personIds.has(b.personId) || (b.replaces && !bookingIds.has(b.replaces)) || (b.reversalOf && (!bookingIds.has(b.reversalOf) || b.reversalOf===b.id))) fail();
  for(const p of payments) if(!personIds.has(p.personId)) fail();
  num(bookings.reduce((n,b)=>num(n+b.lines.reduce((a,l)=>a+l.price*l.quantity,0),-Number.MAX_SAFE_INTEGER),0),-Number.MAX_SAFE_INTEGER); num(payments.reduce((n,p)=>n+p.amount,0));
  return {schemaVersion:1,sourceId:source(s.sourceId),sequence:num(s.sequence,1),createdAt:date(s.createdAt),state:{people,articles,bookings,payments}};
}
export function createReportSnapshot(state: State, options: {sourceId:string;sequence:number;secret:string;now?:Date}): ReportSnapshot {
  if(typeof options.secret !== 'string' || options.secret.length < 32) throw new Error('Snapshot pseudonymization secret requires at least 32 characters');
  const hash=(kind:string,value:string)=>'h_'+createHmac('sha256',options.secret).update(JSON.stringify([options.sourceId,kind,value])).digest('hex');
  return parseReportSnapshot({schemaVersion:1,sourceId:options.sourceId,sequence:options.sequence,createdAt:(options.now??new Date()).toISOString(),state:{
    people:state.people.map((p,i)=>({id:hash('person',p.id),first:`Person ${String(i+1).padStart(3,'0')}`,last:'',kind:p.kind})),
    articles:state.articles.map(a=>({id:hash('article',a.id),name:a.name,size:a.size,category:a.category,price:a.price,active:a.active,art:''})),
    bookings:state.bookings.map(b=>({id:hash('booking',b.id),personId:hash('person',b.personId),date:b.date,lines:b.lines.map(l=>({articleId:hash('article',l.articleId),name:l.name,size:l.size,price:l.price,quantity:l.quantity,category:l.category})),status:b.status,note:'',...(b.replaces?{replaces:hash('booking',b.replaces)}:{}),...(b.reversalOf?{reversalOf:hash('booking',b.reversalOf)}:{}),...(b.cancelledAt?{cancelledAt:b.cancelledAt}:{})})),
    payments:state.payments.map(p=>({id:hash('payment',p.id),personId:hash('person',p.personId),date:p.date,amount:p.amount,actor:'',method:p.method??'cash'}))
  }});
}
/** Single-process store. Use one instance in the receiving process; never share across writers. */
export class SnapshotStore {
  private readonly path: string;
  private readonly options: {sourceId?:string};
  constructor(path: string, options: {sourceId?:string} = {}) {
    this.path=path; this.options={...options};
    if(options.sourceId !== undefined) source(options.sourceId);
  }
  read(): ReportSnapshot | null {
    try {
      if(statSync(this.path).size > MAX_BYTES) fail();
      const snapshot=parseReportSnapshot(JSON.parse(readFileSync(this.path,'utf8')));
      if(this.options.sourceId && snapshot.sourceId!==this.options.sourceId) throw new Error('Snapshot source mismatch');
      return snapshot;
    } catch(e) { if((e as NodeJS.ErrnoException).code==='ENOENT') return null; throw e; }
  }
  accept(input: ReportSnapshot): {accepted:boolean;replayed:boolean} {
    const snapshot=parseReportSnapshot(input), previous=this.read();
    if((this.options.sourceId && snapshot.sourceId!==this.options.sourceId) || (previous && snapshot.sourceId!==previous.sourceId)) throw new Error('Snapshot source mismatch');
    if(previous && snapshot.sequence<=previous.sequence) {
      if(snapshot.sequence===previous.sequence && JSON.stringify(snapshot)===JSON.stringify(previous)) return {accepted:false,replayed:true};
      throw new Error('Snapshot sequence conflict');
    }
    mkdirSync(dirname(this.path),{recursive:true});
    const temporary=this.path+'.'+randomUUID()+'.tmp'; let fd: number | undefined;
    try {
      fd=openSync(temporary,'wx',0o600);writeFileSync(fd,JSON.stringify(snapshot));fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(temporary,this.path);
    } finally { if(fd!==undefined) closeSync(fd);try{unlinkSync(temporary);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;} }
    return {accepted:true,replayed:false};
  }
}
export async function publishSnapshot(snapshot: ReportSnapshot, options:{url:string;token:string;timeoutMs?:number}): Promise<{ok:boolean;status:number}> {
  const url=new URL(options.url);
  if(url.protocol!=='https:' || url.username || url.password || url.hash) throw new Error('Snapshot publishing requires an HTTPS URL without credentials or fragment');
  if(!options.token || /[\r\n]/.test(options.token)) throw new Error('Missing or invalid sync token');
  const timeout=num(options.timeoutMs??10000,1,120000), body=JSON.stringify(parseReportSnapshot(snapshot));
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),timeout);
  try {
    const response=await fetch(url,{method:'POST',headers:{authorization:`Bearer ${options.token}`,'content-type':'application/json'},body,signal:controller.signal,redirect:'error'});
    await response.body?.cancel(); return {ok:response.ok,status:response.status};
  } catch { throw new Error(controller.signal.aborted?'Snapshot publish timed out':'Snapshot publish failed'); }
  finally {clearTimeout(timer);}
}
