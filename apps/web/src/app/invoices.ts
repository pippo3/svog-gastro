import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { BillingProfile, InvoicePreview, InvoiceSummary } from '@svog/shared';
import { AppStore, requestId } from './app-store.service';
/** Verwaltet geschützte Rechnungen ohne Speicherung vertraulicher Daten im Browser. */
@Component({selector:'app-invoices',standalone:true,imports:[FormsModule,DatePipe],templateUrl:'./invoices.html',styles:[`
    :host {display:block; min-width:0;}
    .invoice-workspace {padding:0 32px;}
    .invoice-section {padding:32px 0; min-width:0;}
    .invoice-section + .invoice-section {border-top:1px solid var(--color-border);}
    h2 {margin:0 0 10px; font-size:22px; line-height:1.3;}
    .section-description {margin:0 0 24px; color:var(--color-text-secondary); line-height:1.65;}
    .range-form {gap:20px;}
    .range-form > div {min-width:0;}
    .field {max-width:100%;}
    .button {max-width:100%; white-space:normal; overflow-wrap:normal; word-break:normal;}
    .invoice-hint {margin:20px 0 0; color:var(--color-text-secondary); font-size:13px; line-height:1.75;}
    .invoice-message {margin:0 0 24px; padding:16px; background:var(--color-success-soft); border-radius:var(--radius-control);}
    .invoice-actions,.invoice-card-actions {display:flex; flex-wrap:wrap; gap:12px; align-items:center; margin-top:24px;}
    .invoice-table {overflow-x:auto; margin:24px 0 0;}
    .invoice-total-panel {display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.3fr); gap:28px; align-items:center; margin-top:28px; padding:28px; background:var(--color-background); border:1px solid var(--color-border); border-radius:var(--radius);}
    .total-label {display:block; font-size:14px; color:var(--color-text-secondary); margin-bottom:8px;}
    .total-amount {display:block; font-size:32px; line-height:1.3; color:var(--color-primary); margin-bottom:8px;}
    .issue-action p {margin:12px 0 0; line-height:1.6;}
    .information-label {display:inline-block; padding:5px 9px; margin:0 0 14px; border-radius:6px; background:var(--color-info-soft); color:var(--color-info); font-size:12px;}
    .previous-invoice-row {display:flex; flex-wrap:wrap; gap:12px; justify-content:space-between; padding:14px 0; border-top:1px solid var(--color-border);}
    .invoice-empty {margin:0; padding:20px; background:var(--color-background); color:var(--color-text-secondary); border-radius:var(--radius-control); line-height:1.6;}
    .invoice-card {display:block; padding:24px; margin:20px 0 0; border:1px solid var(--color-border); border-radius:var(--radius); overflow-wrap:anywhere;}
    .invoice-card-heading {display:flex; flex-wrap:wrap; gap:12px; justify-content:space-between; align-items:baseline;}
    .invoice-card-heading strong {white-space:nowrap;}
    .invoice-card-heading span {color:var(--color-text-secondary); font-size:13px;}
    .invoice-card p {margin:16px 0; line-height:1.6;}
    .invoice-card-actions .button {flex:0 1 auto;}
    .invoice-cancellation {margin-top:24px; padding:24px; border:1px solid var(--color-error); border-radius:var(--radius);}
    @media(max-width:700px){.invoice-workspace{padding:0 20px;}.invoice-section{padding:28px 0;}.invoice-total-panel{grid-template-columns:1fr;padding:20px;gap:24px;}.invoice-card{padding:20px;}h2{font-size:20px;}}
  `]})
export class InvoicesComponent {
  store = inject(AppStore);
  private changeDetector = inject(ChangeDetectorRef);
  personId = '';
  /** Prüft die ausgewählte historische Person vor schreibenden Rechnungsaktionen. @returns Wahr bei einer logisch gelöschten Person. */
  selectedPersonDeleted() {
    return !!this.store.state().people.find(
      /** Vergleicht die ausgewählte Personenkennung. @param person - Historisch erhaltener Personenstammsatz. @returns Wahr für die Auswahl. */
      person => person.id === this.personId,
    )?.deleted;
  }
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
