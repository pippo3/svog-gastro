import test from 'node:test';
import assert from 'node:assert/strict';
import {renderInvoicePdf,type PdfInvoiceSnapshot} from '../src/invoice-pdf.js';

test('offline invoice PDF embeds the logo and paginates long item lists',async()=>{
 const invoice:PdfInvoiceSnapshot={personId:'synthetic',personName:'Max Musterperson',month:'2026-11',issuedAt:'2026-12-19T12:00:00Z',dueOn:'2027-01-02',billing:{street:'Musterweg 1',postalCode:'12345',city:'Musterstadt'},number:'G2026120001',issuer:{name:'Synthetic Testverein',street:'Testweg 1',postalCode:'12345',city:'Teststadt',iban:'DE71110220330123456789',bic:'BHBLDEHHXXX'},testEnvironment:true,originalGross:200,paidBeforeIssue:0,total:200,previousInvoices:[],lines:[{bookingId:'b',position:0,date:'2026-11-15T12:00:00Z',name:'Mineralwasser',size:'0,5 l',quantity:2,unitPrice:100,originalGross:200,paidBeforeIssue:0,amount:200}]};
 const short=await renderInvoicePdf(invoice),text=short.toString('latin1');
 assert.equal(short.subarray(0,5).toString(),'%PDF-');
 assert.match(text,/\/Subtype \/Image\b/);
 // Testrechnungen sollen ohne halbtransparentes TEST-Wasserzeichen druckbar sein.
 assert.equal(/\/ca 0\.06\b/.test(text), false, 'Rechnungs-PDF enthält noch ein TEST-Wasserzeichen');
 assert.equal((text.match(/\/Type \/Page\b/g)??[]).length,1);
 const long=await renderInvoicePdf({...invoice,lines:Array.from({length:65},(_,n)=>({...invoice.lines[0],bookingId:'b'+n})),total:13000,originalGross:13000});
 assert.ok((long.toString('latin1').match(/\/Type \/Page\b/g)??[]).length>1);
});
