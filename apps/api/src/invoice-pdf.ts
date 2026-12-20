import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createEpcQrCode } from './epc-qr.js';
import { berlinDay, type InvoicePreview } from '@svog/shared';

export interface PdfInvoiceIssuer {
  name:string; street:string; postalCode:string; city:string; email?:string; phone?:string;
  iban:string; bic?:string; bankName?:string; taxNumber?:string; representative?:string; creditorId?:string; clubNumber?:string;
}
export type PdfInvoiceSnapshot=InvoicePreview & {number:string;issuer:PdfInvoiceIssuer;testEnvironment:boolean;memberNumber?:string};
const require=createRequire(import.meta.url);
const pdfmake=require('pdfmake/build/pdfmake.js');
pdfmake.addVirtualFileSystem(require('pdfmake/build/vfs_fonts.js'));
const logo='data:image/png;base64,'+readFileSync(new URL('../assets/vereinslogo.png',import.meta.url)).toString('base64');
const mm=(value:number)=>value*72/25.4;
const ink='#1A3560', muted='#566171', rule='#D8DDE3';
const money=(value:number)=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(value/100);
const date=(value:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(value.length===10?value+'T12:00:00Z':value));
const month=(value:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',month:'long',year:'numeric'}).format(new Date(value+'-15T12:00:00Z'));

/** Erzeugt ein druckfreundliches A4-Original mit lokalem Logo und Fensteranschrift nach Form B. */
export async function renderInvoicePdf(s:PdfInvoiceSnapshot):Promise<Buffer>{
  const i=s.issuer;
  const paymentQr=await createEpcQrCode({name:i.name,iban:i.iban,bic:i.bic,amount:s.total,reference:s.number});
  const iban=i.iban.replace(/\s/g,'').replace(/(.{4})/g,'$1 ').trim();
  const footerColumn=(title:string,lines:(string|undefined)[])=>({width:'*',stack:[{text:title,bold:true,color:ink,fontSize:7,margin:[0,0,0,5]},...lines.filter(Boolean).map(text=>({text,margin:[0,0,0,2]}))]});
  const header=(page:number):any=>page===1?{stack:[
    {image:logo,fit:[mm(18),mm(23)],absolutePosition:{x:mm(25),y:mm(13)}},
    {text:'SV OG Kaufungen',fontSize:20,bold:true,color:ink,absolutePosition:{x:mm(49),y:mm(16)}},
    {text:'VEREINSVERPFLEGUNG · RECHNUNG',fontSize:8,characterSpacing:1.1,color:muted,absolutePosition:{x:mm(49),y:mm(26)}},
    {canvas:[{type:'line',x1:mm(25),y1:mm(39),x2:mm(190),y2:mm(39),lineWidth:0.6,lineColor:rule}],absolutePosition:{x:0,y:0}},
    // Form B: Anschriftfeld x20/y45, 85x45 mm; Text eingerückt auf x25.
    {columns:[{width:mm(80),text:`${i.name} · ${i.street} · ${i.postalCode} ${i.city}`,fontSize:6.3,lineHeight:1.1,color:muted}],absolutePosition:{x:mm(25),y:mm(48)}},
    {columns:[{width:mm(80),stack:[s.personName,s.billing?.street??'',`${s.billing?.postalCode??''} ${s.billing?.city??''}`,...(s.billing?.country&&!['DE','Deutschland','Germany'].includes(s.billing.country)?[s.billing.country]:[])].map(text=>({text})),fontSize:10,lineHeight:1.15}],absolutePosition:{x:mm(25),y:mm(63.5)}},
    {stack:[{text:'RECHNUNGSDATEN',fontSize:7,bold:true,color:muted,characterSpacing:0.7,margin:[0,0,0,8]},
      {text:s.number,fontSize:13,bold:true,color:ink,margin:[0,0,0,10]},
      {table:{widths:[mm(29),mm(33)],body:[['Rechnungsdatum',date(s.issuedAt)],['Leistungsmonat',month(s.month)],['Zahlbar bis',date(s.dueOn)],...(s.memberNumber?[['Mitgliedsnummer',s.memberNumber]]:[])]},fontSize:8.5,layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>2,paddingTop:()=>0,paddingBottom:()=>6}}],width:mm(62),absolutePosition:{x:mm(128),y:mm(48)}},
    {canvas:[105,210].map(y=>({type:'line',x1:mm(3),x2:mm(5),y1:mm(y),y2:mm(y),lineColor:'#9AA3AE',lineWidth:0.4})),absolutePosition:{x:0,y:0}}
  ]}:{columns:[{image:logo,fit:[mm(9),mm(11)]},{text:`SV OG Kaufungen · Rechnung ${s.number}`,fontSize:9,color:muted,margin:[12,7,0,0]}],margin:[mm(25),mm(10),mm(20),0]};
  const itemRows=s.lines.map((l,n)=>[
    {text:String(n+1),color:muted},
    {stack:[{text:`${l.name}${l.size?' · '+l.size:''}`,bold:true},{text:`${date(l.date)} · Leistungsmonat ${month(berlinDay(l.date).slice(0,7))}`,fontSize:7.5,color:muted,margin:[0,2,0,0]}]},
    {text:String(l.quantity),alignment:'right'},
    {text:money(l.unitPrice),alignment:'right'},
    {text:money(l.originalGross),alignment:'right'}
  ]);
  const content:any[]=[
    {text:'',margin:[0,0,0,mm(60)]},
    {columns:[{text:'Rechnung',fontSize:19,bold:true,color:ink},{text:`Verzehrabrechnung bis ${month(s.month)}`,fontSize:10,color:muted,alignment:'right',margin:[0,6,0,0]}],margin:[0,0,0,14]},
    {table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:true,widths:[20,'*',35,58,65],body:[['Pos.','Bezeichnung / Leistungstag','Menge','Einzelpreis','Gesamt'].map((text,n)=>({text,bold:true,color:ink,fontSize:8,alignment:n>1?'right':'left'})),...itemRows]},layout:{hLineWidth:(n:number)=>n===1?0.8:n>1?0.35:0,vLineWidth:()=>0,hLineColor:(n:number)=>n===1?ink:rule,paddingLeft:()=>5,paddingRight:()=>5,paddingTop:()=>6,paddingBottom:()=>6},margin:[-5,0,-5,8]},
    {unbreakable:true,stack:[
      {columns:[{width:'*',text:''},{width:265,table:{widths:['*',80],body:[
        [{text:'Verzehr gesamt',color:muted},{text:money(s.originalGross),alignment:'right'}],
        [{text:'Bereits bezahlt / verrechnet',color:muted},{text:money(-s.paidBeforeIssue),alignment:'right'}],
        [{text:'Rechnungsbetrag',bold:true,fontSize:13,color:ink},{text:money(s.total),bold:true,fontSize:15,color:ink,alignment:'right'}]
      ]},layout:{hLineWidth:(n:number)=>n===2?0.8:0,vLineWidth:()=>0,hLineColor:()=>ink,paddingTop:(n:number)=>n===2?8:4,paddingBottom:()=>6,paddingLeft:()=>0,paddingRight:()=>0}}]},
      {text:'Gemäß §19 UStG wird keine Umsatzsteuer berechnet.',fontSize:8.5,color:muted,margin:[0,6,0,9]},
      {columns:[{width:'*',stack:[
        {text:'Zahlung per Überweisung',fontSize:11,bold:true,color:ink,margin:[0,0,0,5]},
        {text:`Bitte überweisen Sie ${money(s.total)} bis zum ${date(s.dueOn)} auf das folgende Vereinskonto.`,margin:[0,0,0,6]},
        {table:{widths:[85,'*'],body:[['Bank',i.bankName??''],['IBAN',iban],[{text:'Verwendungszweck',bold:true},{text:s.number,bold:true,color:ink}]]},fontSize:9,layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>10,paddingTop:()=>2,paddingBottom:()=>2}},
        ...(paymentQr?[{text:'Mit Banking-App scannen. Teilzahlungen bitte vom Betrag abziehen.',fontSize:7.5,color:muted,margin:[0,8,0,0]}]:[])
      ]},...(paymentQr?[{width:mm(34),stack:[{text:'GiroCode',fontSize:7,color:muted,alignment:'center',margin:[0,0,0,2]},{svg:paymentQr.svg,width:mm(32)}]}]:[])],columnGap:16}
    ]}
  ];
  if(s.previousInvoices.length)content.push({unbreakable:s.previousInvoices.length<=3,stack:[{text:'Frühere offene Rechnungen',fontSize:10,bold:true,color:ink,margin:[0,8,0,4]},
    {text:'Nur zur Information: Diese Restbeträge sind nicht im neuen Rechnungsbetrag enthalten.',fontSize:8.5,color:muted,margin:[0,0,0,4]},
    {table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:true,widths:['*',110,90],body:[['Rechnungsnummer','Leistungsmonat','Noch offen'].map((text,n)=>({text,bold:true,fontSize:8,color:ink,alignment:n===2?'right':'left'})),...s.previousInvoices.map(v=>[v.number,month(v.month),{text:money(v.open),alignment:'right'}])]},fontSize:9,layout:'lightHorizontalLines'}]});
  const definition:any={pageSize:'A4',pageMargins:[mm(25),mm(32),mm(20),mm(42)],defaultStyle:{font:'Roboto',fontSize:9.5,lineHeight:1.2,color:'#202A36'},
    info:{title:`Rechnung ${s.number}`,author:i.name,subject:`Leistungsmonat ${s.month}`},background:(page:number)=>page===1?header(1):null,header:(page:number)=>page>1?header(page):null,content,
    footer:(page:number,pages:number)=>({margin:[mm(25),mm(4),mm(20),0],stack:[
      {canvas:[{type:'line',x1:0,y1:0,x2:mm(165),y2:0,lineWidth:0.6,lineColor:rule}],margin:[0,0,0,10]},
      {columns:[footerColumn('VEREIN',[i.name,i.street,`${i.postalCode} ${i.city}`,i.representative,i.clubNumber&&`Vereins-Nr. ${i.clubNumber}`]),footerColumn('KONTAKT',[i.phone,i.email,i.creditorId&&`Gläubiger-ID: ${i.creditorId}`,i.taxNumber&&`Steuernummer: ${i.taxNumber}`]),footerColumn('BANKVERBINDUNG',[i.bankName,`IBAN: ${iban}`,i.bic&&`BIC: ${i.bic}`])],columnGap:16,fontSize:7,lineHeight:1.1,color:muted},
      {text:`${s.number} · Seite ${page} von ${pages}`,fontSize:7,color:muted,alignment:'right',margin:[0,9,0,0]}
    ]})};
  if(s.testEnvironment)definition.watermark={text:'TEST',color:'gray',opacity:0.06,bold:true};
  return Buffer.from(await pdfmake.createPdf(definition).getBuffer());
}
