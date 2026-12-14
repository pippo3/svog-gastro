import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validPin,memberInitialPin,normalizeMemberNumber} from '../src/pin.ts';
test('four digit PINs including leading zeros and member initial PIN are usable',()=>{
 for(const value of ['0000','0007','1234','9999'])assert.equal(validPin(value),true,value);
 for(const value of ['123','12345','12a4',' 1234'])assert.equal(validPin(value),false,value);
 assert.equal(memberInitialPin('12340007'),'0007');
 assert.equal(normalizeMemberNumber(' 0012 3456 '),'00123456');
 assert.equal(memberInitialPin('1234-0009'),'0009');
 assert.throws(()=>normalizeMemberNumber('abcd1234'));
});
