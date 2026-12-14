export const TIME_ZONE='Europe/Berlin';
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
export function berlinDay(value:string|Date=new Date()):string {
  const date=new Date(value);return Number.isFinite(date.getTime())?calendar.format(date):'';
}
