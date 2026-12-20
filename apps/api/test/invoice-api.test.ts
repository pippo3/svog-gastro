import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import request from 'supertest';
import {createApplication,createAdmin} from '../src/app.js';
const password='invoice-test-long-password';
test('invoice API protects private profiles and archives idempotent original PDFs',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'svog-invoice-api-'));
 const f=createApplication({database:join(dir,'test.db'),invoicing:{name:'Testverein',street:'Teststraße 1',postalCode:'00000',city:'Teststadt',iban:'DE71110220330123456789',bic:'BHBLDEHHXXX'}});
 try{
 createAdmin(f.database,{username:'board',displayName:'Vorstand',role:'board',password});
 const agent=request.agent(f.app),headers={'X-SVOG-Request':'1'};
 const login=await agent.post('/api/v1/auth/login').set(headers).send({username:'board',password});assert.equal(login.status,200);
 const csrf=login.body.csrfToken;
 const person=await agent.post('/api/v1/people').set(headers).set('X-CSRF-Token',csrf).send({first:'Ada',last:'Synthetic',kind:'member',memberNumber:'12345678'});assert.equal(person.status,200);
 const id=person.body.result.id,path='/api/v1/admin/people/'+id+'/billing';
 assert.equal((await request(f.app).get(path)).status,401);
 assert.equal((await request(f.app).get('/api/v1/admin/invoices')).status,401);
 const profile={street:'Private Teststraße 2',postalCode:'00000',city:'Teststadt',email:''};
 assert.equal((await agent.patch(path).set(headers).send(profile)).status,403);
 assert.equal((await agent.patch(path).set(headers).set('X-CSRF-Token',csrf).send(profile)).status,200);
 assert.doesNotMatch(JSON.stringify((await request(f.app).get('/api/v1/bootstrap')).body),/Private Teststraße/);
 const article=await agent.post('/api/v1/articles').set(headers).set('X-CSRF-Token',csrf).send({name:'Wasser',size:'0,5 l',category:'Getraenk',price:150});assert.equal(article.status,200);
 const a=article.body.result;
 assert.equal((await request(f.app).post('/api/v1/bookings').set(headers).set('Idempotency-Key',crypto.randomUUID()).send({personId:id,items:[{articleId:a.id,quantity:2}],expectedPrices:{[a.id]:150}})).status,200);
 const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit'}).format(new Date());
 const preview=(await agent.get('/api/v1/admin/invoices/preview').query({personId:id,month})).body;
 const key=crypto.randomUUID(),issue=()=>agent.post('/api/v1/admin/invoices').set(headers).set('X-CSRF-Token',csrf).set('Idempotency-Key',key).send({personId:id,month,previewToken:preview.previewToken});
 const issued=await issue();assert.equal(issued.status,200);assert.equal(issued.body.invoice.total,300);
 assert.equal((await issue()).body.invoice.id,issued.body.invoice.id);
 const pdfPath='/api/v1/admin/invoices/'+issued.body.invoice.id+'/pdf';
 const first=await agent.get(pdfPath),second=await agent.get(pdfPath);assert.equal(first.status,200);assert.match(first.headers['content-type'],/application\/pdf/);assert.equal(first.headers['cache-control'],'no-store');assert.deepEqual(first.body,second.body);
 const receipt=await agent.post('/api/v1/payments').set(headers).set('X-CSRF-Token',csrf).set('Idempotency-Key',crypto.randomUUID()).send({personId:id,invoiceId:issued.body.invoice.id,amount:100,method:'bank',receivedOn:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date())});assert.equal(receipt.status,200);assert.equal((await agent.get('/api/v1/admin/invoices/'+issued.body.invoice.id)).body.open,200);assert.deepEqual((await agent.get(pdfPath)).body,first.body,'Archived QR and original amount stay unchanged after partial receipt');
 assert.equal((await request(f.app).get(pdfPath)).status,401);
 }finally{f.close();rmSync(dir,{recursive:true,force:true});}
});
test('bootstrap explicitly identifies test and production environments',async()=>{
 for(const testEnvironment of [true,false,undefined]){
  const instance=createApplication({database:':memory:',testEnvironment});
  try{const response=await request(instance.app).get('/api/v1/bootstrap');assert.equal(response.status,200);assert.equal(response.body.testEnvironment,testEnvironment===true);}finally{instance.close();}
 }
});
