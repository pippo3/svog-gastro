import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { BillingProfile, InvoicePreview, InvoiceSummary } from '@svog/shared';
import { AppStore, requestId } from './app-store.service';
/** Verwaltet geschützte Rechnungen ohne Speicherung vertraulicher Daten im Browser. */
@Component({selector:'app-invoices',standalone:true,imports:[FormsModule],templateUrl:'./invoices.html',styles:[`
    :host {display:block; min-width:0;}
    .range-form > div {min-width:0;}
    .field {max-width:100%;}
    .button {max-width:100%; white-space:normal; overflow-wrap:normal; word-break:normal;}
    .notice {overflow-wrap:anywhere;}
    .invoice-card {display:block; padding:20px; margin:16px 0; border:1px solid var(--color-border); border-radius:var(--radius); overflow-wrap:anywhere;}
    .invoice-card-heading {display:flex; flex-wrap:wrap; gap:8px; align-items:baseline;}
    .invoice-card-heading strong {white-space:nowrap;}
    .invoice-card p {margin:12px 0; line-height:1.6;}
    .invoice-card-actions {display:flex; flex-wrap:wrap; gap:12px; align-items:center;}
    .invoice-card-actions .button {flex:0 1 auto;}
  `]})
export class InvoicesComponent {
  store = inject(AppStore);
  private changeDetector = inject(ChangeDetectorRef);
  personId = '';
  month = new Date().toLocaleDateString('sv-SE', {timeZone:'Europe/Berlin'}).slice(0,7);
  profile: BillingProfile = {street:'',postalCode:'',city:'',country:'Deutschland',email:''};
  preview: InvoicePreview | null = null;
  invoices: InvoiceSummary[] = [];
  busy = false;
  error = '';
  message = '';
  reason = '';
  cancelId = '';
  private key = requestId();
  private cancelKey = '';
  private cancelTarget = '';
  /** W?hlt eine Rechnung mit wiederholbarem Stornovorgang. @param id - Rechnungskennung. */
  selectCancellation(id: string) {
    if(this.busy) return;
    if(this.cancelTarget !== id) { this.cancelKey=requestId(); this.cancelTarget=id; this.reason=''; }
    this.cancelId=id;
  }
  /** Formatiert Centbeträge für die Rechnungsanzeige. @param value - Betrag in Cent. @returns Formatierter Eurobetrag. */
  money(value: number) { return new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(value/100); }
  /** Führt einen geschützten Vorgang aus und zeigt Fehler unmittelbar an. @param action - Auszuführender Servervorgang. */
  async run(action: () => Promise<void>) {
    if(this.busy) return;
    this.busy=true; this.error=''; this.message='';
    this.changeDetector.markForCheck();
    try { await action(); } catch(error) { this.error=error instanceof Error?error.message:'Vorgang fehlgeschlagen.'; }
    finally { this.busy=false; this.changeDetector.markForCheck(); }
  }
  /** Lädt ausschließlich die administrativ freigegebenen Adress- und Rechnungsdaten. */
  async load() {
    if(this.busy) return;
    this.cancelId='';
    this.preview=null; this.invoices=[]; this.profile={street:'',postalCode:'',city:'',country:'Deutschland',email:''};
    if(!this.personId) return;
    await this.run(/** Führt den geschützten Rechnungsauftrag auf dem Server aus. */ async()=> {
      const person=this.personId;
      const billing=await this.store.request<{profile:BillingProfile|null}>('/admin/people/'+encodeURIComponent(person)+'/billing');
      const list=await this.store.request<{invoices:InvoiceSummary[]}>('/admin/invoices?personId='+encodeURIComponent(person));
      if(person !== this.personId) return; this.profile=billing.profile || this.profile; this.invoices=list.invoices;
    });
  }
  /** Speichert die eingegebene Rechnungsadresse nur auf dem Vereinsserver. */
  async saveBilling() { if(this.busy) return; this.preview=null; await this.run(/** Führt den geschützten Rechnungsauftrag auf dem Server aus. */ async()=> { await this.store.request('/admin/people/'+encodeURIComponent(this.personId)+'/billing','PATCH',this.profile); this.preview=null; this.message='Rechnungsadresse gespeichert.'; }); }
  /** Erstellt eine unverbindliche Vorschau ohne Vergabe einer Rechnungsnummer. */
  async showPreview() { if(this.busy) return; this.preview=null; await this.run(/** Führt den geschützten Rechnungsauftrag auf dem Server aus. */ async()=> { const result=await this.store.request<InvoicePreview>('/admin/invoices/preview?personId='+encodeURIComponent(this.personId)+'&month='+encodeURIComponent(this.month)); this.preview=result; this.key=requestId(); }); }
  /** Erstellt die unveränderliche Rechnung; wiederholte Übertragung behält denselben Schlüssel. */
  async issue() { if(!this.preview || this.preview.personId!==this.personId || this.preview.month!==this.month) return; await this.run(/** Führt den geschützten Rechnungsauftrag auf dem Server aus. */ async()=> { await this.store.request('/admin/invoices','POST',{personId:this.personId,month:this.month,previewToken:this.preview?.previewToken},this.key); this.preview=null; this.invoices=(await this.store.request<{invoices:InvoiceSummary[]}>('/admin/invoices?personId='+encodeURIComponent(this.personId))).invoices; this.message='Rechnung erstellt. Es wurde kein Zahlungseingang gebucht.'; }); }
  /** Erhält das Original und storniert die Rechnung mit dokumentierter Begründung. */
  async cancel() { await this.run(/** Führt den geschützten Rechnungsauftrag auf dem Server aus. */ async()=> { await this.store.request('/admin/invoices/'+encodeURIComponent(this.cancelId)+'/cancel','POST',{reason:this.reason},this.cancelKey); this.cancelId=''; this.reason=''; this.preview=null; this.invoices=(await this.store.request<{invoices:InvoiceSummary[]}>('/admin/invoices?personId='+encodeURIComponent(this.personId))).invoices; }); }
}
