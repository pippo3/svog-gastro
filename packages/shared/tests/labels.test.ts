import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paymentLabel} from '../src/domain.ts';
test('payment labels retain correct German unicode',()=>{assert.equal(paymentLabel({id:'x',personId:'p',date:'2026-12-13T12:00:00Z',amount:100,actor:'Kasse',method:'bank'}),'Banküberweisung');});
