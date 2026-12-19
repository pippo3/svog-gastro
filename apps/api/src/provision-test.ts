import SQLite from 'better-sqlite3';
import {openSync,closeSync,chmodSync,readFileSync,realpathSync,lstatSync} from 'node:fs';
import {resolve,dirname,basename,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openDatabase} from './db/database.js';
import {seedTestScenario} from './test-scenario.js';
import type {InvoiceIssuer} from './invoices.js';
/** Creates a NEW test DB only. A failed provision is retained for inspection, never overwritten. */
export async function provisionTest(options:{source:string;target:string;issuer:InvoiceIssuer;testEnvironment:boolean;now?:Date}){
 if(options.testEnvironment!==true)throw Error('Explicit --test authorization required.');
 const source=realpathSync(options.source),parent=realpathSync(dirname(resolve(options.target))),target=resolve(parent,basename(options.target));
 if(!parent.split(sep).includes('svog-gastro-test'))throw Error('Target must be inside an explicit svog-gastro-test directory.');
 if(source===target||lstatSync(parent).isSymbolicLink())throw Error('Unsafe test destination.');
 const input=new SQLite(source,{readonly:true,fileMustExist:true});
 let db:ReturnType<typeof openDatabase>|undefined;
 try{
  // Exclusive file creation rejects existing files and symlinks before migrations or writes.
  const fd=openSync(target,'wx',0o600);closeSync(fd);chmodSync(target,0o600);
  db=openDatabase(target);
  input.exec('BEGIN');
  try{db.transaction(()=>{
   for(const table of ['people','articles','users','billing_profiles']){
    const columns=(db!.prepare(`PRAGMA table_info(${table})`).all() as {name:string}[]).map(c=>c.name);
    const available=new Set((input.prepare(`PRAGMA table_info(${table})`).all() as {name:string}[]).map(c=>c.name));
    if(!available.size){if(table==='billing_profiles')continue;throw Error('Source master schema missing.');}
    if(columns.some(c=>!available.has(c)))throw Error('Source master schema does not match release.');
    const names=columns.map(c=>'"'+c.replaceAll('"','""')+'"').join(',');
    const insert=db!.prepare(`INSERT INTO ${table} (${names}) VALUES (${columns.map(()=>'?').join(',')})`);
    for(const row of input.prepare(`SELECT ${names} FROM ${table}`).all() as Record<string,unknown>[])insert.run(...columns.map(c=>row[c]));
   }
  }).immediate();}finally{input.exec('ROLLBACK');}
  const summary=await seedTestScenario(db,{issuer:options.issuer,testEnvironment:true,now:options.now});
  db.pragma('wal_checkpoint(TRUNCATE)');return summary;
 }finally{db?.close();input.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2),allowed=new Set(['--test','--source','--target','--issuer']);
 const values:Record<string,string>={};let test=false;
 for(let n=0;n<args.length;n++){const arg=args[n];if(!allowed.has(arg))throw Error('Unknown argument');if(arg==='--test'){test=true;continue;}if(values[arg]||!args[n+1]||args[n+1].startsWith('--'))throw Error('Invalid arguments');values[arg]=args[++n];}
 if(!test||!values['--source']||!values['--target']||!values['--issuer'])throw Error('Usage: provision-test --test --source DB --target NEW_TEST_DB --issuer PRIVATE_JSON');
 const issuer=JSON.parse(readFileSync(values['--issuer'],'utf8')) as InvoiceIssuer;
 for(const field of ['name','street','postalCode','city','iban'] as const)if(typeof issuer[field]!=='string'||!issuer[field].trim())throw Error('Invalid private issuer configuration');
 await provisionTest({source:values['--source'],target:values['--target'],issuer,testEnvironment:true});
 console.log('TEST instance created with synthetic financial movements. Production unchanged.');
}