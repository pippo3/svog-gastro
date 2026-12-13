import type { Content, CustomTableLayout, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import type { MonthlyReceipt } from './monthly-receipt';
import { RECEIPT_TIME_ZONE } from './monthly-receipt';

const money=(n:number)=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);
const date=(value:string)=>new Date(value.length===10?value+'T12:00:00Z':value).toLocaleDateString('de-DE',{timeZone:RECEIPT_TIME_ZONE,day:'2-digit',month:'2-digit',year:'numeric'});
const dateTime=(value:string)=>new Date(value).toLocaleString('de-DE',{timeZone:RECEIPT_TIME_ZONE,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const navy='#1A3560',ink='#0D1A2E',muted='#48526A',cream='#FFFFFF',sand='#48526A',line='#E3DED5';
const tableLayout:CustomTableLayout={hLineWidth:i=>i===0?0:0.5,vLineWidth:()=>0,hLineColor:()=>line,paddingLeft:()=>8,paddingRight:()=>8,paddingTop:()=>2.5,paddingBottom:()=>2.5,fillColor:i=>i===0?cream:null};
const head=(text:string,right=false):TableCell=>({text,bold:true,color:navy,fontSize:8.5,alignment:right?'right':'left'});
const stampWidth=62.5*72/25.4,stampHeight=20*72/25.4;

export function receiptDocument(report:MonthlyReceipt,logo:string):TDocumentDefinitions {
  const payerRows:TableCell[][]=report.payers.map(p=>[{text:p.name,bold:true},p.kind==='member'?'Mitglied':'Gast',{text:money(p.consumed),alignment:'right'},{text:money(p.paid),alignment:'right',bold:true}]);
  if(!payerRows.length)payerRows.push([{text:'Keine Barzahlungseingänge in diesem Monat.',colSpan:4,color:muted,margin:[0,8,0,8]},{},{},{}]);
  const content:Content[]=[
    {columns:[{width:'*',stack:[{text:'SV OG Kaufungen 1951 e.V.',fontSize:10,bold:true,color:navy,margin:[0,0,0,4]},{text:'Einnahmenbeleg Gastronomie',fontSize:22,bold:true,color:navy},{text:report.monthLabel,fontSize:14,color:muted,margin:[0,4,0,0]}]},{image:logo,width:43}],columnGap:20,margin:[0,0,0,10]},
    {columns:[{text:[{text:'Belegreferenz: ',bold:true},report.reference]},{text:'Erstellt: '+dateTime(report.createdAt),alignment:'right'}],fontSize:8.5,color:muted,margin:[0,0,0,5]},
    {columns:[{text:'Zahlungszeitraum: '+date(report.start)+' bis '+date(report.end)+' (einschließlich)'},{text:'Erstellt durch: '+report.createdBy,alignment:'right'}],fontSize:8.5,color:muted,margin:[0,0,0,10]},
    {table:{widths:['*',100,100],body:[[{stack:[{text:'TATSÄCHLICH BAR EINGEGANGEN',fontSize:8,color:sand,bold:true},{text:money(report.totalCash),fontSize:25,bold:true,color:ink,margin:[0,7,0,0]}],fillColor:cream},{stack:[{text:'Zahlende Personen',fontSize:8,color:sand},{text:String(report.payers.length),fontSize:22,bold:true,color:ink,margin:[0,9,0,0]}],fillColor:cream},{stack:[{text:'Zahlungsvorgänge',fontSize:8,color:sand},{text:String(report.paymentCount),fontSize:22,bold:true,color:ink,margin:[0,9,0,0]}],fillColor:cream}]]},layout:{hLineWidth:()=>0.5,hLineColor:()=>line,vLineWidth:()=>0,paddingLeft:()=>12,paddingRight:()=>12,paddingTop:()=>8,paddingBottom:()=>8},margin:[0,0,0,12]},
    // Reserve the stamp before any variable-length table so it always stays on page one.
    {columns:[{width:'*',text:'Die Einnahmensumme enthält ausschließlich erfasste Barzahlungen mit Zahlungsdatum in diesem Monat. Zahlungen für Verzehr aus Vormonaten sind enthalten. Verzehr ohne Zahlung und Banküberweisungen erhöhen diese Bargeldsumme nicht.',fontSize:9,color:muted,lineHeight:1.25},{width:stampWidth,stack:[{text:'Buchungsstempel',fontSize:8,color:muted,margin:[0,0,0,5]},{canvas:[{type:'rect',x:0,y:0,w:stampWidth,h:stampHeight,lineWidth:0.5,lineColor:line}]}]}],columnGap:24,unbreakable:true,margin:[0,0,0,10]},
    {text:'1. Bar zahlende Mitglieder und Gäste',style:'section',margin:[0,0,0,8]},
    {table:{headerRows:1,dontBreakRows:true,widths:['*',50,88,88],body:[[head('Person'),head('Status'),head('Verzehr im Monat',true),head('Bar erhalten',true)],...payerRows,[{text:'Summe der aufgeführten Personen',bold:true,colSpan:2,fillColor:cream},{},{text:money(report.payerConsumption),alignment:'right',bold:true,fillColor:cream},{text:money(report.totalCash),alignment:'right',bold:true,color:navy,fillColor:cream}]]},layout:tableLayout,fontSize:9,margin:[0,0,0,10]},
    {text:'Die Verzehrspalte zeigt nur den Verzehr im ausgewählten Monat. Sie kann von der Zahlung abweichen, zum Beispiel bei Teilzahlungen oder Ausgleich älterer Forderungen.',fontSize:8,color:muted,lineHeight:1.2,margin:[0,0,0,12]},
    {table:{widths:['*',110],body:[[{text:'Zusatzinformation: gesamter gebuchter Monatsverzehr',bold:true,color:navy},{text:money(report.totalConsumption),alignment:'right',bold:true,color:navy}],[{text:'Alle Personen, auch ohne Zahlung. Kein zusätzlicher Geldeingang.',fontSize:8,color:muted},{text:report.bookingCount+' Verzehrbuchungen',fontSize:8,color:muted,alignment:'right'}]]},layout:{hLineWidth:()=>0,vLineWidth:()=>0,fillColor:()=>cream,paddingLeft:()=>10,paddingRight:()=>10,paddingTop:()=>5,paddingBottom:()=>5},fontSize:9}
  ];
  if(!report.bankPayments.length)content.push({text:'Banküberweisungen in diesem Monat: 0,00 EUR. Kein zusätzlicher Bargeldeingang.',fontSize:8,color:muted,margin:[0,12,0,0]});
  if(report.payments.length){
    content.push({text:'2. Einzelne Barzahlungseingänge',style:'section',pageBreak:'before',margin:[0,0,0,8]},{text:report.monthLabel+' | '+report.reference,fontSize:9,color:muted,margin:[0,0,0,12]},
      {table:{headerRows:1,dontBreakRows:true,widths:[60,'*',75,100],body:[[head('Zahlungsdatum'),head('Person / Zahlungsreferenz'),head('Betrag',true),head('Erfasst durch')],...report.payments.map(p=>[date(p.date),{stack:[{text:p.name,bold:true},{text:p.id,fontSize:7,color:muted,margin:[0,3,0,0]}]},{text:money(p.amount),alignment:'right',bold:true},p.actor] as TableCell[]),[{text:'Summe Barzahlungseingänge',bold:true,colSpan:2,fillColor:cream},{},{text:money(report.totalCash),alignment:'right',bold:true,color:navy,fillColor:cream},{text:'',fillColor:cream}]]},layout:tableLayout,fontSize:8.5,margin:[0,0,0,18]});
  }
  if(report.bankPayments.length)content.push({text:(report.payments.length?'3. ':'2. ')+'Banküberweisungen - zur Kenntnisnahme',style:'section',pageBreak:report.bankPayments.length?'before':undefined,margin:[0,18,0,8]},
    {text:'Im Monat per Banküberweisung erhalten: '+money(report.totalBank)+'. Diese Zahlungen gleichen die Personenkonten aus und sind NICHT in der Bargeldsumme enthalten.',fontSize:9,color:muted,margin:[0,0,0,12]});
  if(report.bankPayments.length){
    content.push({table:{headerRows:1,dontBreakRows:true,widths:['*',50,88,88],body:[[head('Person'),head('Status'),head('Verzehr im Monat',true),head('Überweisung',true)],...report.bankPayers.map(p=>[{text:p.name,bold:true},p.kind==='member'?'Mitglied':'Gast',{text:money(p.consumed),alignment:'right'},{text:money(p.paid),alignment:'right',bold:true}] as TableCell[]),[{text:'Summe Überweisungen (kein Bargeldeingang)',colSpan:3,bold:true},{},{},{text:money(report.totalBank),alignment:'right',bold:true}]]},layout:tableLayout,fontSize:9,margin:[0,0,0,10]},
    {text:'Bei gemischten Zahlungsarten erscheint eine Person in beiden Abschnitten. Ihre Verzehrbeträge dürfen nicht addiert werden.',fontSize:8,color:muted,margin:[0,0,0,10]},
    {text:'Einzelne Überweisungseingänge',style:'section',margin:[0,0,0,8]},
    {table:{headerRows:1,dontBreakRows:true,widths:[60,'*',75,100],body:[[head('Zahlungsdatum'),head('Person / Zahlungsreferenz'),head('Betrag',true),head('Erfasst durch')],...report.bankPayments.map(p=>[date(p.date),{stack:[{text:p.name,bold:true},{text:p.id,fontSize:7,color:muted,margin:[0,3,0,0]}]},{text:money(p.amount),alignment:'right',bold:true},p.actor] as TableCell[]),[{text:'Summe Banküberweisungen',bold:true,colSpan:2},{},{text:money(report.totalBank),alignment:'right',bold:true},'']]},layout:tableLayout,fontSize:8.5});
  }
  return {pageSize:'A4',pageMargins:[40,36,40,52],defaultStyle:{font:'Roboto',fontSize:9,color:ink},info:{title:`Einnahmenbeleg Gastronomie - ${report.monthLabel}`,author:'SV OG Kaufungen 1951 e.V.',subject:report.reference+' - Barzahlungseingänge nach Zahlungsdatum',keywords:'Gastronomie, Barzahlungen, Banküberweisungen, Monatsbeleg'},styles:{section:{fontSize:12,bold:true,color:navy}},content,footer:(page,total)=>({columns:[{text:'SV OG Kaufungen | '+report.reference,fontSize:7.5,color:muted},{text:`Seite ${page} von ${total}`,fontSize:7.5,color:muted,alignment:'right'}],margin:[40,20,40,0]}),};
}
type PdfMake=typeof import('pdfmake/build/pdfmake');
const unwrap=<T>(module:unknown):T=>((module as {default?:unknown}).default||module) as T;
let library:Promise<PdfMake>|undefined;
async function loadLibrary():Promise<PdfMake>{
  library??=Promise.all([import('pdfmake/build/pdfmake'),import('pdfmake/build/vfs_fonts')]).then(([module,fonts])=>{const pdfMake=unwrap<PdfMake>(module);pdfMake.addVirtualFileSystem(unwrap<Record<string,string>>(fonts));pdfMake.setUrlAccessPolicy(()=>false);return pdfMake;}).catch(error=>{library=undefined;throw error;});
  return library;
}
export async function createReceiptPdf(report:MonthlyReceipt,logo:string):Promise<Blob>{const pdfMake=await loadLibrary();return pdfMake.createPdf(receiptDocument(report,logo)).getBlob();}
