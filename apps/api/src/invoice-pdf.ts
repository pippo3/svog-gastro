import { createRequire } from 'node:module';
import {berlinDay,type InvoicePreview} from '@svog/shared';

export interface PdfInvoiceIssuer {
  name:string; street:string; postalCode:string; city:string; email?:string; phone?:string;
  iban:string; bic?:string; bankName?:string; taxNumber?:string; representative?:string; creditorId?:string; clubNumber?:string;
}
export type PdfInvoiceSnapshot=InvoicePreview & {number:string;issuer:PdfInvoiceIssuer;testEnvironment:boolean;memberNumber?:string};
const require=createRequire(import.meta.url);
const pdfmake=require('pdfmake/build/pdfmake.js');
pdfmake.addVirtualFileSystem(require('pdfmake/build/vfs_fonts.js'));
const money=(value:number)=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(value/100);
const date=(value:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin'}).format(new Date(value.length===10?value+'T12:00:00Z':value));

/** Produces the complete offline document once; callers archive these original bytes. */
export async function renderInvoicePdf(s:PdfInvoiceSnapshot):Promise<Buffer>{
  const i=s.issuer;
  const footerColumns=[
    [i.name,i.street,`${i.postalCode} ${i.city}`,i.representative&&`Vertretung: ${i.representative}`,i.clubNumber&&`Vereinsnummer: ${i.clubNumber}`],
    [i.phone&&`Telefon: ${i.phone}`,i.email,i.taxNumber&&`Steuernummer: ${i.taxNumber}`,i.creditorId&&`Gläubiger-ID: ${i.creditorId}`],
    [i.bankName,`IBAN: ${i.iban}`,i.bic&&`BIC: ${i.bic}`]
  ].map(lines=>({stack:lines.filter(Boolean).map(text=>({text,margin:[0,0,0,3]})),width:'*'}));
  const rows=s.lines.map(l=>[
    {text:[`${date(l.date)} · ${l.name}${l.size?' '+l.size:''}`,{text:`\nLeistungsmonat ${berlinDay(l.date).slice(0,7)}`,fontSize:8,color:'#444444'}]},
    {text:String(l.quantity),alignment:'right'},
    {text:money(l.unitPrice),alignment:'right'},
    {text:money(l.originalGross),alignment:'right'}
  ]);
  const content:any[]=[
    {text:`${i.name} · ${i.street} · ${i.postalCode} ${i.city}`,fontSize:8,margin:[0,0,0,16]},
    {columns:[
      {width:'*',stack:[s.personName,s.billing?.street??'',`${s.billing?.postalCode??''} ${s.billing?.city??''}`,s.billing?.country??''].filter(Boolean)},
      {width:190,stack:[{text:'RECHNUNG',bold:true,fontSize:17,margin:[0,0,0,10]},`Rechnungsnummer: ${s.number}`,`Rechnungsdatum: ${date(s.issuedAt)}`,`Leistungsmonat: ${s.month}`,s.memberNumber?`Mitgliedsnummer: ${s.memberNumber}`:''].filter(Boolean)}
    ],margin:[0,0,0,35]},
    {text:'Wir berechnen Ihnen folgende Verzehrleistungen:',margin:[0,0,0,12]},
    {table:{headerRows:1,dontBreakRows:true,widths:['*',42,68,72],body:[
      ['Bezeichnung','Menge','Preis','Gesamt'].map((text,index)=>({text,bold:true,alignment:index?'right':'left'})),...rows
    ]},layout:{hLineWidth:(n:number)=>n===0?0:0.5,vLineWidth:()=>0,hLineColor:()=>'#000000',paddingTop:()=>7,paddingBottom:()=>7},margin:[0,0,0,16]},
    {columns:[{width:'*',text:''},{width:240,table:{widths:['*',85],body:[
      ['Verzehr gesamt',{text:money(s.originalGross),alignment:'right'}],
      ['Bereits bezahlt / verrechnet',{text:money(-s.paidBeforeIssue),alignment:'right'}],
      [{text:'Rechnungsbetrag',bold:true},{text:money(s.total),bold:true,alignment:'right'}]
    ]},layout:'noBorders'}]},
    {text:'Gemäß §19 UStG wird keine Umsatzsteuer berechnet.',fontSize:9,margin:[0,16,0,14]},
    {text:`Bitte überweisen Sie ${money(s.total)} bis zum ${date(s.dueOn)}.\nVerwendungszweck: ${s.number}`,margin:[0,0,0,16]}
  ];
  if(s.previousInvoices.length)content.push({text:'Frühere offene Rechnungen (nur zur Information)',bold:true,margin:[0,10,0,6]},
    {text:'Die folgenden Restbeträge sind im Rechnungsbetrag oben nicht enthalten.',fontSize:9,margin:[0,0,0,6]},
    {table:{headerRows:1,widths:['*',100,90],body:[['Rechnungsnummer','Leistungsmonat','Offener Betrag'],...s.previousInvoices.map(v=>[v.number,v.month,{text:money(v.open),alignment:'right'}])]},layout:'lightHorizontalLines'});
  const definition:any={pageSize:'A4',pageMargins:[45,45,45,125],defaultStyle:{font:'Roboto',fontSize:10,color:'#000000'},
    info:{title:`Rechnung ${s.number}`,author:i.name,subject:`Leistungsmonat ${s.month}`},content,
    footer:(page:number,pages:number)=>({margin:[45,12,45,0],stack:[{canvas:[{type:'line',x1:0,y1:0,x2:505,y2:0,lineWidth:0.5}],margin:[0,0,0,9]},{columns:footerColumns,fontSize:7},{text:`${s.number} · Seite ${page} von ${pages}`,fontSize:7,alignment:'right',margin:[0,7,0,0]}]})};
  if(s.testEnvironment)definition.watermark={text:'TEST',color:'gray',opacity:0.12,bold:true};
  const bytes=await pdfmake.createPdf(definition).getBuffer();
  return Buffer.from(bytes);
}