import { Component, computed, inject, input, signal, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MockService } from './mock.service';
import { IconComponent } from './ui';
import { createMonthlyReceipt, MonthlyReceipt, RECEIPT_TIME_ZONE, validReceiptMonth } from './monthly-receipt';

@Component({selector:'app-monthly-receipt',standalone:true,imports:[FormsModule,IconComponent],templateUrl:'./monthly-receipt.html'})
export class MonthlyReceiptComponent implements OnDestroy {
  readonly store=inject(MockService);readonly actor=input('Demo-Kassiererin');
  readonly month=signal(new Date().toLocaleDateString('sv-SE',{timeZone:RECEIPT_TIME_ZONE}).slice(0,7));
  readonly busy=signal(false);readonly exportError=signal('');readonly exportNotice=signal('');private destroyed=false;
  readonly result=computed(()=>{try{if(!validReceiptMonth(this.month()))return {report:null,error:'Bitte einen gültigen Berichtsmonat auswählen.'};return {report:createMonthlyReceipt(this.store.state(),this.month(),this.actor()),error:''};}catch(error){return {report:null,error:(error as Error).message};}});
  money(n:number){return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n/100);}
  date(value:string){return new Date(value).toLocaleString('de-DE',{timeZone:RECEIPT_TIME_ZONE,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});}
  changeMonth(value:string){this.month.set(value);this.exportError.set('');this.exportNotice.set('');}
  async exportPdf(){
    if(this.busy()||!this.result().report)return;this.busy.set(true);this.exportError.set('');this.exportNotice.set('');
    try{
      const report:MonthlyReceipt=structuredClone(this.result().report!);report.createdAt=new Date().toISOString();report.createdBy=this.actor();
      const response=await fetch('assets/vereinslogo.png');if(!response.ok)throw Error('Das Vereinslogo konnte nicht geladen werden.');
      const logoBlob=await response.blob();const logo=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Das Vereinslogo konnte nicht gelesen werden.'));reader.readAsDataURL(logoBlob);});
      const {createReceiptPdf}=await import('./receipt-pdf');const blob=await createReceiptPdf(report,logo);if(this.destroyed)return;
      const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`SVOG-Kaufungen-Einnahmenbeleg-${report.month}.pdf`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),40000);
      this.exportNotice.set(`PDF für ${report.monthLabel} erstellt: ${this.money(report.totalCash)} Barzahlungseingänge.`);
    }catch(error){if(!this.destroyed)this.exportError.set('PDF konnte nicht erstellt werden: '+(error as Error).message);}
    finally{if(!this.destroyed)this.busy.set(false);}
  }
  ngOnDestroy(){this.destroyed=true;}
}
