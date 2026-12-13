export const validPin=(pin:string)=>/^\d{4}$/.test(pin);
export function normalizeMemberNumber(value:string):string {
  const result=value.replace(/[\s-]/g,'');
  if(!/^\d{4,24}$/.test(result))throw Error('Bitte eine SV-Mitgliedsnummer mit 4 bis 24 Ziffern eingeben.');
  return result;
}
export const memberInitialPin=(value:string)=>normalizeMemberNumber(value).slice(-4);
