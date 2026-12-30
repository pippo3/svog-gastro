import { Injectable, OnDestroy, signal } from '@angular/core';
import type { AdminUser, Booking, State } from '@svog/shared';
const logoutKey = 'svog.logout-requested';
/**
 * Liest, ob eine noch unbestätigte Verwaltungsabmeldung lokal vermerkt ist.
 * @returns Wahr bei gesetztem Abmeldevermerk, bei nicht verfügbarem Speicher falsch.
 */
function storedLogout() {
  try {
    return localStorage.getItem(logoutKey) === '1';
  } catch {
    return false;
  }
}
const empty =
  /**
   * Erstellt einen neuen leeren Anwendungszustand ohne Personen- oder Kontodaten.
   * @returns Leerer Zustand mit eigenen Arrays.
   */
  (): State => ({ people: [], articles: [], bookings: [], payments: [] });
/**
 * Erzeugt einen kryptografisch zufälligen Vorgangsschlüssel für idempotente API-Aufrufe.
 * @returns 48-stellige hexadezimale Kennung aus 24 Zufallsbytes.
 */
export function requestId() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(
    bytes,

    /**
     * Kodiert ein Zufallsbyte als zwei hexadezimale Zeichen.
     * @param b - Kryptografisches Zufallsbyte zwischen null und 255.
     * @returns Zweistellige hexadezimale Darstellung.
     */
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
/** Transportiert einen API-Fehler mit HTTP-Status, Fehlercode und optionaler Wartezeit. */
export class ApiError extends Error {
  /**
   * Erstellt einen API-Fehler mit Status und optionaler Wiederholungsfrist.
   * @param message - Für die Person am Gerät lesbarer Meldungstext.
   * @param status - HTTP-Status; der Zahlenwert 0 kennzeichnet einen Verbindungsfehler.
   * @param code - Maschinenlesbarer API-Fehlercode, falls vorhanden.
   * @param retryAfter - Vom Server vorgegebene Wartezeit in Sekunden, sonst null.
   */
  constructor(
    message: string,
    readonly status: number,
    readonly code = '',
    readonly retryAfter = 0,
  ) {
    super(message);
  }
}
/** Beschreibt den vom Server zur aktuellen Sitzung freigegebenen Startzustand. */
interface Bootstrap {
  state: State;
  admin: AdminUser | null;
  csrfToken?: string;
  mode: 'local' | 'reports';
  serverTime: string;
  testEnvironment?: boolean;
  snapshotAt?: string;
}
/** Beschreibt eine bestätigte persönliche Sitzung samt Ablauf, CSRF-Token und minimiertem Kontozustand. */
export interface AccountGrant {
  personId: string;
  state: State;
  expiresAt: string;
  csrfToken: string;
}
/** Verwaltet den serverbestätigten Zustand, Sitzungen und wiederholbare API-Vorgänge ohne Browserdatenbank. */
@Injectable({ providedIn: 'root' })
export class AppStore implements OnDestroy {
  readonly testEnvironment = signal(false);
  readonly state = signal<State>(empty());
  readonly admin = signal<AdminUser | null>(null);
  readonly mode = signal<'local' | 'reports'>('local');
  readonly accountPerson = signal<string | null>(null);
  readonly accountExpires = signal(0);
  readonly initialized = signal(false);
  readonly loading = signal(true);
  readonly connectionError = signal('');
  readonly snapshotAt = signal('');
  readonly logoutPending = signal(storedLogout());
  private adminCsrf = '';
  private accountCsrf = '';
  private pendingLogoutCsrf = '';
  private revision = 0;
  private refreshing = false;
  private bookingAttempts = new Map<string, unknown>();
  private timer = setInterval(
    /**
     * Frischt den zur aktuellen Sitzung passenden API-Zustand periodisch auf.
     * @returns Ergebnis des beschriebenen Verarbeitungsschritts.
     */
    () => void this.refresh(),
    30000,
  );
  /**
   * Beendet die zur Komponente beziehungsweise zum Dienst gehörenden Timer und Aufräumarbeiten.
   */
  ngOnDestroy() {
    clearInterval(this.timer);
  }
  /**
   * Ruft die lokale API mit passendem Sitzungs- und CSRF-Kontext auf.
   * @remarks Verwendet denselben Ursprung, no-store und 20 Sekunden Timeout. Bei 401 wird der betroffene lokale Zugang verworfen.
   * @param path - API-Pfad relativ zu /api/v1.
   * @param method - HTTP-Methode des API-Aufrufs.
   * @param body - JSON-Nutzdaten des Aufrufs; bei Leseanfragen optional.
   * @param key - Idempotenzschlüssel; bei Wiederholung desselben Vorgangs unverändert lassen.
   * @param scope - Sitzungskontext für CSRF-Token und lokale Fehlerbereinigung.
   * @returns Dekodierte JSON-Antwort des angeforderten Typs.
   * @throws ApiError Bei Netzwerkfehlern oder einer abgelehnten HTTP-Antwort.
   */
  async request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    key?: string,
    scope: 'admin' | 'account' | 'public' = 'admin',
  ): Promise<T> {
    const headers: Record<string, string> = { 'X-SVOG-Request': '1' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const csrf =
      scope === 'account'
        ? this.accountCsrf
        : scope === 'admin'
          ? this.adminCsrf || this.pendingLogoutCsrf
          : '';
    if (csrf) headers['X-CSRF-Token'] = csrf;
    if (key) headers['Idempotency-Key'] = key;
    let response: Response;
    try {
      response = await fetch('/api/v1' + path, {
        method,
        headers,
        credentials: 'same-origin',
        cache: 'no-store',
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      this.connectionError.set('Keine Verbindung zum Vereinsserver. Bitte Verbindung prüfen.');
      throw new ApiError(
        method === 'GET'
          ? 'Der Vereinsserver ist nicht erreichbar.'
          : 'Der Server konnte den Vorgang nicht bestätigen. Bitte denselben Vorgang erneut prüfen; nicht neu erfassen.',
        0,
        'NETWORK',
      );
    }
    const data = await response.json().catch(
      /**
       * Liefert bei nicht lesbarer JSON-Antwort einen leeren Fehlerdatenersatz.
       * @returns Leeres Objekt ohne erfundene API-Daten.
       */
      () => ({}),
    );
    if (!response.ok) {
      if (response.status === 401 && scope !== 'public') {
        if (scope === 'account') this.forgetAccount();
        else this.forgetAdmin();
      }
      throw new ApiError(
        data.error?.message || 'Die Anfrage konnte nicht ausgeführt werden.',
        response.status,
        data.error?.code || '',
        data.error?.retryAfter || Number(response.headers.get('Retry-After')) || 0,
      );
    }
    this.connectionError.set('');
    return data as T;
  }
  /**
   * Lädt öffentliche Startdaten oder die serverseitig bestehende Verwaltungssitzung.
   * @remarks Veraltete Antworten werden über die Revision verworfen. Ein ausstehendes Logout wird zuerst bestätigt; Verbindungsfehler erscheinen im Zustand.
   */
  async bootstrap() {
    if (this.logoutPending()) {
      this.loading.set(false);
      try {
        await this.logout();
      } catch {}
      return;
    }
    const revision = ++this.revision;
    this.loading.set(true);
    try {
      const data = await this.request<Bootstrap>(
        '/bootstrap',
        'GET',
        undefined,
        undefined,
        'public',
      );
      if (revision !== this.revision) return;
      this.initialized.set(true);
      this.state.set(data.state);
      this.admin.set(data.admin);
      this.adminCsrf = data.csrfToken || '';
      this.mode.set(data.mode);
      this.testEnvironment.set(data.testEnvironment === true);
      this.snapshotAt.set(data.snapshotAt || '');
    } catch (error) {
      this.connectionError.set((error as Error).message);
    } finally {
      if (revision === this.revision) this.loading.set(false);
    }
  }
  /**
   * Aktualisiert den zur aktuellen Sitzung passenden Datenbestand ohne überlappende Abrufe.
   * @remarks Veraltete Antworten werden verworfen. request erfasst Verbindungsfehler und ungültige Sitzungen.
   */
  async refresh() {
    if (!this.initialized() || this.refreshing || this.loading() || this.logoutPending()) return;
    this.refreshing = true;
    const revision = this.revision;
    try {
      if (this.accountPerson()) {
        const grant = await this.request<AccountGrant>(
          '/account/state',
          'GET',
          undefined,
          undefined,
          'account',
        );
        if (revision === this.revision && this.accountPerson() === grant.personId)
          this.acceptAccount(grant);
      } else if (this.admin()) {
        const data = await this.request<{ state: State; snapshotAt?: string }>('/admin/state');
        if (revision === this.revision) {
          this.state.set(data.state);
          if (data.snapshotAt) this.snapshotAt.set(data.snapshotAt);
        }
      } else {
        const data = await this.request<Bootstrap>(
          '/bootstrap',
          'GET',
          undefined,
          undefined,
          'public',
        );
        if (revision === this.revision && !this.admin() && !this.accountPerson()) {
          this.state.set(data.state);
          this.snapshotAt.set(data.snapshotAt || '');
          this.mode.set(data.mode);
      this.testEnvironment.set(data.testEnvironment === true);
        }
      }
    } catch {
      /* Request records connectivity and clears expired grants. */
    } finally {
      this.refreshing = false;
    }
  }
  /**
   * Meldet das Verwaltungskonto an und übernimmt den serverseitig freigegebenen Zustand.
   * @remarks Verwendet die lokale API; Passwörter werden nicht persistiert.
   * @param username - Name des persönlichen Verwaltungskontos.
   * @param password - Eingegebenes Verwaltungspasswort; nicht lokal speichern.
   * @returns Im Store der angemeldete Verwaltungsbenutzer; im Dialog kein Rückgabewert.
   */
  async login(username: string, password: string) {
    const data = await this.request<{ user: AdminUser; csrfToken: string; state: State }>(
      '/auth/login',
      'POST',
      { username, password },
      undefined,
      'public',
    );
    this.revision++;
    this.forgetAccount();
    this.adminCsrf = data.csrfToken;
    this.admin.set(data.user);
    this.state.set(data.state);
    return data.user;
  }
  /**
   * Beendet den Verwaltungszugang und hält den Bildschirm bis zur Serverbestätigung gesperrt.
   * @remarks Der Store merkt ausstehende Abmeldungen auch über einen Reload hinweg; die Wurzelkomponente zeigt Verbindungsfehler an.
   */
  async logout() {
    try {
      localStorage.setItem(logoutKey, '1');
    } catch {}
    this.pendingLogoutCsrf ||= this.adminCsrf;
    this.logoutPending.set(true);
    if (!this.pendingLogoutCsrf) {
      const current = await this.request<Bootstrap>(
        '/bootstrap',
        'GET',
        undefined,
        undefined,
        'public',
      );
      this.pendingLogoutCsrf = current.csrfToken || '';
    }
    try {
      await this.request('/auth/logout', 'POST', {});
    } catch (error) {
      this.forgetAdmin();
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    this.forgetAdmin();
    this.pendingLogoutCsrf = '';
    try {
      localStorage.removeItem(logoutKey);
    } catch {}
    this.logoutPending.set(false);
    await this.bootstrap();
  }
  /**
   * Verwirft Verwaltungssitzung, persönlichen Zugang und sämtliche privaten Kontodaten.
   */
  forgetAdmin() {
    this.revision++;
    this.adminCsrf = '';
    this.admin.set(null);
    this.forgetAccount();
    this.state.set(empty());
  }
  /**
   * Entfernt die persönliche Sitzung und reduziert den Zustand wieder auf die öffentliche Auswahl.
   */
  forgetAccount() {
    this.revision++;
    this.accountPerson.set(null);
    this.accountExpires.set(0);
    this.accountCsrf = '';
    if (!this.admin())
      this.state.update(
        /**
         * Entfernt nach persönlicher Abmeldung Kontodaten und inaktive Artikel.
         * @param s - Bisherige Summe in der Einheit des Ergebnisses beziehungsweise aktueller Anwendungszustand.
         * @returns Öffentlicher Zustand ohne Buchungen, Zahlungen und Mitgliedsnummern.
         */
        (s) => ({
          people: s.people.filter(
            /** Entfernt gelöschte Personen aus der öffentlichen Auswahl nach dem Sperren. @param person - Personenstammsatz. @returns Wahr für aktive Personen. */
            person => !person.deleted,
          ).map(
            /**
             * Begrenzt die Person auf öffentlich benötigte Auswahl- und PIN-Statusfelder.
             * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
             * @returns Person ohne Mitgliedsnummer oder private Kontodaten.
             */
            (p) => ({ id: p.id, first: p.first, last: p.last, kind: p.kind, hasPin: p.hasPin }),
          ),
          articles: s.articles.filter(
            /**
             * Beschränkt die öffentliche Auswahl auf aktive Artikel.
             * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
             * @returns Wahr für einen aktiven Artikel.
             */
            (a) => a.active,
          ),
          bookings: [],
          payments: [],
        }),
      );
  }
  /**
   * Übernimmt eine vom Server bestätigte persönliche Kontositzung.
   * @param grant - Vom Server bestätigte persönliche Sitzung mit Ablauf und freigegebenem Zustand.
   */
  acceptAccount(grant: AccountGrant) {
    this.accountPerson.set(grant.personId);
    this.accountExpires.set(Date.parse(grant.expiresAt));
    this.accountCsrf = grant.csrfToken;
    this.state.set(grant.state);
  }
  /**
   * Öffnet eine persönliche Kontositzung nach erfolgreicher serverseitiger PIN-Prüfung.
   * @remarks Trifft die Antwort nach Abbruch ein, wird ihre Freigabe widerrufen und nicht angezeigt.
   * @param personId - Stabile Kennung der Person, deren Zugang oder Verzehr betroffen ist.
   * @param pin - Persönlicher PIN mit genau vier Ziffern; ausschließlich vom Server zu prüfen.
   * @returns Bestätigte persönliche Sitzung mit minimiertem Kontozustand.
   * @throws ApiError Bei falschem PIN, Sperre, Netzwerkfehler oder inzwischen abgebrochener Anfrage.
   */
  async openAccount(personId: string, pin: string) {
    const revision = this.revision,
      data = await this.request<AccountGrant>(
        '/account/login',
        'POST',
        { personId, pin },
        undefined,
        'public',
      );
    if (revision !== this.revision) {
      try {
        await fetch('/api/v1/account/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-SVOG-Request': '1',
            'X-CSRF-Token': data.csrfToken,
          },
          body: '{}',
          signal: AbortSignal.timeout(5000),
        });
      } catch {}
      throw new ApiError('Die Kontoanfrage wurde abgebrochen.', 409, 'CANCELLED');
    }
    this.revision++;
    this.acceptAccount(data);
    return data;
  }
  /**
   * Verwirft persönliche Daten sofort und versucht anschließend die Serverabmeldung.
   * @remarks Netzwerkfehler beim Abmelden ändern die sofortige lokale Sperre nicht; das Servercookie läuft ab.
   */
  async lockAccount() {
    const csrf = this.accountCsrf;
    this.forgetAccount();
    if (csrf)
      try {
        await fetch('/api/v1/account/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-SVOG-Request': '1',
            'X-CSRF-Token': csrf,
          },
          body: '{}',
          signal: AbortSignal.timeout(5000),
        });
      } catch {
        /* Personal data is already discarded; server cookie expires. */
      }
  }
  /**
   * Speichert eine Änderung über die API und übernimmt nur noch zur Sitzung passende Antworten.
   * @remarks Die API prüft Rollen und Idempotenz; die Revisionsprüfung verhindert die Rückkehr privater Daten nach Abmeldung.
   * @param path - API-Pfad relativ zu /api/v1.
   * @param method - HTTP-Methode des API-Aufrufs.
   * @param body - JSON-Nutzdaten des Aufrufs; bei Leseanfragen optional.
   * @param key - Idempotenzschlüssel; bei Wiederholung desselben Vorgangs unverändert lassen.
   * @param scope - Sitzungskontext für CSRF-Token und lokale Fehlerbereinigung.
   * @returns Fachliches Ergebnis der bestätigten Änderung.
   * @throws ApiError Bei abgelehnter oder unbestätigter Änderung.
   */
  async mutate<T>(
    path: string,
    method: string,
    body: unknown,
    key = requestId(),
    scope: 'admin' | 'public' = 'admin',
  ): Promise<T> {
    const revision = this.revision,
      adminId = this.admin()?.id;
    const data = await this.request<{ result: T; state: State }>(path, method, body, key, scope);
    if (
      revision === this.revision &&
      (scope === 'public' || (!!adminId && this.admin()?.id === adminId))
    ) {
      this.revision++;
      if (data.state) this.state.set(data.state);
    }
    return data.result;
  }
  /**
   * Übermittelt einen Verzehrvorgang mit unverändertem Inhalt bei Wiederholungen.
   * @remarks Ganze Cent und erwartete Preise bleiben je Vorgangsschlüssel stabil. Bei unklarem Status wird derselbe Vorgang erneut geprüft.
   * @param personId - Stabile Kennung der Person, deren Zugang oder Verzehr betroffen ist.
   * @param cart - Zuordnung von Artikelkennung zu ganzzahliger Stückzahl zwischen null und 99.
   * @param key - Idempotenzschlüssel; bei Wiederholung desselben Vorgangs unverändert lassen.
   * @returns Im Store die bestätigte Buchung; im Kiosk kein Rückgabewert.
   */
  async book(personId: string, cart: Record<string, number>, key: string): Promise<Booking> {
    let payload = this.bookingAttempts.get(key);
    if (!payload) {
      const items = Object.entries(cart)
        .filter(
          /**
           * Entfernt leere Artikelpositionen aus der Buchungsanfrage.
           * @param entry - Zusammengehörige Werte des Verarbeitungsschritts in der Reihenfolge der Destrukturierung.
           * @returns Wahr bei positiver ganzzahliger Stückzahl.
           */
          ([, quantity]) => quantity > 0,
        )
        .map(
          /**
           * Überführt ein Warenkorbpaar in eine API-Buchungsposition.
           * @param entry - Zusammengehörige Werte des Verarbeitungsschritts in der Reihenfolge der Destrukturierung.
           * @returns Artikelkennung und positive Stückzahl.
           */
          ([articleId, quantity]) => ({ articleId, quantity }),
        );
      const expectedPrices = Object.fromEntries(
        items.map(
          /**
           * Ordnet einer Warenkorbposition ihren aktuellen Artikelpreis zu.
           * @param i - Nullbasierter Zeilenindex beziehungsweise aktuelle Buchungsposition.
           * @returns Wahr für den Artikel der Position.
           */
          (i) => [
            i.articleId,
            this.state().articles.find(
              /**
               * Ordnet einer Warenkorbposition ihren aktuellen Artikelpreis zu.
               * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
               * @returns Wahr für den Artikel der Position.
               */
              (a) => a.id === i.articleId,
            )?.price,
          ],
        ),
      );
      payload = { personId, items, expectedPrices };
      if (this.bookingAttempts.size >= 20)
        this.bookingAttempts.delete(this.bookingAttempts.keys().next().value!);
      this.bookingAttempts.set(key, payload);
    }
    try {
      const booking = await this.mutate<Booking>('/bookings', 'POST', payload, key, 'public');
      this.bookingAttempts.delete(key);
      return booking;
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500)
        this.bookingAttempts.delete(key);
      throw error;
    }
  }
}
