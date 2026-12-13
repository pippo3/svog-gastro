export interface DateRange { start: string; end: string; }
export interface DateBucket extends DateRange { label: string; }
export type PeriodPreset = 'month' | 'lastMonth' | 'quarter' | 'year' | 'lastYear' | 'custom';

export { berlinDay as dayKey } from './time.js';
import { berlinDay as dayKey } from './time.js';
export function parseDay(value: string): Date | null {
  if (!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value)) return null;
  const date = new Date(value+'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value ? date : null;
}
export function rangeError(range: DateRange): string {
  if (!parseDay(range.start) || !parseDay(range.end)) return 'Bitte ein gültiges Von- und Bis-Datum eingeben.';
  return range.start > range.end ? 'Das Von-Datum darf nicht nach dem Bis-Datum liegen.' : '';
}
export function withinRange(timestamp: string, range: DateRange): boolean {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return false;
  const key = dayKey(date);
  return key >= range.start && key <= range.end;
}
export function presetRange(preset: Exclude<PeriodPreset,'custom'>, now = new Date()): DateRange {
  const key=dayKey(now),y=Number(key.slice(0,4)),m=Number(key.slice(5,7))-1;
  if(preset==='year'||preset==='lastYear'){const year=y-(preset==='lastYear'?1:0);return {start:`${year}-01-01`,end:`${year}-12-31`};}
  const startMonth=preset==='quarter'?Math.floor(m/3)*3:m-(preset==='lastMonth'?1:0);
  return {start:dayKey(new Date(Date.UTC(y,startMonth,1,12))),end:dayKey(new Date(Date.UTC(y,startMonth+(preset==='quarter'?3:1),0,12)))};
}
export const rangeDays=(range: DateRange)=>Math.round((Date.parse(range.end+'T00:00:00Z')-Date.parse(range.start+'T00:00:00Z'))/86400000)+1;
function shiftDay(day: string, amount: number): string {const date=parseDay(day)!;date.setUTCDate(date.getUTCDate()+amount);return dayKey(date);}
export function previousRange(range: DateRange): DateRange {
  const length=rangeDays(range);return {start:shiftDay(range.start,-length),end:shiftDay(range.start,-1)};
}
export function previousYearRange(range: DateRange): DateRange {
  const shift=(key:string)=>{const d=parseDay(key)!,year=d.getUTCFullYear()-1,last=new Date(Date.UTC(year,d.getUTCMonth()+1,0,12)).getUTCDate();return dayKey(new Date(Date.UTC(year,d.getUTCMonth(),Math.min(d.getUTCDate(),last),12)));};
  return {start:shift(range.start),end:shift(range.end)};
}
export function rangeLabel(range: DateRange): string {
  const label=(key:string)=>parseDay(key)!.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'});
  return `${label(range.start)} – ${label(range.end)}`;
}
export function rangeBuckets(range: DateRange): DateBucket[] {
  const first=parseDay(range.start)!,last=parseDay(range.end)!,days=rangeDays(range),months=(last.getUTCFullYear()-first.getUTCFullYear())*12+last.getUTCMonth()-first.getUTCMonth()+1;
  if(days<=31)return Array.from({length:days},(_,i)=>{const day=shiftDay(range.start,i);return {start:day,end:day,label:parseDay(day)!.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit'})};});
  if(months<=24)return Array.from({length:months},(_,i)=>{const d=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+i,1,12));return {start:i===0?range.start:dayKey(d),end:i===months-1?range.end:dayKey(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0,12))),label:d.toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',month:'short',year:'2-digit'})};});
  const years=last.getUTCFullYear()-first.getUTCFullYear()+1,stride=Math.ceil(years/24),result:DateBucket[]=[];
  for(let year=first.getUTCFullYear();year<=last.getUTCFullYear();year+=stride){const endYear=Math.min(year+stride-1,last.getUTCFullYear());result.push({start:year===first.getUTCFullYear()?range.start:`${String(year).padStart(4,'0')}-01-01`,end:endYear===last.getUTCFullYear()?range.end:`${String(endYear).padStart(4,'0')}-12-31`,label:year===endYear?String(year):`${year}–${endYear}`});}
  return result;
}
