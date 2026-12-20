import QRCode from 'qrcode';

export interface EpcPayment {name:string;iban:string;bic?:string;amount:number;reference:string}
const MAX_PAYLOAD_BYTES=331;
/** Prüft die IBAN-Prüfziffer, ohne Zahlungsdaten extern zu übertragen. */
function validIban(iban:string):boolean {
  if(!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)||(iban.startsWith('DE')&&!/^DE[0-9]{20}$/.test(iban)))return false;
  let remainder=0;
  for(const char of iban.slice(4)+iban.slice(0,4))for(const digit of /[A-Z]/.test(char)?String(char.charCodeAt(0)-55):char)remainder=(remainder*10+Number(digit))%97;
  return remainder===1;
}
/** Erzeugt EPC069-12 v3.1 mit Version002 und UTF-8; ungeeignete Daten bleiben manuell zahlbar. */
export function epcTransferPayload(payment:EpcPayment):string|null {
  const name=payment.name.trim(),iban=payment.iban.replace(/\s/g,'').toUpperCase(),bic=(payment.bic??'').replace(/\s/g,'').toUpperCase(),reference=payment.reference.trim();
  if(!name||[...name].length>70||!reference||[...reference].length>140||/[\u0000-\u001f\u007f]/u.test(name+reference))return null;
  if(!validIban(iban)||(bic&&!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)))return null;
  // Bei fehlender BIC unterstützen wir ausdrücklich nur deutsche Konten.
  if(!bic&&!iban.startsWith('DE'))return null;
  if(!Number.isSafeInteger(payment.amount)||payment.amount<1||payment.amount>99999999999)return null;
  const euros=Math.floor(payment.amount/100)+'.'+String(payment.amount%100).padStart(2,'0');
  // Keine strukturierte RF-Referenz: Die Rechnungsnummer ist der freie Verwendungszweck.
  const payload=['BCD','002','1','SCT',bic,name,iban,'EUR'+euros,'','',reference].join('\n');
  return Buffer.byteLength(payload,'utf8')<=MAX_PAYLOAD_BYTES?payload:null;
}
/** Rendert lokal einen schwarzweißen GiroCode mit Fehlerkorrektur M und vier Modulen Ruhezone. */
export async function createEpcQrCode(payment:EpcPayment):Promise<{payload:string;svg:string;version:number}|null> {
  const payload=epcTransferPayload(payment);if(!payload)return null;
  const segments:QRCode.QRCodeSegment[]=[{data:Buffer.from(payload,'utf8'),mode:'byte'}];
  const symbol=QRCode.create(segments,{errorCorrectionLevel:'M'});
  if(symbol.version>13)return null;
  const svg=await QRCode.toString(segments,{type:'svg',version:symbol.version,errorCorrectionLevel:'M',margin:4,color:{dark:'#000000ff',light:'#ffffffff'}});
  return {payload,svg,version:symbol.version};
}
