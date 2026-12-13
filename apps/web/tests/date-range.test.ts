import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayKey,rangeError,withinRange,presetRange,previousRange,previousYearRange,rangeDays,rangeBuckets} from '../src/app/date-range.ts';
test('presets include quarters, previous months and complete years',()=>{
 const now=new Date(2026,0,12,12);assert.deepEqual(presetRange('lastMonth',now),{start:'2025-12-01',end:'2025-12-31'});assert.deepEqual(presetRange('quarter',now),{start:'2026-01-01',end:'2026-03-31'});assert.deepEqual(presetRange('lastYear',now),{start:'2025-01-01',end:'2025-12-31'});
});
test('invalid dates, impossible leap days and reversed ranges rejected',()=>{assert(rangeError({start:'2026-02-29',end:'2026-03-01'}));assert(rangeError({start:'2026-03-02',end:'2026-03-01'}));assert(rangeError({start:'',end:''}));assert.equal(rangeError({start:'2024-02-29',end:'2024-02-29'}),'');});
test('both inclusive date boundaries use the local day of an actual timestamp',()=>{const r={start:'2026-03-01',end:'2026-03-31'};assert(withinRange(new Date(2026,2,1,0,0,0).toISOString(),r));assert(withinRange(new Date(2026,2,31,23,59,59).toISOString(),r));assert(!withinRange(new Date(2026,3,1,0,0,0).toISOString(),r));assert(!withinRange('invalid',r));});
test('previous range is contiguous and equal in calendar days across DST',()=>{const r={start:'2026-03-01',end:'2026-03-31'},p=previousRange(r);assert.deepEqual(p,{start:'2026-01-29',end:'2026-02-28'});assert.equal(rangeDays(p),rangeDays(r));assert.equal(rangeDays({start:'2026-03-28',end:'2026-03-30'}),3);});
test('previous year clamps leap day to February 28',()=>{assert.deepEqual(previousYearRange({start:'2024-02-29',end:'2024-03-31'}),{start:'2023-02-28',end:'2023-03-31'});});
test('chart buckets honor exact limits and keep long ranges bounded',()=>{const q={start:'2026-01-15',end:'2026-03-21'},b=rangeBuckets(q);assert.equal(b.length,3);assert.equal(b[0].start,q.start);assert.equal(b[2].end,q.end);assert.equal(b[0].end,'2026-01-31');assert.equal(rangeBuckets({start:'2024-02-28',end:'2024-03-01'}).length,3);const long=rangeBuckets({start:'1900-01-01',end:'2100-12-31'});assert(long.length<=24);assert.equal(long.at(-1)!.end,'2100-12-31');});
