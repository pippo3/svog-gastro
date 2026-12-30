import { Component, computed, inject, signal, OnDestroy, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { AppStore, ApiError, requestId } from './app-store.service';
import { Person, Booking, fullName, bookingSum } from './domain';
import { IconComponent, ProductArtComponent } from './ui';
import { PublicAccountComponent } from './public-account';
import { AccountAccessService } from './account-access.service';
import { memberInitialPin, normalizeMemberNumber, validPin } from './pin';
/** Führt durch Personenauswahl, Warenkorb, bestätigte Verzehrbuchung und persönlichen PIN-Zugang. */
@Component({
  selector: 'app-kiosk',
  standalone: true,
  imports: [FormsModule, DialogModule, IconComponent, ProductArtComponent, PublicAccountComponent],
  templateUrl: './kiosk.html',
})
export class KioskComponent implements OnDestroy {
  store = inject(AppStore);
  person = signal<Person | null>(null);
  success = signal<Booking | null>(null);
  cart = signal<Record<string, number>>({});
  access = inject(AccountAccessService);
  intent = signal<'order' | 'account'>('order');
  accountOpen = signal(false);
  query = '';
  kind = 'all';
  category = 'Alle Artikel';
  guestDialog = false;
  first = '';
  last = '';
  error = '';
  duplicate: Person | null = null;
  basketOpen = false;
  busy = false;
  bookingUncertain = false;
  private bookingKey = requestId();
  private guestKey = requestId();
  guestNumber = '';
  guestPin = '';
  guestPinConfirmation = '';
  guestBusy = false;
  private guestRequest = 0;
  pinDialog = false;
  private pinReturnTarget = '';

  /** Fokussiert nach Abbruch die neu gerenderte Person oder den Warenkorb. */
  restorePinFocus() {
    if (!this.pinReturnTarget || this.pinDialog) return;
    document.querySelector<HTMLElement>(this.pinReturnTarget)?.focus();
    this.pinReturnTarget = '';
  }
  enteredPin = '';
  pinError = '';
  pinBusy = false;
  private pinRequest = 0;
  private pinOrigin: 'selection' | 'order' = 'selection';
  idle = signal(false);
  countdown = signal(20);
  remaining = signal(5);
  private lastActivity = Date.now();
  private resetAt = 0;
  categories = ['Alle Artikel', 'Alkoholfrei', 'Bier', 'Heißgetränke', 'Speisen', 'Sonstiges'];
  private timer = setInterval(
    /**
     * Prüft PIN- und Warenkorbinaktivität und steuert den Rücksprung nach bestätigter Buchung.
     */
    () => {
      if (this.pinDialog && Date.now() - this.lastActivity > 90000) {
        this.finish();
        return;
      }
      if (this.success()) {
        this.remaining.set(Math.max(0, 5 - Math.floor((Date.now() - this.resetAt) / 1000)));
        if (this.remaining() === 0) this.finish();
      } else if (this.person() && !this.guestDialog) {
        const elapsed = Date.now() - this.lastActivity;
        if (elapsed > 90000) {
          this.idle.set(true);
          this.countdown.set(Math.max(0, 20 - Math.floor((elapsed - 90000) / 1000)));
          if (this.countdown() === 0) this.finish();
        }
      }
    },
    1000,
  );
  /**
   * Vermerkt eine Bedienaktion, solange der Inaktivitätsdialog nicht bereits geöffnet ist.
   */
  @HostListener('document:pointerdown') activity() {
    if (!this.idle()) this.lastActivity = Date.now();
  }
  /**
   * Übernimmt eine Tastatureingabe als Kioskaktivität.
   */
  @HostListener('document:keydown') keyActivity() {
    this.activity();
  }
  /**
   * Übernimmt eine Scrollbewegung als Kioskaktivität.
   */
  @HostListener('document:wheel') scrollActivity() {
    this.activity();
  }
  /**
   * Beendet die zur Komponente beziehungsweise zum Dienst gehörenden Timer und Aufräumarbeiten.
   */
  ngOnDestroy() {
    clearInterval(this.timer);
    this.pinRequest++;
    this.access.lock();
    this.enteredPin = '';
  }
  name = fullName;
  sum = bookingSum;
  /**
   * Formatiert einen Betrag aus ganzen Cent als deutsche Euro-Währung.
   * @param n - Betrag in ganzen Cent.
   * @returns Formatierter Eurobetrag mit zwei Nachkommastellen.
   */
  money(n: number) {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n / 100);
  }
  /**
   * Ermittelt die zur Personenansicht passenden Mitglieder und Gäste.
   * @returns Gefilterte Personenliste; die Selbstbedienung sortiert nach Nach- und Vorname.
   */
  people() {
    return this.store
      .state()
      .people.filter(
        /**
         * Prüft Namenssuche, Personenart oder Status der aktuellen Auswahl.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Wahr für einen passenden Eintrag.
         */
        (p) =>
          !p.deleted && (this.kind === 'all' || p.kind === this.kind) &&
          fullName(p).toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de')),
      )
      .sort(
        /**
         * Sortiert die Personenauswahl nach deutschem Nachnamen und anschließend Vornamen.
         * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Negativer, null oder positiver Sortierwert.
         */
        (a, b) => a.last.localeCompare(b.last, 'de') || a.first.localeCompare(b.first, 'de'),
      );
  }
  /**
   * Ermittelt die zur aktuellen Artikelansicht passenden Artikel.
   * @returns In der Verwaltung nach Suchtext, im Kiosk nach Aktivstatus und Kategorie gefilterte Artikel.
   */
  articles() {
    return this.store.state().articles.filter(
      /**
       * Prüft die Artikelposition gegen die gewählte Kategorie.
       * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
       * @returns Wahr für die gewählte Kategorie oder die Gesamtauswahl.
       */
      (a) => a.active && (this.category === 'Alle Artikel' || a.category === this.category),
    );
  }
  lines = computed(
    /**
     * Leitet die ausgewählten Artikelpositionen aus Warenkorb und Artikelbestand ab.
     * @returns Positionen mit positiver Stückzahl und Einzelpreis in Cent.
     */
    () =>
      this.store
        .state()
        .articles.filter(
          /**
           * Wählt ausschließlich Artikel mit positiver Warenkorbmenge aus.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @returns Wahr für einen ausgewählten Artikel.
           */
          (a) => this.cart()[a.id] > 0,
        )
        .map(
          /**
           * Ergänzt einen ausgewählten Artikel um dessen Warenkorbmenge.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @returns Artikelposition mit Stückzahl und Preis in Cent.
           */
          (a) => ({ ...a, quantity: this.cart()[a.id] }),
        ),
  );
  total = computed(
    /**
     * Summiert die ausgewählten Artikelpositionen zu ihrem aktuellen Warenkorbwert.
     * @returns Gesamtbetrag in ganzen Cent.
     */
    () =>
      this.lines().reduce(
        /**
         * Addiert den Positionswert aus Stückzahl und Einzelpreis.
         * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
         * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
         * @returns Fortgeschriebene Warenkorbsumme in ganzen Cent.
         */
        (s, a) => s + a.price * a.quantity,
        0,
      ),
  );
  count = computed(
    /**
     * Summiert die Stückzahlen aller Warenkorbpositionen.
     * @returns Ausgewählte Gesamtstückzahl.
     */
    () =>
      Object.values(this.cart()).reduce(
        /**
         * Addiert eine Warenkorbmenge.
         * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
         * @param q - Ausgewählte ganzzahlige Stückzahl.
         * @returns Fortgeschriebene Gesamtstückzahl.
         */
        (s, q) => s + q,
        0,
      ),
  );
  /**
   * Beginnt für die ausgewählte Person einen neuen Warenkorb oder die persönliche PIN-Abfrage.
   * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
   */
  choose(p: Person) {
    if (this.busy) return;
    this.bookingKey = requestId();
    this.bookingUncertain = false;
    this.access.lock();
    this.person.set(p);
    this.cart.set({});
    this.accountOpen.set(false);
    this.category = 'Alle Artikel';
    this.error = '';
    this.lastActivity = Date.now();
    if (this.intent() === 'account') this.promptPin('selection');
  }
  /**
   * Wechselt zwischen Verzehrbuchung und persönlicher Kontoansicht und leert die Suche.
   * @param value - Gewünschte Buchungs- oder Kontoansicht.
   */
  setIntent(value: 'order' | 'account') {
    this.intent.set(value);
    this.query = '';
  }
  /**
   * Fordert aus dem Warenkorb den PIN für die persönliche Kontoansicht an.
   */
  showAccount() {
    this.promptPin('order');
  }
  /**
   * Sperrt die Kontoansicht und kehrt zur Verzehrauswahl zurück.
   */
  showOrder() {
    this.access.lock();
    this.accountOpen.set(false);
    this.intent.set('order');
    this.lastActivity = Date.now();
  }
  /**
   * Bereitet eine neue PIN-Abfrage vor und verwirft vorherige persönliche Freigaben.
   * @param origin - Ausgangspunkt der PIN-Abfrage für das Verhalten beim Abbrechen.
   */
  promptPin(origin: 'selection' | 'order') {
    this.pinRequest++;
    this.access.lock();
    this.pinReturnTarget = '';
    this.pinOrigin = origin;
    this.enteredPin = '';
    this.pinError = '';
    this.pinBusy = false;
    this.pinDialog = true;
    if (origin === 'selection') this.accountOpen.set(true);
    this.lastActivity = Date.now();
  }
  /**
   * Bricht die PIN-Abfrage ab und entwertet noch eintreffende Antworten.
   */
  cancelPin() {
    this.pinRequest++;
    this.access.lock();
    this.enteredPin = '';
    this.pinError = '';
    this.pinDialog = false;
    this.pinBusy = false;
    if (this.pinOrigin === 'selection') {
      this.pinReturnTarget = '[data-person="' + CSS.escape(this.person()?.id ?? '') + '"]';
      this.finish();
      this.intent.set('account');
    } else {
      this.pinReturnTarget = '[data-testid="open-person-account"]';
    }
  }
  /**
   * Prüft die PIN-Eingabe und öffnet ausschließlich die noch aktuelle bestätigte Kontositzung.
   * @remarks Die Freigabe prüft der Server. Abgebrochene oder einer anderen Person zugehörige Antworten werden nicht angezeigt.
   */
  async submitPin() {
    if (this.pinBusy || !this.person()) return;
    if (!validPin(this.enteredPin)) {
      this.pinError = 'Bitte deinen vierstelligen PIN eingeben.';
      return;
    }
    const request = this.pinRequest,
      id = this.person()!.id,
      pin = this.enteredPin;
    this.pinBusy = true;
    this.pinError = '';
    try {
      const correct = await this.access.verify(id, pin);
      if (request !== this.pinRequest || this.person()?.id !== id || !this.pinDialog) return;
      if (!correct) {
        this.pinError = this.access.blockedSeconds(id)
          ? 'Zu viele Fehlversuche. Bitte 30 Sekunden warten.'
          : 'Der PIN stimmt nicht. Bitte versuche es erneut.';
        this.enteredPin = '';
        return;
      }
      this.access.unlock(id);
      this.accountOpen.set(true);
      this.pinDialog = false;
      this.enteredPin = '';
      this.lastActivity = Date.now();
    } catch (error) {
      if (request === this.pinRequest) this.pinError = (error as Error).message;
    } finally {
      if (request === this.pinRequest) this.pinBusy = false;
    }
  }
  /**
   * Ändert eine Warenkorbmenge innerhalb von null bis 99 Stück.
   * @remarks Bei laufender oder unbestätigter Buchung bleibt der Warenkorb unverändert.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   * @param delta - Änderung der Stückzahl, üblicherweise plus oder minus eins.
   */
  quantity(id: string, delta: number) {
    if (this.busy || this.bookingUncertain) return;
    this.cart.update(
      /**
       * Ersetzt die Artikelmenge im Warenkorb unter Einhaltung der Grenze null bis 99.
       * @param c - Aktueller Warenkorb beziehungsweise Artikelkategorie.
       * @returns Neuer Warenkorb mit begrenzter Stückzahl.
       */
      (c) => ({ ...c, [id]: Math.min(99, Math.max(0, (c[id] || 0) + delta)) }),
    );
  }
  /**
   * Entfernt einen Artikel aus dem noch veränderbaren Warenkorb.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   */
  remove(id: string) {
    if (this.busy || this.bookingUncertain) return;
    this.cart.update(
      /**
       * Setzt die Menge des entfernten Artikels im Warenkorb auf null.
       * @param c - Aktueller Warenkorb beziehungsweise Artikelkategorie.
       * @returns Neuer Warenkorb ohne positive Menge des Artikels.
       */
      (c) => ({ ...c, [id]: 0 }),
    );
  }
  /**
   * Beendet die Selbstbedienung und entfernt Personen-, PIN- und Warenkorbdaten vom Bildschirm.
   * @remarks Während einer laufenden Buchung bleibt der Vorgang bestehen, bis dessen Antwort verarbeitet ist.
   */
  finish() {
    if (this.busy) return;
    this.bookingUncertain = false;
    this.bookingKey = requestId();
    this.pinRequest++;
    this.access.lock();
    this.pinDialog = false;
    this.enteredPin = '';
    this.pinError = '';
    this.pinBusy = false;
    this.person.set(null);
    this.cart.set({});
    this.success.set(null);
    this.accountOpen.set(false);
    this.intent.set('order');
    this.query = '';
    this.error = '';
    this.basketOpen = false;
    this.idle.set(false);
    this.lastActivity = Date.now();
  }
  /**
   * Schließt den Inaktivitätsdialog und beginnt eine neue Aktivitätsfrist.
   */
  continue() {
    this.idle.set(false);
    this.lastActivity = Date.now();
  }
  /**
   * Öffnet eine neue Gastanlage mit leeren Eingaben und eigenem Vorgangsschlüssel.
   */
  openGuest() {
    this.guestKey = requestId();
    this.guestRequest++;
    this.first = '';
    this.last = '';
    this.guestNumber = '';
    this.guestPin = '';
    this.guestPinConfirmation = '';
    this.error = '';
    this.duplicate = null;
    this.guestBusy = false;
    this.guestDialog = true;
  }
  /**
   * Ermittelt den vorgesehenen Anfangs-PIN aus der Gast-Mitgliedsnummer.
   * @returns Vierstelliger Anfangs-PIN oder Gedankenstrich bei ungültiger Nummer.
   */
  guestInitialPin() {
    try {
      return memberInitialPin(this.guestNumber);
    } catch {
      return '—';
    }
  }
  /**
   * Prüft Gastname und PIN-Eingaben und legt den Gast über die öffentliche API an.
   * @remarks Wiederholungen verwenden denselben Vorgangsschlüssel. Veraltete Dialogantworten bleiben ohne Anzeige; Fehler erscheinen im Formular.
   */
  async addGuest() {
    if (this.guestBusy) return;
    const first = this.first.trim(),
      last = this.last.trim();
    this.error = '';
    this.duplicate = null;
    if (!first || !last) {
      this.error = 'Bitte Vorname und Nachname eingeben.';
      return;
    }
    const normalized = `${first} ${last}`.toLocaleLowerCase('de');
    this.duplicate =
      this.store.state().people.find(
        /**
         * Erkennt bereits vorhandene Personen anhand des normalisierten vollständigen Namens.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Wahr bei bereits vorhandenem Gast- oder Mitgliedsnamen.
         */
        (p) => fullName(p).toLocaleLowerCase('de') === normalized,
      ) || null;
    if (this.duplicate) {
      this.error = 'Diese Person gibt es bereits. Bitte nutze das vorhandene Konto.';
      return;
    }
    let number: string | undefined;
    try {
      if (this.guestNumber.trim()) number = normalizeMemberNumber(this.guestNumber);
    } catch (error) {
      this.error = (error as Error).message;
      return;
    }
    if (
      number &&
      this.store.state().people.some(
        /**
         * Erkennt eine bereits vergebene Mitgliedsnummer.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Wahr bei identischer normalisierter Mitgliedsnummer.
         */
        (p) => p.memberNumber === number,
      )
    ) {
      this.error =
        'Diese SV-Mitgliedsnummer ist bereits hinterlegt. Bitte das vorhandene Konto verwenden.';
      return;
    }
    if (!number && !validPin(this.guestPin)) {
      this.error = 'Bitte einen PIN mit genau vier Ziffern festlegen.';
      return;
    }
    if (!number && this.guestPin !== this.guestPinConfirmation) {
      this.error = 'Die beiden PIN-Eingaben stimmen nicht überein.';
      return;
    }
    this.guestBusy = true;
    const request = this.guestRequest;
    try {
      const p = await this.store.mutate<Person>(
        '/guests',
        'POST',
        { first, last, ...(number ? { memberNumber: number } : { pin: this.guestPin }) },
        this.guestKey,
        'public',
      );
      if (!this.guestDialog || request !== this.guestRequest) return;
      this.guestPin = '';
      this.guestPinConfirmation = '';
      this.guestDialog = false;
      this.intent.set('order');
      this.choose(p);
    } catch (error) {
      if (request === this.guestRequest) this.error = (error as Error).message;
    } finally {
      if (request === this.guestRequest) this.guestBusy = false;
    }
  }
  /**
   * Übermittelt einen Verzehrvorgang mit unverändertem Inhalt bei Wiederholungen.
   * @remarks Ganze Cent und erwartete Preise bleiben je Vorgangsschlüssel stabil. Bei unklarem Status wird derselbe Vorgang erneut geprüft.
   */
  async book() {
    if (this.busy || !this.person() || this.total() <= 0) return;
    this.busy = true;
    try {
      const b = await this.store.book(this.person()!.id, this.cart(), this.bookingKey);
      this.bookingUncertain = false;
      this.success.set(b);
      this.cart.set({});
      this.resetAt = Date.now();
      this.remaining.set(5);
      this.basketOpen = false;
    } catch (error) {
      this.error = (error as Error).message;
      this.bookingUncertain =
        error instanceof ApiError && (error.status === 0 || error.status >= 500);
      if (!this.bookingUncertain) {
        this.bookingKey = requestId();
        if (error instanceof ApiError && error.status === 409) await this.store.refresh();
      }
    } finally {
      this.busy = false;
    }
  }
}
