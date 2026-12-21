import { randomUUID } from 'node:crypto';
import type SQLite from 'better-sqlite3';
import { berlinDay } from '@svog/shared';
import { repository } from './db/database.js';
import { createInvoiceService, type InvoiceIssuer } from './invoices.js';
/** Erstellt ausschließlich in einer leeren Testdatenbank nachvollziehbare Monatsfälle. */
export async function seedTestScenario(db: SQLite.Database, options: {issuer: InvoiceIssuer; now?: Date; testEnvironment: boolean}) {
  if(options.testEnvironment !== true) throw Error('Testdaten sind ausschließlich in der Testumgebung erlaubt.');
  for(const table of ['bookings','booking_lines','payments','reversals','invoices','invoice_claims','invoice_counters','payment_invoice_links']) {
    if((db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as {n:number}).n) throw Error('Testdatenbank enthält bereits Finanzdaten; keine Änderung vorgenommen.');
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='test_scenarios'").get()) {
    if(db.prepare('SELECT 1 FROM test_scenarios LIMIT 1').get()) throw Error('Testszenario wurde bereits angelegt.');
  }
  const state=repository(db).state(), people=state.people.filter(/** Wählt nur aktive Stammsätze für neue synthetische Testfälle. @param p - Historischer Personenstammsatz. @returns Wahr für nicht gelöschte Personen. */ p=>!p.deleted).slice(0,3), article=state.articles.find(a=>a.active && a.price>0);
  if(people.length<3 || !article) throw Error('Mindestens drei vorhandene Personen und ein aktiver Artikel mit positivem Preis werden benötigt.');
  const now=options.now??new Date(), current=berlinDay(now.toISOString()).slice(0,7), [year,month]=current.split('-').map(Number);
  const months=[3,2,1].map(offset=>new Date(Date.UTC(year,month-1-offset,15)).toISOString().slice(0,7));
  const timestamp=(m:string,day=10)=>`${m}-${String(day).padStart(2,'0')}T12:00:00.000Z`;
  const summary={label:`TEST · ${months.join(' / ')}`,months,personIds:people.map(p=>p.id),invoiceId:''};
  db.exec('SAVEPOINT seed_test_scenario');
  try {
    const repo=repository(db);
    const book=(personId:string,m:string)=>repo.booking({id:randomUUID(),personId,date:timestamp(m),status:'posted',note:'TEST',lines:[{articleId:article.id,name:article.name,size:article.size,category:article.category,price:article.price,quantity:4}]});
    const pay=(personId:string,m:string,amount:number)=>db.prepare('INSERT INTO payments(id,person_id,date,amount,actor,method) VALUES(?,?,?,?,?,?)').run(randomUUID(),personId,timestamp(m,20),amount,'TEST','cash');
    book(people[0].id,months[0]);
    const issueAt=new Date(timestamp(months[1],1));
    const svc=createInvoiceService(db,{issuer:options.issuer,testEnvironment:true,now:()=>issueAt});
    if(!svc.billing(people[0].id)) svc.saveBilling(people[0].id,{street:'Testanschrift 1',postalCode:'00000',city:'Testort',country:'Deutschland'});
    summary.invoiceId=(await svc.issue(people[0].id,months[0],randomUUID(),'TEST')).id;
    pay(people[0].id,months[1],article.price);
    book(people[0].id,months[1]); book(people[0].id,months[2]);
    for(const m of months) book(people[1].id,m);
    pay(people[1].id,months[0],article.price*4);
    for(const m of months) {book(people[2].id,m);pay(people[2].id,m,article.price*4);}
    db.exec('CREATE TABLE IF NOT EXISTS test_scenarios(id TEXT PRIMARY KEY, created_at TEXT NOT NULL, summary TEXT NOT NULL)');
    db.prepare('INSERT INTO test_scenarios VALUES(?,?,?)').run('completed-months-v1',now.toISOString(),JSON.stringify(summary));
    db.exec('RELEASE seed_test_scenario');
    return summary;
  } catch(error) {db.exec('ROLLBACK TO seed_test_scenario');db.exec('RELEASE seed_test_scenario');throw error;}
}
