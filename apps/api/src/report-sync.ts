import type { Express, Request, Response, NextFunction } from 'express';
import express from 'express';
import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AdminUser, State } from '@svog/shared';
import { SnapshotStore, createReportSnapshot, publishSnapshot, type ReportSnapshot } from '@svog/sync';

export interface SyncConfig {mode:'local'|'reports';directory:string;url?:string;token?:string;sourceId?:string;secret?:string;intervalMs?:number;}
export interface SyncContext {app:Express;readState:()=>State;requireAdmin:(req:Request)=>AdminUser;}
const fingerprint=(value:string)=>createHash('sha256').update(value).digest();
const equal=(left:string,right:string)=>timingSafeEqual(fingerprint(left),fingerprint(right));
function saveJson(filename:string,data:unknown){
  mkdirSync(dirname(filename),{recursive:true});const temporary=filename+'.'+randomUUID()+'.tmp';let fd:number|undefined;
  try {fd=openSync(temporary,'wx',0o600);writeFileSync(fd,JSON.stringify(data));fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(temporary,filename);}
  finally {if(fd!==undefined)closeSync(fd);try{unlinkSync(temporary);}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}}
}
export function attachReportSync(context:SyncContext,config:SyncConfig){
  const {app,readState,requireAdmin}=context;
  const store=new SnapshotStore(join(config.directory,config.mode==='reports'?'reports-current.json':'reports-outbox.json'),{sourceId:config.sourceId});
  const ackPath=join(config.directory,'reports-delivery.json');
  let busy=false,lastError='',lastAttempt:string|null=null,lastSuccess:string|null=null;
  const enabled=!!(config.url&&config.token&&config.sourceId&&config.secret);
  if(config.url){const url=new URL(config.url);if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('Die Berichtssynchronisation benötigt eine HTTPS-Adresse.');}
  if(config.mode==='local'&&[config.url,config.token,config.sourceId,config.secret].some(Boolean)&&!enabled)throw Error('Die Konfiguration der Berichtssynchronisation ist unvollständig.');
  if(enabled&&config.secret!.length<32)throw Error('Der Synchronisationsschlüssel ist zu kurz.');
  if(config.mode==='reports'&&(!config.token||config.token.length<32||!config.sourceId))throw Error('Berichtsempfänger benötigt Token und festgelegte Quelle.');
  if(config.token&&config.token.length<32)throw Error('Der Synchronisationstoken ist zu kurz.');
  const snapshot=()=>store.read();
  async function publish(){
    if(config.mode!=='local'||!enabled)throw Error('Berichtssynchronisation ist nicht eingerichtet.');
    if(busy)return {accepted:false,busy:true};busy=true;lastAttempt=new Date().toISOString();
    try {
      let prepared=store.read();let acknowledged=0;
      if(existsSync(ackPath)){const data=JSON.parse(readFileSync(ackPath,'utf8'));if(!Number.isSafeInteger(data.sequence)||data.sequence<0)throw Error('Ungültiger Synchronisationsstand.');acknowledged=data.sequence;lastSuccess=typeof data.lastSuccess==='string'?data.lastSuccess:null;}
      if(!prepared||prepared.sequence<=acknowledged){prepared=createReportSnapshot(readState(),{sourceId:config.sourceId!,sequence:(prepared?.sequence||0)+1,secret:config.secret!});store.accept(prepared);}
      const result=await publishSnapshot(prepared,{url:config.url!,token:config.token!});
      if(!result.ok)throw Error('Berichtsübertragung wurde nicht bestätigt.');
      lastSuccess=new Date().toISOString();saveJson(ackPath,{sequence:prepared.sequence,lastSuccess});lastError='';return {accepted:true,sequence:prepared.sequence};
    }catch{lastError='Der letzte gültige Berichtsstand bleibt erhalten. Übertragung wird erneut versucht.';throw Error(lastError);}finally{busy=false;}
  }
  const safe=(handler:(req:Request,res:Response,next:NextFunction)=>void)=>((req:Request,res:Response,next:NextFunction)=>{res.set('Cache-Control','no-store');try{handler(req,res,next);}catch(error){next(error);}});
  if(config.mode==='reports'){
    app.post('/api/v1/sync/ingest',(req,res,next)=>{
      if(!equal(req.header('Authorization')||'','Bearer '+config.token))return res.status(401).json({error:{code:'AUTH_REQUIRED',message:'Nicht freigegeben.'}});
      next();
    },express.json({limit:'16mb',strict:true}),safe((req,res)=>{
      try {const result=store.accept(req.body as ReportSnapshot);res.json({ok:true,...result});}
      catch {res.status(409).json({error:{code:'SNAPSHOT_REJECTED',message:'Der Berichtsstand ist ungültig oder veraltet.'}});}
    }));
  }
  app.get('/api/v1/sync/status',safe((req,res)=>{requireAdmin(req);res.json({enabled:config.mode==='reports'||enabled,mode:config.mode,busy,lastAttempt,lastSuccess,error:lastError,snapshotAt:store.read()?.createdAt||null});}));
  app.post('/api/v1/sync/publish',safe((req,res,next)=>{
    requireAdmin(req);
    if(config.mode!=='local')return void res.status(403).json({error:{code:'READ_ONLY',message:'Nur lesender Zugriff.'}});
    if(req.header('X-SVOG-Request')!=='1'||(req.header('Origin')&&req.header('Origin')!==`${req.protocol}://${req.get('host')}`)||req.header('Sec-Fetch-Site')==='cross-site')return void res.status(403).json({error:{code:'ORIGIN',message:'Die Anfrage ist nicht freigegeben.'}});
    if(!enabled)return void res.status(409).json({error:{code:'SYNC_DISABLED',message:'Die Online-Synchronisation ist noch nicht eingerichtet.'}});
    void publish().then(result=>res.json(result)).catch(next);
  }));
  const timer=config.mode==='local'&&enabled?setInterval(()=>void publish().catch(()=>{}),config.intervalMs??300000):undefined;
  timer?.unref();
  return {snapshot,publish,close:()=>{if(timer)clearInterval(timer);}};
}
