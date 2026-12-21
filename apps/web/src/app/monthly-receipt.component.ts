import { Component, computed, inject, input, signal, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppStore } from './app-store.service';
import { IconComponent } from './ui';
import {
  createMonthlyReceipt,
  MonthlyReceipt,
  RECEIPT_TIME_ZONE,
  validReceiptMonth,
} from './monthly-receipt';

/** Zeigt den Monatsbeleg und lädt die lokale PDF-Erzeugung erst zum Export. */
@Component({
  selector: 'app-monthly-receipt',
  standalone: true,
  imports: [FormsModule, IconComponent],
  templateUrl: './monthly-receipt.html',
})
export class MonthlyReceiptComponent implements OnDestroy {
  readonly store = inject(AppStore);
  readonly actor = input('Verwaltung');
  readonly month = signal(
    new Date().toLocaleDateString('sv-SE', { timeZone: RECEIPT_TIME_ZONE }).slice(0, 7),
  );
  readonly busy = signal(false);
  readonly exportError = signal('');
  readonly exportNotice = signal('');
  private destroyed = false;
  readonly result = computed(
    /**
     * Erstellt die Monatsbeleg-Vorschau oder eine lesbare Validierungsfehlermeldung.
     * @returns Beleg mit Centbeträgen oder null samt Fehlermeldung.
     */
    () => {
      try {
        if (!validReceiptMonth(this.month()))
          return { report: null, error: 'Bitte einen gültigen Berichtsmonat auswählen.' };
        return {
          report: createMonthlyReceipt(this.store.state(), this.month(), this.actor()),
          error: '',
        };
      } catch (error) {
        return { report: null, error: (error as Error).message };
      }
    },
  );
  /**
   * Formatiert einen Betrag aus ganzen Cent als deutsche Euro-Währung.
   * @param n - Betrag in ganzen Cent.
   * @returns Formatierter Eurobetrag mit zwei Nachkommastellen.
   */
  money(n: number) {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n / 100);
  }
  /**
   * Formatiert ein Datum für die deutsche Anzeige in Europe/Berlin.
   * @param value - ISO-Datum beziehungsweise UTC-Zeitstempel.
   * @returns Lesbare Datumsangabe; die Verwaltungsansicht zeigt für fehlende Werte einen Gedankenstrich.
   */
  date(value: string) {
    return new Date(value).toLocaleDateString('de-DE', {
      timeZone: RECEIPT_TIME_ZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }
  /**
   * Wechselt den Belegmonat und entfernt bisherige Exportmeldungen.
   * @param value - Berichtsmonat im Format YYYY-MM.
   */
  changeMonth(value: string) {
    this.month.set(value);
    this.exportError.set('');
    this.exportNotice.set('');
  }
  /**
   * Lädt den autorisierten Monatsbeleg und erstellt mit lokalen Ressourcen den PDF-Download.
   * @remarks PDF-Code und Schriften werden erst bei Bedarf importiert; Fehler werden angezeigt und zerstörte Ansichten nicht mehr aktualisiert.
   */
  async exportPdf() {
    if (this.busy() || !this.result().report) return;
    this.busy.set(true);
    this.exportError.set('');
    this.exportNotice.set('');
    try {
      const report = await this.store.request<MonthlyReceipt>(
        '/reports/monthly?month=' + encodeURIComponent(this.month()),
      );
      const response = await fetch('assets/vereinslogo.png');
      if (!response.ok) throw Error('Das Vereinslogo konnte nicht geladen werden.');
      const logoBlob = await response.blob();
      const logo = await new Promise<string>(
        /**
         * Liest das lokal geladene Logo für die PDF-Einbettung als Data-URL.
         * @param resolve - Funktion zur Übergabe des erfolgreich geladenen Ergebnisses.
         * @param reject - Funktion zum Ablehnen bei einem Lese- oder Ladefehler.
         * @throws Error Bei nicht lesbarer Bilddatei über reject.
         */ (resolve, reject) => {
          const reader = new FileReader();
          reader.onload =
            /**
             * Übergibt die gelesene lokale Logo-Datei an die PDF-Erzeugung.
             */
            () => resolve(String(reader.result));
          reader.onerror =
            /**
             * Meldet einen Lesefehler der Logo-Datei an den PDF-Export.
             */
            () => reject(Error('Das Vereinslogo konnte nicht gelesen werden.'));
          reader.readAsDataURL(logoBlob);
        },
      );
      const { createReceiptPdf } = await import('./receipt-pdf');
      const blob = await createReceiptPdf(report, logo);
      if (this.destroyed) return;
      const url = URL.createObjectURL(blob),
        anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `SVOG-Kaufungen-Einnahmenbeleg-${report.month}.pdf`;
      anchor.click();
      setTimeout(
        /**
         * Gibt den temporären Speicher des lokal erzeugten Downloads frei.
         */
        () => URL.revokeObjectURL(url),
        40000,
      );
      this.exportNotice.set(
        `PDF für ${report.monthLabel} erstellt: ${this.money(report.totalCash)} bar, ${this.money(report.totalBank)} per Bank · ${this.money(report.totalReceived)} Gesamteinnahmen.`,
      );
    } catch (error) {
      if (!this.destroyed)
        this.exportError.set('PDF konnte nicht erstellt werden: ' + (error as Error).message);
    } finally {
      if (!this.destroyed) this.busy.set(false);
    }
  }
  /**
   * Beendet die zur Komponente beziehungsweise zum Dienst gehörenden Timer und Aufräumarbeiten.
   */
  ngOnDestroy() {
    this.destroyed = true;
  }
}
