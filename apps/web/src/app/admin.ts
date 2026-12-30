import {
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  HostListener,
  OnDestroy,
} from '@angular/core';
import { InvoicesComponent } from './invoices';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { DialogModule } from 'primeng/dialog';
import { ChartModule } from 'primeng/chart';
import { AppStore, requestId } from './app-store.service';
import type { AdminUser } from '@svog/shared';
/** Beschreibt einen serverseitig autorisierten Änderungsnachweis ohne vertrauliche Vollinhalte. */
interface AuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  entityId: string;
  reason?: string;
}
import {
  Person,
  Article,
  Booking,
  fullName,
  bookingSum,
  account,
  outstandingMonths,
  PaymentMethod,
  paymentMethod,
  paymentLabel,
} from './domain';
import { IconComponent } from './ui';
import {
  DateRange,
  PeriodPreset,
  dayKey,
  withinRange,
  presetRange,
  previousRange,
  previousYearRange,
  rangeError,
  rangeLabel,
  rangeBuckets,
} from './date-range';
import { AccountAccessService } from './account-access.service';
import { memberInitialPin, normalizeMemberNumber, validPin } from './pin';
import { MonthlyReceiptComponent } from './monthly-receipt.component';
/** Stellt Stammdatenpflege, Konten, Zahlungen und Auswertungen für die serverseitig geprüfte Verwaltungsrolle bereit. */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [
    FormsModule,
    InvoicesComponent,
    TableModule,
    DialogModule,
    ChartModule,
    IconComponent,
    MonthlyReceiptComponent,
  ],
  templateUrl: './admin.html',
})
export class AdminComponent implements OnDestroy {
  readonly personRowTrackBy =
  /**
   * Erhält Personenzeilen bei neu berechneten Kontowerten auch während eines Antippens.
   * @param _index - Aktuelle Zeilenposition; für die stabile Identität nicht erforderlich.
   * @param person - Person der Tabellenzeile mit unveränderlicher Kennung.
   * @returns Stabile Personenkennung zur Wiederverwendung des bestehenden Buttons.
   */
  (_index: number, person: Person) => person.id;
  store = inject(AppStore);
  private changeDetector = inject(ChangeDetectorRef);
  readOnly = input(false);
  actor = input('Verwaltung');
  exit = output();
  logout = output();
  online = output();
  access = inject(AccountAccessService);
  memberNumber = '';
  personPin = '';
  personPinConfirmation = '';
  resetPersonPin = false;
  personBusy = false;
  private personRequest = 0;
  page = signal('dashboard');
  collapsed = false;
  menuOpen = false;
  filtersOpen = false;

  /** Schließt die schmale Navigation und hält den Tastaturfokus sichtbar. */
  closeMenu() {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    document.getElementById('admin-menu-toggle')?.focus();
  }
  query = '';
  status = 'all';
  period = signal<PeriodPreset>('month');
  category = signal('Alle');
  toast = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  range = signal<DateRange>(presetRange('month'));
  comparison = signal<DateRange | null>(null);
  startDate = this.range().start;
  endDate = this.range().end;
  compareMode: 'none' | 'previous' | 'year' | 'custom' = 'none';
  compareStart = '';
  compareEnd = '';
  rangeErrorMessage = '';
  dialog = '';
  error = '';
  selectedPerson: Person | null = null;
  selectedBooking: Booking | null = null;
  editId = '';
  first = '';
  last = '';
  personKind: 'member' | 'guest' = 'member';
  articleName = '';
  articleSize = '';
  articleCategory = 'Alkoholfrei';
  price: number | null = null;
  amount: number | null = null;
  payPerson = '';
  private paymentInvoiceRevision = 0;
  payInvoiceId = '';
  paymentInvoices: import('@svog/shared').InvoiceSummary[] = [];
  /** Lädt offene Rechnungen zur Zuordnung eines Bankeingangs. */
  async loadPaymentInvoices() {
    const revision=++this.paymentInvoiceRevision, person=this.payPerson, method=this.payMethod;
    this.payInvoiceId=''; this.paymentInvoices=[];
    if(!this.payPerson) return;
    try { const response=(await this.store.request<{invoices:import('@svog/shared').InvoiceSummary[]}>('/admin/invoices?personId='+encodeURIComponent(person))); if(revision!==this.paymentInvoiceRevision || person!==this.payPerson || method!==this.payMethod) return; this.paymentInvoices=response.invoices.filter(/** Prüft offene und gültige Rechnungen. @param i - Rechnung. @returns Wahr bei offenem Rest. */ i=>i.status!=='cancelled' && i.open>0); } catch(error) { if(revision===this.paymentInvoiceRevision) this.error=(error as Error).message; } finally { if(revision===this.paymentInvoiceRevision) this.changeDetector.markForCheck(); }
  }
  payMethod: PaymentMethod = 'cash';
  payDate = '';
  reason = '';
  quantities: number[] = [];
  mutationBusy = false;
  private commandKey = requestId();
  selectedPaymentId = '';
  oldPassword = '';
  newPassword = '';
  confirmPassword = '';
  settingsError = '';
  newUserName = '';
  newUserDisplay = '';
  newUserPassword = '';
  newUserRole: 'cashier' | 'board' = 'cashier';
  users = signal<import('@svog/shared').AdminUser[]>([]);
  auditEvents = signal<
    { id: string; at: string; actor: string; action: string; entityId: string; reason?: string }[]
  >([]);
  private activity = Date.now();
  private idleTimer = setInterval(
    /**
     * Fordert nach zehn Minuten ohne Verwaltungsaktivität die Abmeldung an.
     */
    () => {
      if (Date.now() - this.activity > 600000) this.logout.emit();
    },
    10000,
  );
  /**
   * Initialisiert die zur Rolle und Sitzung passende Anzeige und beobachtet deren Änderungen.
   */
  constructor() {
    effect(
      /**
       * Setzt bei schreibgeschütztem Berichtsbetrieb Navigation und Bearbeitungseingaben zurück.
       */
      () => {
        if (this.readOnly()) {
          this.page.set('dashboard');
          this.dialog = '';
          this.query = '';
          this.category.set('Alle');
        }
      },
    );
  }
  /**
   * Vermerkt eine Zeigereingabe als letzte Aktivität der Verwaltung.
   */
  @HostListener('document:pointerdown') touch() {
    this.activity = Date.now();
  } /**
   * Vermerkt eine Tastatureingabe als letzte Aktivität der Verwaltung.
   */
  @HostListener('document:keydown') key() {
    this.activity = Date.now();
  }
  /**
   * Beendet die zur Komponente beziehungsweise zum Dienst gehörenden Timer und Aufräumarbeiten.
   */
  ngOnDestroy() {
    clearInterval(this.idleTimer);
    clearTimeout(this.toastTimer);
  }
  nav = [
    ['dashboard', 'th-large', 'Dashboard'],
    ['members', 'users', 'Mitglieder'],
    ['guests', 'user-plus', 'Gäste'],
    ['articles', 'tags', 'Artikel und Preise'],
    ['bookings', 'receipt', 'Buchungen'],
    ['accounts', 'wallet', 'Mitgliederkonten'],
    ['payments', 'money-bill', 'Zahlungen'],
    ['invoices', 'file-pdf', 'Rechnungen'],
    ['receipt', 'file-pdf', 'Monatsbeleg'],
    ['stats', 'chart-bar', 'Auswertungen'],
    ['settings', 'cog', 'Einstellungen'],
  ];
  categories = ['Alkoholfrei', 'Bier', 'Heißgetränke', 'Speisen', 'Sonstiges'];
  name = fullName;
  sum = bookingSum;
  paymentLabel = paymentLabel;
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
    return d ? new Date(d).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) : '—';
  }
  /**
   * Ermittelt den aktuellen Zeitpunkt für die Verwaltungsanzeige.
   * @returns UTC-Zeitstempel im ISO-Format.
   */
  nowDate() {
    return new Date().toISOString();
  }
  /**
   * Liest eine Corporate-Design-Farbe aus den CSS-Variablen des Dokuments.
   * @param token - Name einer CSS-Custom-Property des Vereinsdesigns.
   * @returns Bereinigter CSS-Farbwert des angeforderten Tokens.
   */
  color(token: string) {
    return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  }
  /**
   * Formatiert einen Monats-Schlüssel als deutschen Monatsnamen mit Jahr.
   * @param d - Monatsschlüssel im Format YYYY-MM.
   * @returns Deutsche Monatsbezeichnung mit vierstelligem Jahr.
   */
  monthLabel(d: string) {
    return new Date(d + '-01T12:00:00').toLocaleDateString('de-DE', {
      month: 'long',
      year: 'numeric',
    });
  }
  /**
   * Ermittelt die Überschrift des aktiven Verwaltungsbereichs.
   * @returns Beschriftung des Navigationspunkts oder Dashboard als Rückfallwert.
   */
  heading() {
    return (
      this.nav.find(
        /**
         * Findet den Navigationspunkt der aktiven Verwaltungsseite.
         * @param n - Betrag in ganzen Cent.
         * @returns Wahr für die aktive Seitenkennung.
         */
        (n) => n[0] === this.page(),
      )?.[2] || 'Dashboard'
    );
  }
  /**
   * Ermittelt den erklärenden Text des aktiven Verwaltungsbereichs.
   * @returns Bereichsspezifischer Beschreibungstext.
   */
  description() {
    return (
      {
        dashboard: 'Ein Überblick über euren Verzehr und die Vereinskasse.',
        members: 'Mitglieder pflegen und ihre Verzehrkonten im Blick behalten.',
        guests: 'Spontane Besuche. Einfache Verwaltung.',
        articles: 'Euer Sortiment, eure Preise. Historische Buchungen bleiben erhalten.',
        bookings: 'Jeder Verzehr nachvollziehbar – auch nach einer Korrektur.',
        accounts: 'Alle Beträge bleiben über Monatsgrenzen hinweg nachvollziehbar.',
        payments: 'Bargeld und eingegangene Banküberweisungen dokumentieren und zuordnen.',
        receipt:
          'Der monatliche Beleg über tatsächlich erhaltenes Bargeld mit separater Überweisungsübersicht und PDF-Export.',
        stats: 'Was wird gern gewählt? Eine Grundlage für euren nächsten Einkauf.',
        settings: 'Persönlicher Zugang, Verwaltungskonten und nachvollziehbare Änderungen.',
      } as Record<string, string>
    )[this.page()];
  }
  /**
   * Öffnet einen Verwaltungsbereich und setzt dessen Such- und Fehlereingaben zurück.
   * @remarks Beim Öffnen der Einstellungen werden Auditdaten und berechtigte Verwaltungskonten nachgeladen.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   */
  go(id: string) {
    this.closeMenu();
    this.page.set(id);
    this.query = '';
    this.status = 'all';
    this.error = '';
    if (id === 'settings') void this.loadSettings();
  }
  /**
   * Prüft, ob ein Buchungs- oder Zahlungsdatum im gewählten Zeitraum liegt.
   * @param d - ISO-Datum beziehungsweise UTC-Zeitstempel.
   * @returns Wahr innerhalb der einschließlich geltenden Berliner Datumsgrenzen.
   */
  matchesDate(d: string) {
    return withinRange(d, this.range());
  }
  labelRange = rangeLabel;
  /**
   * Übernimmt eine Zeitraumvorgabe und wendet deren Datumsgrenzen an.
   * @param preset - Vordefinierter Zeitraum oder freie Auswahl.
   */
  setPeriod(preset: PeriodPreset) {
    this.period.set(preset);
    if (preset === 'custom') {
      this.filtersOpen = true;
      return;
    }
    const r = presetRange(preset);
    this.startDate = r.start;
    this.endDate = r.end;
    this.applyDates();
  }
  /**
   * Ändert eine vorläufige Datumsgrenze und aktiviert die freie Zeitraumwahl.
   * @param field - Zu bearbeitende Start- oder Endgrenze.
   * @param value - Datum im Format YYYY-MM-DD.
   */
  editDate(field: 'start' | 'end', value: string) {
    if (field === 'start') this.startDate = value;
    else this.endDate = value;
    this.period.set('custom');
    this.rangeErrorMessage = '';
  }
  /**
   * Aktiviert den gewünschten Vergleichszeitraum oder entfernt den Vergleich.
   * @param mode - Gewünschter Vergleichsmodus.
   */
  setComparison(mode: 'none' | 'previous' | 'year' | 'custom') {
    this.compareMode = mode;
    this.rangeErrorMessage = '';
    if (mode === 'none') {
      this.comparison.set(null);
      return;
    }
    const r =
      mode === 'previous'
        ? previousRange(this.range())
        : mode === 'year'
          ? previousYearRange(this.range())
          : this.comparison() || previousYearRange(this.range());
    this.compareStart = r.start;
    this.compareEnd = r.end;
    this.comparison.set(r);
  }
  /**
   * Prüft die eingegebenen Datumsbereiche und übernimmt nur gültige Haupt- und Vergleichszeiträume.
   */
  applyDates() {
    const r = { start: this.startDate, end: this.endDate };
    this.rangeErrorMessage = rangeError(r);
    if (this.rangeErrorMessage) return;
    let compare: DateRange | null = null;
    if (this.compareMode === 'previous') compare = previousRange(r);
    if (this.compareMode === 'year') compare = previousYearRange(r);
    if (this.compareMode === 'custom') {
      compare = { start: this.compareStart, end: this.compareEnd };
      const error = rangeError(compare);
      if (error) {
        this.rangeErrorMessage = 'Vergleich: ' + error;
        return;
      }
    }
    this.filtersOpen = false;
    this.range.set(r);
    this.comparison.set(compare);
    if (compare) {
      this.compareStart = compare.start;
      this.compareEnd = compare.end;
    }
  }
  /**
   * Prüft, ob noch nicht übernommene Datumsänderungen vorliegen.
   * @returns Wahr bei Abweichung vom aktuell angewendeten Zeitraum.
   */
  datesPending() {
    return (
      this.startDate !== this.range().start ||
      this.endDate !== this.range().end ||
      (this.compareMode === 'custom' &&
        (this.compareStart !== this.comparison()?.start ||
          this.compareEnd !== this.comparison()?.end))
    );
  }
  /**
   * Summiert Artikelmengen und historische Umsätze im gewählten Zeitraum und Kategoriefilter.
   * @param range - Einschließlich geltende Datumsgrenzen in Europe/Berlin.
   * @returns Nach Menge absteigend sortierte Artikelwerte; Umsatz in ganzen Cent.
   */
  articlesInRange(range: DateRange) {
    const map = new Map<
      string,
      { id: string; name: string; category: string; quantity: number; revenue: number }
    >();
    for (const b of this.ledger().filter(
      /**
       * Prüft das Vorgangsdatum gegen die einschließlich geltenden Berliner Datumsgrenzen.
       * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
       * @returns Wahr für den gewählten Zeitraum und gegebenenfalls den Kategoriefilter.
       */
      (b) => withinRange(b.date, range),
    ))
      for (const l of b.lines) {
        if (this.category() !== 'Alle' && l.category !== this.category()) continue;
        const a = map.get(l.articleId) || {
          id: l.articleId,
          name: l.name,
          category: l.category,
          quantity: 0,
          revenue: 0,
        };
        a.quantity += l.quantity;
        a.revenue += l.quantity * l.price;
        map.set(l.articleId, a);
      }
    return [...map.values()].sort(
      /**
       * Sortiert Artikel nach absteigender Verbrauchsmenge.
       * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
       * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
       * @returns Sortierwert für die Mengenreihenfolge.
       */
      (a, b) => b.quantity - a.quantity,
    );
  }
  ledger = computed(
    /**
     * Ermittelt alle wirksamen Verzehrbuchungen für die Auswertung.
     * @returns Buchungen mit Status posted.
     */
    () =>
      this.store.state().bookings.filter(
        /**
         * Beschränkt die Auswahl auf wirksame Verzehrbuchungen.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Wahr für gebuchte Vorgänge.
         */
        (b) => b.status === 'posted',
      ),
  );
  filtered = computed(
    /**
     * Begrenzt Auswertungsbuchungen auf Zeitraum und Kategorie.
     * @returns Buchungen mit mindestens einer passenden Position.
     */
    () =>
      this.ledger()
        .filter(
          /**
           * Prüft Zeitraum und gegebenenfalls Suchtext des angezeigten Vorgangs.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Wahr für einen passenden Vorgang.
           */
          (b) => this.matchesDate(b.date),
        )
        .map(
          /**
           * Übernimmt die Buchung mit ausschließlich zur Kategorie passenden Positionen.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Buchung mit gefilterten historischen Verzehrpositionen.
           */
          (b) => ({
            ...b,
            lines: b.lines.filter(
              /**
               * Prüft die Artikelposition gegen die gewählte Kategorie.
               * @param l - Historische Verzehrposition mit Stückzahl und Preis in Cent.
               * @returns Wahr für die gewählte Kategorie oder die Gesamtauswahl.
               */
              (l) => this.category() === 'Alle' || l.category === this.category(),
            ),
          }),
        )
        .filter(
          /**
           * Entfernt Buchungen ohne Position im gewählten Kategoriefilter.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Anzahl passender Positionen; null Positionen werden ausgefiltert.
           */
          (b) => b.lines.length,
        ),
  );
  metrics = computed(
    /**
     * Berechnet Dashboard-Kennzahlen aus Verzehr, offenen Konten und Bargeldeingängen.
     * @returns Umsatz, offene Beträge und Bargeld in Cent sowie Buchungs- und Personenanzahlen.
     */
    () => {
      const s = this.store.state(),
        rows = s.people.map(
          /**
           * Berechnet das Konto einer Person für die Dashboard-Summen.
           * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
           * @returns Verzehr, Zahlungen und offener Saldo in Cent.
           */
          (p) => account(s, p.id),
        );
      return {
        revenue: this.filtered().reduce(
          /**
           * Addiert den historischen Verzehr einer Buchung zur Cent-Summe.
           * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Fortgeschriebener Gesamtbetrag in ganzen Cent.
           */
          (s, b) => s + bookingSum(b),
          0,
        ),
        open: rows.reduce(
          /**
           * Addiert einen offenen Restbetrag.
           * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
           * @param r - Kontowert beziehungsweise zu exportierende Zeile.
           * @returns Fortgeschriebener offener Saldo in ganzen Cent.
           */
          (s, r) => s + r.open,
          0,
        ),
        payments: s.payments
          .filter(
            /**
             * Prüft Zeitraum und gegebenenfalls Suchtext des angezeigten Vorgangs.
             * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
             * @returns Wahr für einen passenden Vorgang.
             */
            (p) => paymentMethod(p) === 'cash' && this.matchesDate(p.date),
          )
          .reduce(
            /**
             * Addiert einen wirksamen Zahlungseingang.
             * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
             * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
             * @returns Fortgeschriebene Zahlungssumme in ganzen Cent.
             */
            (s, p) => s + p.amount,
            0,
          ),
        count: this.filtered().length,
        people: rows.filter(
          /**
           * Prüft auf einen noch offenen Kontobetrag.
           * @param r - Kontowert beziehungsweise zu exportierende Zeile.
           * @returns Wahr bei positivem Saldo in Cent.
           */
          (r) => r.open > 0,
        ).length,
      };
    },
  );
  articleStats = computed(
    /**
     * Berechnet die Artikelstatistik des gewählten Zeitraums.
     * @returns Nach Menge sortierte Artikel mit Umsatz in Cent.
     */
    () => this.articlesInRange(this.range()),
  );
  referenceStats = computed(
    /**
     * Berechnet die Artikelstatistik des Vergleichszeitraums.
     * @returns Vergleichsartikel oder eine leere Liste ohne Vergleich.
     */
    () => (this.comparison() ? this.articlesInRange(this.comparison()!) : []),
  );
  referenceMetrics = computed(
    /**
     * Berechnet die Kennzahlen für den Vergleichszeitraum.
     * @returns Vergleichsumsatz und Bargeld in Cent sowie Buchungsanzahl.
     */
    () => {
      const r = this.comparison();
      if (!r) return { revenue: 0, payments: 0, count: 0 };
      return {
        revenue: this.referenceStats().reduce(
          /**
           * Addiert den historischen Artikelumsatz.
           * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @returns Fortgeschriebener Umsatz in ganzen Cent.
           */
          (s, a) => s + a.revenue,
          0,
        ),
        payments: this.store
          .state()
          .payments.filter(
            /**
             * Prüft das Vorgangsdatum gegen die einschließlich geltenden Berliner Datumsgrenzen.
             * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
             * @returns Wahr für den gewählten Zeitraum und gegebenenfalls den Kategoriefilter.
             */
            (p) => paymentMethod(p) === 'cash' && withinRange(p.date, r),
          )
          .reduce(
            /**
             * Addiert einen wirksamen Zahlungseingang.
             * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
             * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
             * @returns Fortgeschriebene Zahlungssumme in ganzen Cent.
             */
            (s, p) => s + p.amount,
            0,
          ),
        count: this.ledger().filter(
          /**
           * Prüft die Artikelposition gegen die gewählte Kategorie.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Wahr für die gewählte Kategorie oder die Gesamtauswahl.
           */
          (b) =>
            withinRange(b.date, r) &&
            b.lines.some(
              /**
               * Prüft den gewählten Artikelfilter.
               * @param l - Historische Verzehrposition mit Stückzahl und Preis in Cent.
               * @returns Wahr für eine zur Kategorieauswahl passende Position.
               */
              (l) => this.category() === 'Alle' || l.category === this.category(),
            ),
        ).length,
      };
    },
  );
  comparisonRows = computed(
    /**
     * Verknüpft aktuelle Kennzahlen mit ihren Vergleichswerten.
     * @returns Beschriftete Umsatz-, Bargeld- und Buchungskennzahlen mit Einheitenkennzeichnung.
     */
    () => [
      {
        label: 'Verzehrumsatz',
        value: this.metrics().revenue,
        reference: this.referenceMetrics().revenue,
        money: true,
      },
      {
        label: 'Barzahlungen (alle Kategorien)',
        value: this.metrics().payments,
        reference: this.referenceMetrics().payments,
        money: true,
      },
      {
        label: 'Verzehrbuchungen',
        value: this.metrics().count,
        reference: this.referenceMetrics().count,
        money: false,
      },
    ],
  );
  articleComparison = computed(
    /**
     * Vereinigt Artikel aus Auswahl und Vergleich für die Gegenüberstellung.
     * @returns Nach aktueller und anschließend nach Vergleichsmenge sortierte Artikelwerte.
     */
    () => {
      const current = this.articleStats(),
        reference = this.referenceStats(),
        ids = new Set([
          ...current.map(
            /**
             * Entnimmt die Artikelkennung für die Zusammenführung der Vergleichslisten.
             * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
             * @returns Stabile Artikelkennung.
             */
            (a) => a.id,
          ),
          ...reference.map(
            /**
             * Entnimmt die Artikelkennung für die Zusammenführung der Vergleichslisten.
             * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
             * @returns Stabile Artikelkennung.
             */
            (a) => a.id,
          ),
        ]);
      return [...ids]
        .map(
          /**
           * Führt Auswahl- und Vergleichswerte einer Artikelkennung zusammen.
           * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
           * @returns Artikel mit Stückzahlen und Umsätzen in Cent; fehlende Werte werden null.
           */
          (id) => {
            const a = current.find(
                /**
                 * Prüft die Übereinstimmung mit der gesuchten Kennung.
                 * @param x - Vorgang beziehungsweise Vergleichsartikel des aktuellen Verarbeitungsschritts.
                 * @returns Wahr bei identischer Kennung.
                 */
                (x) => x.id === id,
              ),
              b = reference.find(
                /**
                 * Prüft die Übereinstimmung mit der gesuchten Kennung.
                 * @param x - Vorgang beziehungsweise Vergleichsartikel des aktuellen Verarbeitungsschritts.
                 * @returns Wahr bei identischer Kennung.
                 */
                (x) => x.id === id,
              );
            return {
              id,
              name: (a || b)!.name,
              currentQuantity: a?.quantity || 0,
              referenceQuantity: b?.quantity || 0,
              currentRevenue: a?.revenue || 0,
              referenceRevenue: b?.revenue || 0,
            };
          },
        )
        .sort(
          /**
           * Sortiert den Artikelvergleich nach Auswahlmenge und danach Vergleichsmenge.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Sortierwert für absteigende Stückzahlen.
           */
          (a, b) =>
            b.currentQuantity - a.currentQuantity || b.referenceQuantity - a.referenceQuantity,
        );
    },
  );
  /**
   * Formatiert eine Kennzahl passend zu ihrer Geld- oder Mengeneinheit.
   * @param value - Aktueller Kennzahlenwert in Cent bei Geldbeträgen, sonst Stückzahl.
   * @param money - Wahr für Centbeträge, falsch für Stückzahlen.
   * @returns Deutscher Eurobetrag oder formatierte Stückzahl.
   */
  comparisonValue(value: number, money: boolean) {
    return money ? this.money(value) : value.toLocaleString('de-DE');
  }
  /**
   * Formatiert die Differenz zwischen Auswahl und Vergleich mit Vorzeichen.
   * @param value - Aktueller Kennzahlenwert in Cent bei Geldbeträgen, sonst Stückzahl.
   * @param reference - Vergleichswert in derselben Einheit wie der aktuelle Wert.
   * @param money - Wahr für Centbeträge, falsch für Stückzahlen.
   * @returns Differenz als Eurobetrag oder Stückzahl.
   */
  comparisonDelta(value: number, reference: number, money: boolean) {
    const diff = value - reference;
    return (diff > 0 ? '+' : '') + this.comparisonValue(diff, money);
  }
  /**
   * Berechnet die relative Änderung mit ausdrücklicher Behandlung einer fehlenden Vergleichsbasis.
   * @param value - Aktueller Kennzahlenwert in Cent bei Geldbeträgen, sonst Stückzahl.
   * @param reference - Vergleichswert in derselben Einheit wie der aktuelle Wert.
   * @returns Prozentangabe oder Hinweis auf eine Vergleichsbasis von null.
   */
  comparisonPercent(value: number, reference: number) {
    if (reference === 0) return value === 0 ? '0 %' : 'Keine prozentuale Basis';
    const difference = (value - reference) / reference;
    return `${difference > 0 ? '+' : ''}${(difference * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
  }
  charts = computed(
    /**
     * Berechnet die Diagrammdaten mit historischen Preisen und Berliner Abschnittsgrenzen.
     * @returns Datensätze für Umsatz und Forderungen in Euro sowie Artikel- und Kategorienmengen in Stück.
     */
    () => {
      const s = this.store.state(),
        buckets = rangeBuckets(this.range()),
        labels = buckets.map(
          /**
           * Entnimmt die Beschriftung eines Berliner Zeitabschnitts.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Lesbare Abschnittsbeschriftung.
           */
          (b) => b.label,
        );
      const rev = buckets.map(
        /**
         * Summiert den Verzehr im Diagrammabschnitt.
         * @param bucket - Berliner Zeitabschnitt mit einschließlich geltenden Tagesgrenzen.
         * @returns Abschnittsumsatz in Euro.
         */
        (bucket) =>
          this.filtered()
            .filter(
              /**
               * Prüft das Vorgangsdatum gegen die einschließlich geltenden Berliner Datumsgrenzen.
               * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
               * @returns Wahr für den gewählten Zeitraum und gegebenenfalls den Kategoriefilter.
               */
              (b) => withinRange(b.date, bucket),
            )
            .reduce(
              /**
               * Addiert den historischen Verzehr zum Diagrammwert.
               * @param v - Bisheriger Diagrammwert in Euro beziehungsweise zu maskierender CSV-Zellwert.
               * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
               * @returns Fortgeschriebener Umsatz in Euro.
               */
              (v, b) => v + bookingSum(b) / 100,
              0,
            ),
      );
      const debt = buckets.map(
        /**
         * Berechnet den offenen kumulierten Saldo zum Berliner Abschnittsende.
         * @param bucket - Berliner Zeitabschnitt mit einschließlich geltenden Tagesgrenzen.
         * @returns Verzehr abzüglich wirksamer Zahlungen in Euro.
         */
        (bucket) =>
          this.ledger()
            .filter(
              /**
               * Begrenzt Vorgänge auf den jeweiligen Berliner Abschnittsabschluss.
               * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
               * @returns Wahr bis einschließlich Abschnittsende.
               */
              (b) => dayKey(new Date(b.date)) <= bucket.end,
            )
            .reduce(
              /**
               * Addiert den historischen Verzehr zum Diagrammwert.
               * @param v - Bisheriger Diagrammwert in Euro beziehungsweise zu maskierender CSV-Zellwert.
               * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
               * @returns Fortgeschriebener Umsatz in Euro.
               */
              (v, b) => v + bookingSum(b) / 100,
              0,
            ) -
          s.payments
            .filter(
              /**
               * Begrenzt Vorgänge auf den jeweiligen Berliner Abschnittsabschluss.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Wahr bis einschließlich Abschnittsende.
               */
              (p) => dayKey(new Date(p.date)) <= bucket.end,
            )
            .reduce(
              /**
               * Addiert einen Zahlungseingang zum Diagrammwert.
               * @param v - Bisheriger Diagrammwert in Euro beziehungsweise zu maskierender CSV-Zellwert.
               * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
               * @returns Fortgeschriebener Zahlungseingang in Euro.
               */
              (v, p) => v + p.amount / 100,
              0,
            ),
      );
      const top = this.articleStats().slice(0, 5),
        cats = this.categories.map(
          /**
           * Summiert verbrauchte Stückzahlen einer Artikelkategorie.
           * @param c - Aktueller Warenkorb beziehungsweise Artikelkategorie.
           * @returns Verbrauchte Stückzahl dieser Kategorie.
           */
          (c) =>
            this.articleStats()
              .filter(
                /**
                 * Prüft den gewählten Artikelfilter.
                 * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
                 * @returns Wahr für eine zur Kategorieauswahl passende Position.
                 */
                (a) => a.category === c,
              )
              .reduce(
                /**
                 * Addiert die verbrauchten Artikelstücke.
                 * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
                 * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
                 * @returns Fortgeschriebene Gesamtstückzahl.
                 */
                (s, a) => s + a.quantity,
                0,
              ),
        );
      return {
        revenue: {
          labels,
          datasets: [
            {
              label: 'Verzehrumsatz in Euro',
              data: rev,
              borderColor: this.color('--color-primary'),
              backgroundColor: this.color('--color-blue-soft'),
              fill: true,
              tension: 0.35,
              pointRadius: 4,
              borderWidth: 2,
            },
          ],
        },
        debt: {
          labels,
          datasets: [
            {
              label: 'Offene Forderungen bis Abschnittsende in Euro',
              data: debt,
              borderColor: this.color('--color-accent-dark'),
              backgroundColor: this.color('--color-background'),
              fill: true,
              tension: 0.35,
              pointRadius: 3,
              borderWidth: 2,
            },
          ],
        },
        top: {
          labels: top.map(
            /**
             * Entnimmt den Artikelnamen für die Diagrammbeschriftung.
             * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
             * @returns Lesbarer Artikelname.
             */
            (a) => a.name,
          ),
          datasets: [
            {
              label: 'Stück',
              data: top.map(
                /**
                 * Entnimmt die verbrauchte Artikelmenge für das Diagramm.
                 * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
                 * @returns Verbrauchte Stückzahl.
                 */
                (a) => a.quantity,
              ),
              backgroundColor: [
                this.color('--color-primary'),
                this.color('--color-chart-secondary'),
                this.color('--color-chart-muted'),
                this.color('--color-accent'),
                this.color('--color-accent-dark'),
              ],
              borderRadius: 5,
            },
          ],
        },
        categories: {
          labels: this.categories,
          datasets: [
            {
              data: cats,
              backgroundColor: [
                this.color('--color-primary'),
                this.color('--color-accent'),
                this.color('--color-chart-tertiary'),
                this.color('--color-accent-dark'),
                this.color('--color-chart-neutral'),
              ],
              borderWidth: 0,
            },
          ],
        },
      };
    },
  );
  chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 },
    plugins: { legend: { display: false } },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          color: this.color('--color-text-secondary'),
          font: { family: 'Inter Variable', size: 11 },
        },
      },
      y: {
        beginAtZero: true,
        grid: { color: this.color('--color-border') },
        ticks: {
          color: this.color('--color-text-secondary'),
          font: { family: 'Inter Variable', size: 11 },
        },
      },
    },
  };
  doughnutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '68%',
    animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 },
    plugins: {
      legend: {
        position: 'right' as const,
        labels: {
          usePointStyle: true,
          boxWidth: 8,
          padding: 16,
          color: this.color('--color-text-secondary'),
          font: { family: 'Inter Variable', size: 12 },
        },
      },
    },
  };
  /**
   * Ergänzt Personen um Kontowerte und wendet Namenssuche sowie Offen-Filter an.
   * @returns Gefilterte Personen mit Verzehr, Zahlungen und offenem Saldo in Cent.
   */
  rows() {
    return this.store
      .state()
      .people.map(
        /**
         * Ergänzt eine Person um Kontosummen und lesbaren Namen.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Person mit Kontowerten in Cent und vollständigem Namen.
         */
        (p) => ({ ...p, ...account(this.store.state(), p.id), name: fullName(p) }),
      )
      .filter(
        /**
         * Prüft Namenssuche, Personenart oder Status der aktuellen Auswahl.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Wahr für einen passenden Eintrag.
         */
        (p) =>
          !p.deleted && p.name.toLocaleLowerCase('de').includes(this.query.toLocaleLowerCase('de')) &&
          (this.status === 'all' || (this.status === 'open' ? p.open > 0 : p.open === 0)),
      );
  }
  /**
   * Ermittelt die zur Personenansicht passenden Mitglieder und Gäste.
   * @param kind - Gewünschte Personengruppe beziehungsweise Art des Exports.
   * @returns Gefilterte Personenliste; die Selbstbedienung sortiert nach Nach- und Vorname.
   */
  people(kind: 'member' | 'guest') {
    return this.rows().filter(
      /**
       * Beschränkt die Personenliste auf Mitglieder oder Gäste.
       * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
       * @returns Wahr bei passender Personenart.
       */
      (p) => p.kind === kind,
    );
  }
  /**
   * Filtert Buchungen nach Zeitraum und Suchtext und sortiert die neuesten zuerst.
   * @returns Buchungen einschließlich nachvollziehbarer Korrektur- und Stornostände.
   */
  bookings() {
    return [...this.store.state().bookings]
      .filter(
        /**
         * Prüft Namenssuche, Personenart oder Status der aktuellen Auswahl.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Wahr für einen passenden Eintrag.
         */
        (b) =>
          this.matchesDate(b.date) &&
          `${this.personName(b.personId)} ${b.id} ${b.lines
            .map(
              /**
               * Entnimmt den historischen Positionsnamen für die Buchungssuche.
               * @param l - Historische Verzehrposition mit Stückzahl und Preis in Cent.
               * @returns Artikelname zum Buchungszeitpunkt.
               */
              (l) => l.name,
            )
            .join(' ')}`
            .toLocaleLowerCase('de')
            .includes(this.query.toLocaleLowerCase('de')),
      )
      .sort(
        /**
         * Ordnet Vorgänge nach dem Datum, neueste zuerst.
         * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Sortierwert; Zahlungen erhalten bei gleichem Zeitpunkt Vorrang, falls vorgesehen.
         */
        (a, b) => b.date.localeCompare(a.date),
      );
  }
  /**
   * Filtert wirksame Zahlungen nach Zeitraum und Personenname.
   * @returns Zahlungen absteigend nach Zahlungsdatum.
   */
  payments() {
    return [...this.store.state().payments]
      .filter(
        /**
         * Prüft Namenssuche, Personenart oder Status der aktuellen Auswahl.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Wahr für einen passenden Eintrag.
         */
        (p) =>
          this.matchesDate(p.date) &&
          this.personName(p.personId)
            .toLocaleLowerCase('de')
            .includes(this.query.toLocaleLowerCase('de')),
      )
      .sort(
        /**
         * Ordnet Vorgänge nach dem Datum, neueste zuerst.
         * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Sortierwert; Zahlungen erhalten bei gleichem Zeitpunkt Vorrang, falls vorgesehen.
         */
        (a, b) => b.date.localeCompare(a.date),
      );
  }
  /**
   * Begrenzt die gefilterten wirksamen Buchungen für das Dashboard.
   * @returns Bis zu fünf neueste gebuchte Verzehrvorgänge.
   */
  latestBookings() {
    return this.bookings()
      .filter(
        /**
         * Beschränkt die Auswahl auf wirksame Verzehrbuchungen.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Wahr für gebuchte Vorgänge.
         */
        (b) => b.status === 'posted',
      )
      .slice(0, 5);
  }
  /**
   * Löst eine Personen-ID für die lesbare Verwaltungsanzeige auf.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   * @returns Vollständiger Name oder Hinweis auf eine unbekannte Person.
   */
  personName(id: string) {
    const person = this.store.state().people.find(
      /**
       * Prüft die Übereinstimmung mit der gesuchten Kennung.
       * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
       * @returns Wahr bei identischer Kennung.
       */
      (p) => p.id === id,
    );
    return person ? fullName(person) : 'Unbekannte Person';
  }
  /**
   * Ermittelt die zur aktuellen Artikelansicht passenden Artikel.
   * @returns In der Verwaltung nach Suchtext, im Kiosk nach Aktivstatus und Kategorie gefilterte Artikel.
   */
  articles() {
    return this.store.state().articles.filter(
      /**
       * Prüft Namenssuche, Personenart oder Status der aktuellen Auswahl.
       * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
       * @returns Wahr für einen passenden Eintrag.
       */
      (a) =>
        `${a.name} ${a.category}`
          .toLocaleLowerCase('de')
          .includes(this.query.toLocaleLowerCase('de')),
    );
  }
  /**
   * Berechnet die Kontosummen der im Detaildialog ausgewählten Person.
   * @returns Verzehr, Zahlungen und offener Saldo in Cent oder null ohne Auswahl.
   */
  personAccount() {
    return this.selectedPerson ? account(this.store.state(), this.selectedPerson.id) : null;
  }
  /**
   * Ermittelt die Buchungshistorie der ausgewählten Person.
   * @returns Neueste Buchungen zuerst, einschließlich historischer Korrekturen.
   */
  personHistory() {
    return this.store
      .state()
      .bookings.filter(
        /**
         * Beschränkt die Auswahl auf Vorgänge der betroffenen Person.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Wahr bei passender Personenkennung.
         */
        (b) => b.personId === this.selectedPerson?.id,
      )
      .sort(
        /**
         * Ordnet Vorgänge nach dem Datum, neueste zuerst.
         * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Sortierwert; Zahlungen erhalten bei gleichem Zeitpunkt Vorrang, falls vorgesehen.
         */
        (a, b) => b.date.localeCompare(a.date),
      );
  }
  /**
   * Ermittelt die wirksamen Zahlungen der ausgewählten Person.
   * @returns Neueste Zahlungen zuerst.
   */
  personPayments() {
    return this.store
      .state()
      .payments.filter(
        /**
         * Beschränkt die Auswahl auf Vorgänge der betroffenen Person.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Wahr bei passender Personenkennung.
         */
        (p) => p.personId === this.selectedPerson?.id,
      )
      .sort(
        /**
         * Ordnet Vorgänge nach dem Datum, neueste zuerst.
         * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
         * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
         * @returns Sortierwert; Zahlungen erhalten bei gleichem Zeitpunkt Vorrang, falls vorgesehen.
         */
        (a, b) => b.date.localeCompare(a.date),
      );
  }
  /**
   * Ermittelt noch offene Abrechnungsmonate der ausgewählten Person.
   * @returns Paare aus Monatsschlüssel und positivem Restbetrag in Cent.
   */
  personMonths() {
    return this.selectedPerson
      ? Object.entries(outstandingMonths(this.store.state(), this.selectedPerson.id)).filter(
          /**
           * Entfernt bereits ausgeglichene Abrechnungsmonate.
           * @param entry - Zusammengehörige Werte des Verarbeitungsschritts in der Reihenfolge der Destrukturierung.
           * @returns Wahr bei positivem Restbetrag in Cent.
           */
          ([, n]) => n > 0,
        )
      : [];
  }
  /**
   * Zeigt eine Rückmeldung und ersetzt den bisherigen Timer für deren Ausblendung.
   * @param message - Für die Person am Gerät lesbarer Meldungstext.
   */
  notify(message: string) {
    this.toast.set(message);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(
      /**
       * Blendet die zeitlich begrenzte Verwaltungsrückmeldung aus.
       */
      () => this.toast.set(''),
      4000,
    );
  }
  /**
   * Führt genau eine erlaubte Verwaltungsänderung aus und zeigt abgefangene Fehler an.
   * @remarks Verhindert parallele Bedienaktionen und Änderungen im schreibgeschützten Berichtsbetrieb; die API prüft die Berechtigungen erneut.
   * @param fn - Asynchrone Verwaltungsänderung; Fehler werden im Dialog angezeigt.
   */
  async guarded(fn: () => Promise<void>) {
    if (this.readOnly() || this.mutationBusy) return;
    this.mutationBusy = true;
    this.error = '';
    try {
      await fn();
    } catch (e) {
      this.error = (e as Error).message;
    } finally {
      this.mutationBusy = false;
    }
  }
  /** Prüft historische Personenbezüge für schreibgeschützte Löschkennzeichnungen. @param personId - Historische Personenkennung. @returns Wahr für eine logisch gelöschte Person. */
  personDeleted(personId: string) {
    return !!this.store.state().people.find(
      /** Vergleicht den historischen Personenbezug. @param person - Personenstammsatz. @returns Wahr bei übereinstimmender Kennung. */
      person => person.id === personId,
    )?.deleted;
  }
  /** Liefert ausschließlich aktive Personen für neue Zahlungsvorgänge. @returns Nicht gelöschte Personenstammsätze. */
  activePeople() {
    return this.store.state().people.filter(
      /** Prüft die logische Löschkennzeichnung. @param person - Personenstammsatz. @returns Wahr für aktive Personen. */
      person => !person.deleted,
    );
  }
  /**
   * Öffnet die Bestätigung zur logischen Löschung einer ausgeglichenen Person.
   * @param person - Mitglied oder Gast mit stabiler Kennung.
   */
  openDeletePerson(person: Person) {
    if (this.readOnly() || person.deleted || this.mutationBusy) return;
    this.selectedPerson = person;
    this.commandKey = requestId();
    this.error = '';
    this.dialog = 'deletePerson';
  }
  /**
   * Löscht die ausgewählte Person logisch und übernimmt den serverseitig bestätigten Zustand.
   * @remarks Der Server prüft Saldo und sämtliche Forderungen erneut; Fehler bleiben im Dialog sichtbar.
   */
  async deletePerson() {
    if (!this.selectedPerson || this.readOnly() || this.mutationBusy) return;
    this.mutationBusy = true;
    this.error = '';
    try {
      await this.store.mutate('/people/' + encodeURIComponent(this.selectedPerson.id), 'DELETE', {}, this.commandKey);
      this.dialog = '';
      this.selectedPerson = null;
      this.notify('Person gelöscht. Die Buchungshistorie bleibt erhalten.');
    } catch (error) {
      this.error = (error as Error).message;
    } finally {
      this.mutationBusy = false;
      this.changeDetector.markForCheck();
    }
  }
  /**
   * Öffnet einen zurückgesetzten Dialog zum Anlegen oder Bearbeiten einer Person.
   * @param kind - Gewünschte Personengruppe beziehungsweise Art des Exports.
   * @param person - Optional vorhandene Person; ohne Wert wird ein neuer Datensatz vorbereitet.
   */
  openPerson(kind: 'member' | 'guest', person?: Person) {
    if (person?.deleted) return;
    if (this.readOnly()) return;
    this.commandKey = requestId();
    this.personRequest++;
    this.error = '';
    this.dialog = 'person';
    this.editId = person?.id || '';
    this.first = person?.first || '';
    this.last = person?.last || '';
    this.personKind = kind;
    this.memberNumber = person?.memberNumber || '';
    this.personPin = '';
    this.personPinConfirmation = '';
    this.resetPersonPin = false;
    this.personBusy = false;
  }
  /**
   * Leitet die PIN-Vorschau aus der eingegebenen Mitgliedsnummer ab.
   * @returns Vierstelliger Anfangs-PIN oder Gedankenstrich bei ungültiger Nummer.
   */
  initialPinPreview() {
    try {
      return memberInitialPin(this.memberNumber);
    } catch {
      return '—';
    }
  }
  /**
   * Validiert die Personeneingaben und speichert sie über die Verwaltungs-API.
   * @remarks Verwendet denselben Vorgangsschlüssel für Wiederholungen und ignoriert Antworten eines inzwischen ersetzten Dialogs. Fehler erscheinen im Dialog.
   */
  async savePerson() {
    if (this.readOnly() || this.personBusy) return;
    this.error = '';
    const request = this.personRequest,
      id = this.editId,
      kind = this.personKind,
      first = this.first.trim(),
      last = this.last.trim();
    if (!first || !last) {
      this.error = 'Bitte Vorname und Nachname eingeben.';
      return;
    }
    this.personBusy = true;
    try {
      const number =
        kind === 'member' || this.memberNumber.trim()
          ? normalizeMemberNumber(this.memberNumber)
          : undefined;
      if (kind === 'guest' && this.personPin) {
        if (!validPin(this.personPin))
          throw Error('Bitte einen PIN mit genau vier Ziffern eingeben.');
        if (this.personPin !== this.personPinConfirmation)
          throw Error('Die beiden PIN-Eingaben stimmen nicht überein.');
      }
      await this.store.mutate(
        '/people' + (id ? '/' + encodeURIComponent(id) : ''),
        id ? 'PATCH' : 'POST',
        {
          first,
          last,
          kind,
          ...(number ? { memberNumber: number } : {}),
          ...(this.personPin ? { pin: this.personPin } : {}),
          resetPin: this.resetPersonPin,
        },
        this.commandKey,
      );
      if (request !== this.personRequest) return;
      this.personPin = '';
      this.personPinConfirmation = '';
      this.dialog = '';
      this.notify('Person und PIN-Zugang gespeichert.');
    } catch (error) {
      if (request === this.personRequest) this.error = (error as Error).message;
    } finally {
      if (request === this.personRequest) this.personBusy = false;
    }
  }

  /**
   * Öffnet den Artikeldialog mit neuen oder bestehenden Stammdaten.
   * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
   */
  openArticle(a?: Article) {
    if (this.readOnly()) return;
    this.commandKey = requestId();
    this.dialog = 'article';
    this.error = '';
    this.editId = a?.id || '';
    this.articleName = a?.name || '';
    this.articleSize = a?.size || '';
    this.articleCategory = a?.category || 'Alkoholfrei';
    this.price = a ? a.price / 100 : null;
  }
  /**
   * Startet das validierte Speichern von Artikelstammdaten und dem künftigen Preis.
   * @remarks Der Formularpreis wird aus Euro in ganze Cent umgerechnet; historische Buchungspreise bleiben erhalten. Fehler zeigt guarded an.
   */
  saveArticle() {
    void this.guarded(
      /**
       * Prüft Artikelname und Europreis und speichert den Artikel über die API.
       * @remarks Erhält vorhandene Artikelattribute und historische Buchungspreise.
       * @throws Error Bei ungültigem Preis oder fehlendem Namen; ApiError bei abgelehnter Speicherung.
       */
      async () => {
        if (
          !this.articleName.trim() ||
          this.price === null ||
          !Number.isFinite(this.price) ||
          this.price <= 0 ||
          this.price > 999.99 ||
          Math.abs(this.price * 100 - Math.round(this.price * 100)) > 0.000001
        )
          throw Error('Bitte Artikelname und Preis mit höchstens zwei Nachkommastellen eingeben.');
        const old = this.store.state().articles.find(
          /**
           * Sucht den aktuell bearbeiteten Artikel anhand seiner Kennung.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @returns Wahr für den bearbeiteten Artikel.
           */
          (a) => a.id === this.editId,
        );
        const entry = {
          name: this.articleName.trim(),
          size: this.articleSize.trim(),
          category: this.articleCategory,
          price: Math.round(this.price * 100),
          active: old?.active ?? true,
          art: old?.art || (this.articleCategory === 'Speisen' ? 'sandwich' : 'water'),
        };
        await this.store.mutate(
          '/articles' + (this.editId ? '/' + encodeURIComponent(this.editId) : ''),
          this.editId ? 'PATCH' : 'POST',
          entry,
          this.commandKey,
        );
        this.dialog = '';
        this.notify('Artikel gespeichert. Bisherige Buchungspreise bleiben erhalten.');
      },
    );
  }
  /**
   * Startet das Aktivieren oder Deaktivieren eines Artikels über die API.
   * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
   */
  toggle(a: Article) {
    void this.guarded(
      /**
       * Speichert den umgekehrten Artikelaktivstatus und zeigt die Bestätigung an.
       * @throws ApiError Bei abgelehnter oder unbestätigter Artikeländerung.
       */
      async () => {
        const { name, size, category, price, art } = a;
        await this.store.mutate('/articles/' + encodeURIComponent(a.id), 'PATCH', {
          name,
          size,
          category,
          price,
          art,
          active: !a.active,
        });
        this.notify(a.active ? 'Artikel deaktiviert.' : 'Artikel aktiviert.');
      },
    );
  }

  /**
   * Öffnet eine vorhandene Person zur Übernahme als Mitglied.
   * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
   */
  promote(p: Person) {
    this.openPerson('member', p);
  }
  /**
   * Öffnet die Kontodetails der ausgewählten Person.
   * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
   */
  detail(p: Person) {
    this.selectedPerson = p;
    this.dialog = 'detail';
    this.error = '';
  }
  /**
   * Bereitet die Zahlungserfassung mit Berliner Tagesdatum und optionalem offenen Betrag vor.
   * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
   */
  openPayment(p?: Person) {
    this.paymentInvoiceRevision++; this.payInvoiceId=''; this.paymentInvoices=[];
    if (this.readOnly()) return;
    this.commandKey = requestId();
    this.dialog = 'payment';
    this.error = '';
    this.payPerson = p?.id || '';
    this.payMethod = 'cash';
    this.payDate = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
    this.amount = p ? account(this.store.state(), p.id).open / 100 : null;
  }
  /**
   * Ermittelt den noch offenen Betrag der ausgewählten Zahlungsperson.
   * @returns Offener Saldo in ganzen Cent, ohne Auswahl null.
   */
  paymentOpen() {
    return this.payPerson ? account(this.store.state(), this.payPerson).open : 0;
  }
  /**
   * Startet die Prüfung und API-Erfassung einer Barzahlung oder eingegangenen Überweisung.
   * @remarks Der Eingabebetrag in Euro wird in ganze Cent umgerechnet. Serverseitige Regeln verhindern Überzahlung; guarded zeigt Fehler an.
   */
  savePayment() {
    void this.guarded(
      /**
       * Prüft Zahlungsdatum und Eurobetrag und erfasst die Zahlung über die API.
       * @remarks Die serverseitige Zahlung bleibt idempotent und gleicht älteste offene Beträge zuerst aus.
       * @throws Error Bei fehlender Person oder ungültiger Betragseinheit; ApiError bei abgelehnter Erfassung.
       */
      async () => {
        if (this.payMethod === 'bank' && !this.payInvoiceId) throw Error('Bitte eine Rechnung auswählen.');
        if (!this.payDate) throw Error('Bitte das Eingangsdatum angeben.');
        if (
          !this.payPerson ||
          !this.amount ||
          !Number.isFinite(this.amount) ||
          Math.abs(this.amount * 100 - Math.round(this.amount * 100)) > 0.000001
        )
          throw Error('Bitte Person und Betrag mit höchstens zwei Nachkommastellen auswählen.');
        await this.store.mutate(
          '/payments',
          'POST',
          {
            personId: this.payPerson,
            amount: Math.round(this.amount * 100),
            method: this.payMethod,
            receivedOn: this.payDate,
            ...(this.payMethod === 'bank' ? {invoiceId:this.payInvoiceId} : {}),
          },
          this.commandKey,
        );
        this.dialog = '';
        this.notify(
          (this.payMethod === 'bank' ? 'Banküberweisung' : 'Barzahlung') +
            ' erfasst. Älteste offene Beträge werden zuerst ausgeglichen.',
        );
      },
    );
  }
  /**
   * Öffnet die Korrektur oder Stornierung einer Buchung mit deren bisherigen Mengen.
   * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
   * @param cancel - Wahr für vollständige Stornierung, falsch für Mengenkorrektur.
   */
  correction(b: Booking, cancel = false) {
    if (this.readOnly()) return;
    this.commandKey = requestId();
    this.dialog = cancel ? 'cancel' : 'correction';
    this.selectedBooking = b;
    this.quantities = b.lines.map(
      /**
       * Übernimmt die bisherige Positionsmenge für die Korrektureingabe.
       * @param l - Historische Verzehrposition mit Stückzahl und Preis in Cent.
       * @returns Gebuchte Stückzahl.
       */
      (l) => l.quantity,
    );
    this.reason = '';
    this.error = '';
  }
  /**
   * Öffnet den Dialog für die begründete Aufhebung einer Zahlung.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   */
  reversePayment(id: string) {
    this.commandKey = requestId();
    this.selectedPaymentId = id;
    this.reason = '';
    this.error = '';
    this.dialog = 'reversePayment';
  }
  /**
   * Startet die begründete Korrektur einer Buchung oder Aufhebung einer Zahlung.
   * @remarks Die API erhält Originale und erstellt referenzierte Gegenbuchungen; guarded zeigt Fehler an.
   */
  saveCorrection() {
    void this.guarded(
      /**
       * Übermittelt die begründete Zahlungsaufhebung oder Verzehrkorrektur an die API.
       * @remarks Originale bleiben erhalten; die API erstellt referenzierte Gegenbuchungen.
       * @throws Error Bei fehlender Begründung; ApiError bei abgelehnter Korrektur.
       */
      async () => {
        if (!this.reason.trim()) throw Error('Bitte einen Grund angeben.');
        if (this.dialog === 'reversePayment') {
          await this.store.mutate(
            '/payments/' + encodeURIComponent(this.selectedPaymentId) + '/reversal',
            'POST',
            { note: this.reason },
            this.commandKey,
          );
        } else {
          await this.store.mutate(
            '/bookings/' + encodeURIComponent(this.selectedBooking!.id) + '/correction',
            'POST',
            { quantities: this.dialog === 'cancel' ? null : this.quantities, note: this.reason },
            this.commandKey,
          );
        }
        this.dialog = '';
        this.notify('Änderung nachvollziehbar erfasst. Der Originaleintrag bleibt erhalten.');
      },
    );
  }
  /**
   * Lädt Änderungsnachweise und für den Vorstand zusätzlich die Verwaltungskonten.
   * @remarks Die API prüft die Rolle; abgefangene Fehler erscheinen in den Einstellungen.
   */
  async loadSettings() {
    try {
      const audit = await this.store.request<{ events: AuditEvent[] }>('/admin/audit');
      this.auditEvents.set(audit.events);
      if (this.store.admin()?.role === 'board') {
        const result = await this.store.request<{ users: AdminUser[] }>('/admin/users');
        this.users.set(result.users);
      }
    } catch (error) {
      this.settingsError = (error as Error).message;
    }
  }
  /**
   * Prüft die Passworteingabe und lässt den Server das Verwaltungspasswort ändern.
   * @remarks Andere Sitzungen werden serverseitig ungültig. Eingaben werden nach Erfolg geleert, Fehler angezeigt.
   */
  async changePassword() {
    if (this.mutationBusy) return;
    this.settingsError = '';
    if (this.newPassword.length < 12 || this.newPassword !== this.confirmPassword) {
      this.settingsError =
        'Das neue Passwort braucht mindestens zwölf Zeichen und muss in beiden Feldern übereinstimmen.';
      return;
    }
    this.mutationBusy = true;
    try {
      await this.store.request('/auth/password', 'POST', {
        oldPassword: this.oldPassword,
        newPassword: this.newPassword,
      });
      this.oldPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';
      this.notify('Passwort geändert. Andere Sitzungen wurden abgemeldet.');
    } catch (error) {
      this.settingsError = (error as Error).message;
    } finally {
      this.mutationBusy = false;
    }
  }
  /**
   * Legt ein Verwaltungskonto über die rollenprüfende API an und aktualisiert die Kontoliste.
   */
  async createUser() {
    if (this.mutationBusy) return;
    this.settingsError = '';
    this.mutationBusy = true;
    try {
      await this.store.request('/admin/users', 'POST', {
        username: this.newUserName,
        displayName: this.newUserDisplay,
        password: this.newUserPassword,
        role: this.newUserRole,
      });
      this.newUserName = '';
      this.newUserDisplay = '';
      this.newUserPassword = '';
      await this.loadSettings();
      this.notify('Verwaltungskonto angelegt.');
    } catch (error) {
      this.settingsError = (error as Error).message;
    } finally {
      this.mutationBusy = false;
    }
  }

  /**
   * Erzeugt einen lokalen CSV-Download der gewählten Verwaltungsdaten.
   * @remarks Schützt gefährliche Tabellenformeln und gibt die temporäre Objekt-URL nach dem Download frei.
   * @param kind - Gewünschte Personengruppe beziehungsweise Art des Exports.
   */
  download(kind: string) {
    const decimal =
      /**
       * Formatiert einen Centbetrag für den deutschen CSV-Export.
       * @param n - Betrag in ganzen Cent.
       * @returns Eurobetrag mit Dezimalkomma und zwei Nachkommastellen.
       */
      (n: number) => (n / 100).toFixed(2).replace('.', ',');
    let rows: unknown[][] = [];
    if (kind === 'stats' && this.comparison())
      rows = [
        [
          'Artikel',
          'Menge Auswahl',
          'Menge Vergleich',
          'Umsatz Auswahl EUR',
          'Umsatz Vergleich EUR',
        ],
        ...this.articleComparison().map(
          /**
           * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
           */
          (a) => [
            a.name,
            a.currentQuantity,
            a.referenceQuantity,
            decimal(a.currentRevenue),
            decimal(a.referenceRevenue),
          ],
        ),
      ];
    else if (kind === 'stats')
      rows = [
        ['Artikel', 'Kategorie', 'Menge', 'Umsatz EUR'],
        ...this.articleStats().map(
          /**
           * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
           * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
           * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
           */
          (a) => [a.name, a.category, a.quantity, decimal(a.revenue)],
        ),
      ];
    else if (kind === 'payments')
      rows = [
        ['Datum', 'Person', 'Zahlungsart', 'Betrag EUR', 'Erfasst durch'],
        ...this.payments().map(
          /**
           * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
           * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
           * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
           */
          (p) => [
            this.date(p.date),
            this.personName(p.personId),
            paymentLabel(p),
            decimal(p.amount),
            p.actor,
          ],
        ),
      ];
    else if (kind === 'bookings')
      rows = [
        ['Datum', 'Person', 'Artikel', 'Menge', 'Einzelpreis EUR', 'Status', 'Korrekturgrund'],
        ...this.bookings().flatMap(
          /**
           * Erstellt eine CSV-Zeile aus einer historischen Verzehrposition.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Datum, Person, Artikel, Stückzahl, Einzelpreis in Euro und Korrekturstatus.
           */
          (b) =>
            b.lines.map(
              /**
               * Erstellt eine CSV-Zeile aus einer historischen Verzehrposition.
               * @param l - Historische Verzehrposition mit Stückzahl und Preis in Cent.
               * @returns Datum, Person, Artikel, Stückzahl, Einzelpreis in Euro und Korrekturstatus.
               */
              (l) => [
                this.date(b.date),
                this.personName(b.personId),
                l.name,
                l.quantity,
                decimal(l.price),
                b.status,
                b.note,
              ],
            ),
        ),
      ];
    else if (kind === 'detail' && this.selectedPerson)
      rows = [
        ['Konto', fullName(this.selectedPerson)],
        ['Offen EUR', decimal(this.personAccount()!.open)],
        [],
        ['Datum', 'Typ', 'Artikel', 'Menge', 'Einzelpreis EUR', 'Betrag EUR', 'Hinweis'],
        ...this.personHistory().flatMap(
          /**
           * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
           * @param b - Buchung beziehungsweise zweiter Vergleichseintrag des aktuellen Verarbeitungsschritts.
           * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
           */
          (b) =>
            b.lines.map(
              /**
               * Überführt eine historische Verzehrposition in die persönliche CSV-Historie.
               * @param l - Historische Verzehrposition mit Stückzahl und Preis in Cent.
               * @returns Exportspalten mit Menge, historischem Preis und Positionsbetrag in Euro.
               */
              (l) => [
                this.date(b.date),
                b.status === 'cancelled' ? 'Storniert' : 'Verzehr',
                l.name,
                l.quantity,
                decimal(l.price),
                decimal(l.price * l.quantity),
                b.note,
              ],
            ),
        ),
        ...this.personPayments().map(
          /**
           * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
           * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
           * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
           */
          (p) => [this.date(p.date), paymentLabel(p), '', '', '', decimal(-p.amount), p.actor],
        ),
      ];
    else
      rows = [
        ['Person', 'Verzehr EUR', 'Zahlungen EUR', 'Offen EUR', 'Letzte Buchung'],
        ...this.rows().map(
          /**
           * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
           * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
           * @returns Exportzeile mit lesbaren Beträgen in Euro; historische Einzelpreise bleiben erhalten.
           */
          (p) => [
            p.name,
            decimal(p.spent),
            decimal(p.payments),
            decimal(p.open),
            this.date(p.lastBooking),
          ],
        ),
      ];
    if (['stats', 'payments', 'bookings'].includes(kind)) {
      const metadata: unknown[][] = [['Zeitraum', this.range().start, this.range().end]];
      if (kind === 'stats') {
        metadata.push(['Kategorie', this.category()]);
        const compare = this.comparison();
        if (compare) metadata.push(['Vergleich', compare.start, compare.end]);
      }
      rows = [...metadata, [], ...rows];
    }
    const text =
      '\ufeff' +
      rows
        .map(
          /**
           * Verbindet maskierte CSV-Zellen zu einer deutschen Exportzeile.
           * @param r - Kontowert beziehungsweise zu exportierende Zeile.
           * @returns Mit Semikolon getrennte CSV-Zeile.
           */
          (r) =>
            r
              .map(
                /**
                 * Maskiert eine Exportzelle und schützt eingebettete Anführungszeichen.
                 * @param v - Bisheriger Diagrammwert in Euro beziehungsweise zu maskierender CSV-Zellwert.
                 * @returns In Anführungszeichen eingeschlossene sichere CSV-Zelle.
                 */
                (v) => '"' + this.csvCell(v).replace(/"/g, '""') + '"',
              )
              .join(';'),
        )
        .join('\r\n');
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' }),
      url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = `SVOG-${kind}.csv`;
    a.click();
    setTimeout(
      /**
       * Überführt die fachlichen Werte in eine Exportzeile mit getrennten Geld- und Beschriftungsspalten.
       */
      () => URL.revokeObjectURL(url),
      1000,
    );
    this.notify('CSV-Datei heruntergeladen.');
  }
  /**
   * Neutralisiert potenzielle Tabellenformeln vor dem CSV-Export.
   * @param value - Zu formatierender oder zu serialisierender Zellwert.
   * @returns Zelltext mit vorangestelltem Apostroph bei gefährlichen Präfixen; negative Dezimalzahlen bleiben Zahlen.
   */
  csvCell(value: unknown) {
    const text = String(value ?? '');
    const dangerous =
      /^\s*[=+@]/.test(text) ||
      /^[\t\r\n]/.test(text) ||
      (/^\s*-/.test(text) && !/^-[0-9]+(?:,[0-9]+)?$/.test(text));
    return dangerous ? "'" + text : text;
  }
}
