import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppStore } from './app-store.service';
import {
  Person,
  account,
  accountMonths,
  bookingSum,
  fullName,
  paymentLabel,
  berlinDay,
} from './domain';
import { IconComponent } from './ui';
import { DialogModule } from 'primeng/dialog';
import { AccountAccessService } from './account-access.service';
import { validPin } from './pin';

/** Zeigt ausschließlich das mit PIN freigegebene persönliche Konto und dessen Historie. */
@Component({
  selector: 'app-public-account',
  standalone: true,
  imports: [FormsModule, IconComponent, DialogModule],
  templateUrl: './public-account.html',
})
export class PublicAccountComponent {
  readonly store = inject(AppStore);
  readonly access = inject(AccountAccessService);
  pinChange = false;
  oldPin = '';
  newPin = '';
  newPinConfirmation = '';
  pinError = '';
  pinBusy = false;
  pinNotice = signal('');
  readonly person = input.required<Person>();
  readonly back = output();
  readonly order = output();
  readonly period = signal('all');
  readonly summary = computed(
    /**
     * Berechnet die Kontosummen nur für einen noch freigegebenen persönlichen Zugang.
     * @returns Kontosummen in Cent oder Nullwerte ohne Freigabe.
     */
    () =>
      this.access.canView(this.person().id)
        ? account(this.store.state(), this.person().id)
        : { spent: 0, payments: 0, open: 0, lastBooking: '' },
  );
  readonly months = computed(
    /**
     * Berechnet die Monatsaufteilung des freigegebenen persönlichen Kontos.
     * @returns Monatswerte in Cent oder eine leere Liste ohne Freigabe.
     */
    () =>
      this.access.canView(this.person().id)
        ? accountMonths(this.store.state(), this.person().id)
        : [],
  );
  readonly previous = computed(
    /**
     * Summiert offene Beträge aus Monaten vor dem aktuellen Berliner Monat.
     * @returns Übertrag aus Vormonaten in ganzen Cent.
     */
    () => {
      const current = berlinDay().slice(0, 7);
      return this.months()
        .filter(
          /**
           * Beschränkt die Übertragssumme auf vergangene Berliner Monate.
           * @param m - Monatskonto mit offenen Beträgen in Cent.
           * @returns Wahr für einen Monat vor dem aktuellen Monat.
           */
          (m) => m.month < current,
        )
        .reduce(
          /**
           * Addiert einen offenen Restbetrag.
           * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
           * @param m - Monatskonto mit offenen Beträgen in Cent.
           * @returns Fortgeschriebener offener Saldo in ganzen Cent.
           */
          (s, m) => s + m.open,
          0,
        );
    },
  );
  readonly lastPayment = computed(
    /**
     * Ermittelt die neueste wirksame Zahlung des freigegebenen persönlichen Kontos.
     * @returns Neueste Zahlung oder undefined ohne Zahlung beziehungsweise Freigabe.
     */
    () =>
      this.access.canView(this.person().id)
        ? this.store
            .state()
            .payments.filter(
              /**
               * Beschränkt die Auswahl auf Vorgänge der betroffenen Person.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Wahr bei passender Personenkennung.
               */
              (p) => p.personId === this.person().id,
            )
            .sort(
              /**
               * Ordnet Vorgänge nach dem Datum, neueste zuerst.
               * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
               * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
               * @returns Sortierwert; Zahlungen erhalten bei gleichem Zeitpunkt Vorrang, falls vorgesehen.
               */
              (a, b) => b.date.localeCompare(a.date),
            )[0]
        : undefined,
  );
  readonly periods = computed(
    /**
     * Ermittelt die wählbaren Buchungs- und Zahlungsmonate des persönlichen Kontos.
     * @returns Eindeutige Monatsschlüssel absteigend oder eine leere Liste ohne Freigabe.
     */
    () => {
      if (!this.access.canView(this.person().id)) return [];
      const s = this.store.state(),
        id = this.person().id;
      return [
        ...new Set([
          ...s.bookings
            .filter(
              /**
               * Beschränkt die Auswahl auf Vorgänge der betroffenen Person.
               * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
               * @returns Wahr bei passender Personenkennung.
               */
              (b) => b.personId === id,
            )
            .map(
              /**
               * Entnimmt den Berliner Abrechnungsmonat eines Vorgangs.
               * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
               * @returns Monatsschlüssel im Format YYYY-MM.
               */
              (b) => berlinDay(b.date).slice(0, 7),
            ),
          ...s.payments
            .filter(
              /**
               * Beschränkt die Auswahl auf Vorgänge der betroffenen Person.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Wahr bei passender Personenkennung.
               */
              (p) => p.personId === id,
            )
            .map(
              /**
               * Entnimmt den Berliner Abrechnungsmonat eines Vorgangs.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Monatsschlüssel im Format YYYY-MM.
               */
              (p) => berlinDay(p.date).slice(0, 7),
            ),
        ]),
      ]
        .sort()
        .reverse();
    },
  );
  readonly history = computed(
    /**
     * Führt persönliche Buchungen und wirksame Zahlungen zu einer lesbaren Historie zusammen.
     * @returns Nach Zeitraum gefilterte Vorgänge, neueste zuerst, mit Beträgen in Cent.
     */
    () => {
      if (!this.access.canView(this.person().id)) return [];
      const state = this.store.state(),
        id = this.person().id;
      const bookings = state.bookings
        .filter(
          /**
           * Beschränkt die Auswahl auf Vorgänge der betroffenen Person.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Wahr bei passender Personenkennung.
           */
          (b) => b.personId === id,
        )
        .map(
          /**
           * Überführt jede historische Verzehrposition in eine eigene Exportzeile.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Exportzeilen der Buchung mit historischen Mengen und Preisen.
           */
          (b) => ({
            id: b.id,
            date: b.date,
            type: b.reversalOf
              ? 'Gegenbuchung'
              : b.cancelledAt
                ? 'Ursprünglicher Verzehr'
                : b.status === 'cancelled'
                  ? 'Storniert'
                  : b.replaces
                    ? 'Korrigierter Verzehr'
                    : 'Verzehr',
            amount: bookingSum(b),
            cancelled: b.status === 'cancelled',
            payment: false,
            lines: b.lines.map(
              /**
               * Formatiert Menge, Artikel und historischen Einzelpreis einer Verzehrposition.
               * @param l - Historische Verzehrposition mit Stückzahl und Preis in Cent.
               * @returns Lesbare Positionsbeschreibung mit Europreis.
               */
              (l) =>
                `${l.quantity} × ${l.name}${l.size ? ' · ' + l.size : ''} · ${this.money(l.price)} je Stück`,
            ),
            note: b.note,
          }),
        );
      const payments = state.payments
        .filter(
          /**
           * Beschränkt die Auswahl auf Vorgänge der betroffenen Person.
           * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
           * @returns Wahr bei passender Personenkennung.
           */
          (p) => p.personId === id,
        )
        .map(
          /**
           * Stellt einen wirksamen Zahlungseingang als entlastenden Kontovorgang dar.
           * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
           * @returns Historienzeile mit negativem Zahlungsbetrag in Cent.
           */
          (p) => ({
            id: p.id,
            date: p.date,
            type: paymentLabel(p) + ' erhalten',
            amount: -p.amount,
            cancelled: false,
            payment: true,
            lines: ['Deine Zahlung wurde von der Verwaltung erfasst.'],
            note: '',
          }),
        );
      return [...bookings, ...payments]
        .filter(
          /**
           * Begrenzt die persönliche Historie auf den gewählten Berliner Monat.
           * @param x - Vorgang beziehungsweise Vergleichsartikel des aktuellen Verarbeitungsschritts.
           * @returns Wahr bei Gesamthistorie oder passendem Monat.
           */
          (x) => this.period() === 'all' || berlinDay(x.date).slice(0, 7) === this.period(),
        )
        .sort(
          /**
           * Ordnet Vorgänge nach dem Datum, neueste zuerst.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Sortierwert; Zahlungen erhalten bei gleichem Zeitpunkt Vorrang, falls vorgesehen.
           */
          (a, b) => b.date.localeCompare(a.date) || Number(b.payment) - Number(a.payment),
        );
    },
  );
  name = fullName;
  paymentLabel = paymentLabel;
  /**
   * Öffnet die PIN-Änderung mit geleerten vertraulichen Eingaben.
   */
  openPinChange() {
    this.oldPin = '';
    this.newPin = '';
    this.newPinConfirmation = '';
    this.pinError = '';
    this.pinNotice.set('');
    this.pinChange = true;
  }
  /**
   * Schließt den PIN-Dialog und entfernt sämtliche PIN-Eingaben.
   */
  closePinChange() {
    this.oldPin = '';
    this.newPin = '';
    this.newPinConfirmation = '';
    this.pinError = '';
    this.pinChange = false;
  }
  /**
   * Prüft die neue PIN-Bestätigung und ändert den PIN über den persönlichen Zugang.
   * @remarks Der alte PIN wird erneut serverseitig geprüft; abgefangene Fehler erscheinen im Dialog.
   */
  async savePin() {
    if (this.pinBusy) return;
    this.pinError = '';
    if (!validPin(this.oldPin) || !validPin(this.newPin)) {
      this.pinError = 'Bitte jeweils genau vier Ziffern eingeben.';
      return;
    }
    if (this.newPin !== this.newPinConfirmation) {
      this.pinError = 'Die beiden neuen PIN-Eingaben stimmen nicht überein.';
      return;
    }
    if (this.oldPin === this.newPin) {
      this.pinError = 'Bitte einen anderen PIN als bisher wählen.';
      return;
    }
    this.pinBusy = true;
    try {
      await this.access.changePin(this.person().id, this.oldPin, this.newPin);
      this.closePinChange();
      this.pinNotice.set('Dein PIN wurde geändert. Beim nächsten Öffnen gilt dein neuer PIN.');
    } catch (error) {
      this.pinError = (error as Error).message;
    } finally {
      this.pinBusy = false;
    }
  }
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
   * @param d - ISO-Datum beziehungsweise UTC-Zeitstempel.
   * @returns Lesbare Datumsangabe; die Verwaltungsansicht zeigt für fehlende Werte einen Gedankenstrich.
   */
  date(d: string) {
    return new Date(d).toLocaleDateString('de-DE', {
      timeZone: 'Europe/Berlin',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }
  /**
   * Formatiert einen Monats-Schlüssel als deutschen Monatsnamen mit Jahr.
   * @param month - Monatsschlüssel im Format YYYY-MM.
   * @returns Deutsche Monatsbezeichnung mit vierstelligem Jahr.
   */
  monthLabel(month: string) {
    return new Date(month + '-01T12:00:00').toLocaleDateString('de-DE', {
      month: 'long',
      year: 'numeric',
    });
  }
}
