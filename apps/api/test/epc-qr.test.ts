import test from 'node:test';
import assert from 'node:assert/strict';
import {epcTransferPayload,createEpcQrCode} from '../src/epc-qr.js';
const payment={name:'Franz Mustermänn',iban:'DE71110220330123456789',bic:'BHBLDEHHXXX',amount:1230,reference:'G2026120001'};

test('EPC v002 payload keeps UTF-8 name, exact cents and unstructured invoice reference',()=>{
 assert.equal(epcTransferPayload(payment),'BCD\n002\n1\nSCT\nBHBLDEHHXXX\nFranz Mustermänn\nDE71110220330123456789\nEUR12.30\n\n\nG2026120001');
 assert.equal(epcTransferPayload({...payment,iban:'de71 1102 2033 0123 4567 89',bic:''})?.split('\n')[6],payment.iban);
 assert.equal(epcTransferPayload({...payment,amount:1})?.split('\n')[7],'EUR0.01');
 assert.equal(epcTransferPayload({...payment,amount:99999999999})?.split('\n')[7],'EUR999999999.99');
});
test('invalid payment data cannot produce a banking QR; manual invoice remains possible',()=>{
 for(const input of [{amount:0},{amount:-1},{amount:1.5},{amount:Number.NaN},{amount:100000000000},{iban:'DE00110220330123456789'},{iban:'TEST'},{bic:'bad-bic'},{name:''},{name:'x'.repeat(71)},{reference:''},{reference:'x'.repeat(141)},{name:'Bank\nInjected'},{reference:'Invoice\rInjected'}])assert.equal(epcTransferPayload({...payment,...input}),null,JSON.stringify(input));
 assert.ok(epcTransferPayload({...payment,name:'x'.repeat(70),reference:'x'.repeat(140)}));
 assert.equal(epcTransferPayload({...payment,name:'ä'.repeat(70),reference:'ü'.repeat(140)}),null,'UTF-8 byte limit is enforced');
});
test('QR uses byte mode, correction level M, white quiet zone and maximum version13',async()=>{
 const qr=await createEpcQrCode(payment);assert.ok(qr);assert.ok(qr.version<=13);assert.equal(qr.payload,epcTransferPayload(payment));assert.match(qr.svg,/<svg\b/);assert.match(qr.svg,/#ffffff/);assert.doesNotMatch(qr.svg,/href=|<image\b/);
 assert.equal(await createEpcQrCode({...payment,iban:'TEST'}),null);
 const longest=await createEpcQrCode({...payment,name:'A'.repeat(70),reference:'X'.repeat(140)});assert.ok(longest&&longest.version<=13);
});

test('331-byte EPC boundary fits version13 and any additional byte is rejected',async()=>{
 const base={...payment,name:'ä'.repeat(70),reference:'X'};const minimal=epcTransferPayload(base);assert.ok(minimal);const reference='X'.repeat(332-Buffer.byteLength(minimal,'utf8'));const exact={...base,reference};const payload=epcTransferPayload(exact);assert.ok(payload);assert.equal(Buffer.byteLength(payload,'utf8'),331);const qr=await createEpcQrCode(exact);assert.ok(qr&&qr.version===13);assert.equal(epcTransferPayload({...exact,reference:reference+'X'}),null);
});
