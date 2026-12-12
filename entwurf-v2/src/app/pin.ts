export interface PinCredential { version: 1; salt: string; hash: string; iterations: number; }
export const PIN_ITERATIONS = 100000;
export const validPin = (pin: string) => /^[0-9]{4}$/.test(pin);
export function normalizeMemberNumber(value: string): string {
  const number=value.trim().replace(/[\s-]/g,'');
  if(!/^[0-9]{4,20}$/.test(number))throw Error('Bitte eine SV-Mitgliedsnummer mit mindestens vier Ziffern eingeben.');
  return number;
}
export const memberInitialPin=(number:string)=>normalizeMemberNumber(number).slice(-4);
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const unhex=(value:string)=>Uint8Array.from(value.match(/../g)!,part=>parseInt(part,16));
export function isPinCredential(value:unknown):value is PinCredential {
  const c=value as PinCredential|undefined;
  return !!c&&c.version===1&&c.iterations===PIN_ITERATIONS&&/^[a-f0-9]{32}$/.test(c.salt)&&/^[a-f0-9]{64}$/.test(c.hash);
}
async function derive(pin:string,salt:Uint8Array):Promise<string>{
  if(!globalThis.crypto?.subtle)throw Error('Die PIN-Funktion benötigt einen sicheren Browserkontext (localhost oder HTTPS).');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:salt as Uint8Array<ArrayBuffer>,iterations:PIN_ITERATIONS,hash:'SHA-256'},key,256);
  return hex(new Uint8Array(bits));
}
export async function createPinCredential(pin:string):Promise<PinCredential>{
  if(!validPin(pin))throw Error('Der PIN muss aus genau vier Ziffern bestehen.');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  return {version:1,salt:hex(salt),hash:await derive(pin,salt),iterations:PIN_ITERATIONS};
}
export async function verifyPinCredential(pin:string,credential:unknown):Promise<boolean>{
  if(!validPin(pin)||!isPinCredential(credential))return false;
  const actual=await derive(pin,unhex(credential.salt));let difference=0;
  for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^credential.hash.charCodeAt(i);
  return difference===0;
}
