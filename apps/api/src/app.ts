import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { randomUUID, randomBytes, createHmac } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import {
  account,
  recordBooking,
  recordPayment,
  correctBooking,
  createMonthlyReceipt,
  normalizeMemberNumber,
  memberInitialPin,
  berlinDay,
  type State,
  type AdminUser,
  type Person,
} from '@svog/shared';
import { openDatabase, repository } from './db/database.js';
import { hashSecret, checkSecret, token, digest } from './auth.js';
import { mountWebAssets } from './web-assets.js';
import {createInvoiceService,InvoiceError,type InvoiceIssuer} from './invoices.js';
import {mountInvoiceRoutes} from './invoice-routes.js';
/** Konfiguriert die lokale Anwendung oder den schreibgeschützten Berichtsempfänger ohne produktive Standardzugänge. */
export interface ApplicationConfig {
  database: string;
  invoicing?: InvoiceIssuer;
  testEnvironment?: boolean;
  cookiePrefix?: string;
  webRoot?: string;
  mode?: 'local' | 'reports';
  secureCookies?: boolean;
  sessionMinutes?: number;
  idempotencySecret?: string;
  trustProxy?: boolean;
  configureRoutes?: (context: {
    app: express.Express;
    database: ReturnType<typeof openDatabase>;
    requireAdmin: (req: Request) => AdminUser;
    readState: () => State;
    mode: 'local' | 'reports';
  }) => { snapshot?: () => { state: State; createdAt: string } | null; close?: () => void };
}
/** Ordnet fachliche und Zugriffsfehler einem strukturierten HTTP-Status zu. */
class ApiError extends Error {
  /**
   * Erstellt einen strukturierten API-Fehler mit optionaler Wartefrist.
   * @param status - HTTP-Status für den abgebrochenen API-Vorgang.
   * @param code - Maschinenlesbarer API-Fehlercode.
   * @param message - Für die Person am Gerät bestimmter Fehlertext.
   * @param retryAfter - Optionale Wartezeit in Sekunden bei zeitlicher Sperre.
   */
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}
const fail =
  /**
   * Bricht eine API-Aktion mit einem strukturierten HTTP-Fehler ab.
   * @param status - HTTP-Status für den abgebrochenen API-Vorgang.
   * @param code - Maschinenlesbarer API-Fehlercode.
   * @param message - Für die Person am Gerät bestimmter Fehlertext.
   * @throws ApiError Mit dem angegebenen Status, Fehlercode und Meldungstext.
   */
  (status: number, code: string, message: string): never => {
    throw new ApiError(status, code, message);
  };
const text = z.string().trim().min(1).max(100);
const id = z.string().min(1).max(100);
const pin = z.string().regex(/^\d{4}$/);
const password = z.string().min(12).max(256);
const personInput = z
  .object({
    first: text,
    last: text,
    kind: z.enum(['member', 'guest']),
    memberNumber: z.string().max(40).optional(),
    pin: pin.optional(),
    resetPin: z.boolean().optional(),
  })
  .strict();
const guestInput = personInput.omit({ kind: true, resetPin: true });
const articleInput = z
  .object({
    name: text,
    size: z.string().trim().max(100),
    category: text,
    price: z.number().int().min(0).max(10000000),
    active: z.boolean().optional(),
    art: z.string().max(100).optional(),
  })
  .strict();
const bookingInput = z
  .object({
    personId: id,
    items: z
      .array(z.object({ articleId: id, quantity: z.number().int().min(1).max(99) }).strict())
      .min(1)
      .max(100),
    expectedPrices: z.record(z.string(), z.number().int().min(0).max(10000000)).optional(),
  })
  .strict();
const paymentInput = z
  .object({
    personId: id,
    amount: z.number().int().min(1).max(1000000000),
    method: z.enum(['cash', 'bank']),
    invoiceId: id.optional(),
    receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();
const userInput = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._-]{3,64}$/),
    displayName: text,
    password,
    role: z.enum(['cashier', 'board']),
  })
  .strict();
/** Beschreibt den ausschließlich serverseitig gespeicherten Sitzungsstand mit Ablauf und Aktivitätszeit. */
type Session = {
  token_hash: string;
  kind: string;
  subject: string;
  csrf: string;
  expires: number;
  last_seen: number;
};
/**
 * Erstellt die lokale API mit Datenbank, serverseitiger Zugriffskontrolle und optionaler Browserauslieferung.
 * @remarks Öffnet und migriert SQLite, registriert API-Routen vor dem Angular-Fallback und erhält private Antworten als no-store.
 * @param config - Datenbankpfad, Betriebsart und optionale lokale Browser- und Sitzungseinstellungen.
 * @returns Express-Anwendung, geöffnete Datenbank und gemeinsame Aufräumfunktion.
 * @throws Error Bei nicht nutzbarer Datenbank, Migration oder ungültigem Idempotenzschlüssel.
 */
export function createApplication(config: ApplicationConfig) {
  const database = openDatabase(config.database),
    repo = repository(database),
    app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 'loopback');
  app.use(
    helmet({
      crossOriginOpenerPolicy: config.secureCookies ? { policy: 'same-origin' } : false,
      originAgentCluster: !!config.secureCookies,
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
      strictTransportSecurity: false,
    }),
  );
  const json = express.json({ limit: '32kb', strict: true });
  app.use(
    /**
     * Überlässt dem signierten Synchronisationsendpunkt seinen eigenen Body-Parser und begrenzt alle anderen JSON-Anfragen.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @param next - Übergabe an die nächste Middleware oder zentrale Fehlerbehandlung.
     */
    (req, res, next) => (req.path === '/api/v1/sync/ingest' ? next() : json(req, res, next)),
  );
  const now =
    /**
     * Ermittelt den aktuellen UTC-Zeitpunkt für Audit und Persistenz.
     * @returns ISO-Zeitstempel in UTC.
     */
    () => new Date().toISOString();
  const mode = config.mode ?? 'local';
  const cookiePrefix=config.cookiePrefix??'svog';
  if(!/^[a-z][a-z0-9_]{0,30}$/.test(cookiePrefix))throw Error('Invalid cookie namespace');
  const invoices=createInvoiceService(database,{issuer:config.invoicing,testEnvironment:config.testEnvironment});
  const keyPath = config.database + '.idempotency.key';
  let idempotencySecret = config.idempotencySecret;
  if (!idempotencySecret) {
    if (config.database === ':memory:') idempotencySecret = randomBytes(32).toString('hex');
    else {
      try {
        writeFileSync(keyPath, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
      } catch (error: any) {
        if (error.code !== 'EEXIST') throw error;
      }
      idempotencySecret = readFileSync(keyPath, 'utf8').trim();
    }
  }
  if (Buffer.byteLength(idempotencySecret) < 32) throw Error('Idempotenzschluessel ist zu kurz.');
  const fingerprint =
    /**
     * Berechnet den vertraulichkeitswahrenden Fingerabdruck eines idempotenten Anfrageinhalts.
     * @remarks Der unveränderte hostlokale Schlüssel verhindert die Wiederherstellung sensibler PIN-Eingaben aus gespeicherten Fingerabdrücken.
     * @param body - Validierter Anfrageinhalt für den stabilen HMAC-Fingerabdruck.
     * @returns Hexadezimaler HMAC-SHA256-Fingerabdruck.
     */
    (body: unknown) =>
      createHmac('sha256', idempotencySecret).update(JSON.stringify(body)).digest('hex');
  const clockValid =
    /**
     * Prüft die Plausibilität der Serveruhr gegen zulässiges Jahr und bereits persistierte Zeitpunkte.
     * @returns Wahr bei plausibler Uhrzeit ohne Rücksprung hinter vorhandene Vorgänge.
     */
    () => {
      const ms = Date.now();
      if (ms < Date.UTC(2026, 0, 1) || ms >= Date.UTC(2100, 0, 1)) return false;
      const row = database
        .prepare(
          "SELECT MAX(at) at FROM (SELECT at FROM audit WHERE action IN ('booking.created','booking.corrected','payment.created','payment.reversed') UNION ALL SELECT date at FROM bookings UNION ALL SELECT cancelled_at at FROM bookings UNION ALL SELECT at FROM reversals)",
        )
        .get() as { at: string | null };
      return !row.at || (Number.isFinite(Date.parse(row.at)) && ms >= Date.parse(row.at));
    };
  const financialClock =
    /**
     * Verhindert Finanzbuchungen bei unplausibler Serveruhr.
     * @throws ApiError Mit Status 503, wenn die lokale Uhr vor Buchungen geprüft werden muss.
     */
    () => {
      if (!clockValid())
        fail(503, 'CLOCK_INVALID', 'Die Serveruhr muss vor weiteren Buchungen geprueft werden.');
    };
  const audit =
    /**
     * Persistiert einen minimierten Änderungsnachweis ohne fachliche Vollinhalte.
     * @remarks Innerhalb fachlicher Transaktionen aufrufen, damit Änderung und Nachweis gemeinsam bestätigt werden.
     * @param actor - Stabile Kennung des verantwortlichen Kontos oder public bei öffentlicher Erfassung.
     * @param action - Fachlicher Name der protokollierten Änderung.
     * @param entityId - Kennung des betroffenen Datensatzes.
     * @param reason - Optionale fachliche Begründung ohne vertrauliche Vollinhalte.
     * @returns SQLite-Schreibergebnis des Audit-Eintrags.
     */
    (actor: string, action: string, entityId: string, reason?: string) =>
      database
        .prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)')
        .run(randomUUID(), now(), actor, action, entityId, reason ?? null);
  const cookies =
    /**
     * Zerlegt die Cookie-Kopfzeile für die serverseitige Sitzungssuche.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Zuordnung der vorhandenen Cookie-Namen zu ihren unveränderten Werten.
     */
    (req: Request) =>
      Object.fromEntries(
        (req.headers.cookie ?? '')
          .split(';')
          .map(
            /**
             * Zerlegt ein Cookie-Paar in Namen und Wert.
             * @param s - Ein Cookie-Paar als Zeichenfolge.
             * @returns Cookie-Name und unveränderter Wert.
             */
            (s) => s.trim().split('='),
          )
          .filter(
            /**
             * Entfernt unvollständige Cookie-Paare.
             * @param p - Eintrag des aktuellen Such- oder Filtervorgangs.
             * @returns Wahr bei vorhandenem Namen-Wert-Paar.
             */
            (p) => p.length === 2,
          ),
      );
  const session =
    /**
     * Löst das Sitzungscookie auf und prüft Ablauf sowie Inaktivitätsgrenze serverseitig.
     * @remarks Aktualisiert die letzte Aktivität; abgelaufene Sitzungen werden entfernt.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param kind - Art der betroffenen Sitzung beziehungsweise öffentlichen Schreibrate.
     * @returns Gültige Sitzung oder undefined ohne gültiges Cookie.
     */
    (req: Request, kind: 'admin' | 'account'): Session | undefined => {
      const value = cookies(req)[kind === 'admin' ? cookiePrefix+'_admin' : cookiePrefix+'_account'];
      if (!value || !/^[a-f0-9]{64}$/.test(value)) return;
      const s = database
        .prepare('SELECT * FROM sessions WHERE token_hash=? AND kind=?')
        .get(digest(value), kind) as Session | undefined;
      if (!s) return;
      const ms = Date.now();
      if (s.expires <= ms || s.last_seen + 15 * 60000 <= ms) {
        database.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash);
        return;
      }
      database.prepare('UPDATE sessions SET last_seen=? WHERE token_hash=?').run(ms, s.token_hash);
      return s;
    };
  const user =
    /**
     * Löst die einer Verwaltungssitzung zugeordnete Benutzerkennung auf.
     * @param s - Ein Cookie-Paar als Zeichenfolge.
     * @returns Verwaltungsbenutzer ohne Passwortprüfwert oder undefined bei fehlendem Konto.
     */
    (s: Session): AdminUser | undefined =>
      database
        .prepare('SELECT id,username,display_name displayName,role FROM users WHERE id=?')
        .get(s.subject) as AdminUser | undefined;
  const admin =
    /**
     * Prüft Verwaltungssitzung, CSRF-Token und erforderliche Rolle für eine API-Aktion.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param role - Mindestens erforderliche Berechtigung für diese API-Aktion.
     * @returns Gültige Sitzung und berechtigter Verwaltungsbenutzer.
     * @throws ApiError Bei fehlender Anmeldung, ungültigem CSRF-Token oder unzureichender Rolle.
     */
    (req: Request, role: 'staff' | 'board' | 'report' = 'staff') => {
      const s = session(req, 'admin');
      const u = s && user(s);
      if (!s || !u) fail(401, 'AUTH_REQUIRED', 'Bitte zuerst anmelden.');
      if (
        (role === 'board' && u!.role !== 'board') ||
        (role === 'staff' && u!.role === 'viewer') ||
        (role === 'report' && mode === 'local' && u!.role === 'viewer')
      )
        fail(403, 'FORBIDDEN', 'Diese Aktion ist nicht freigegeben.');
      if (req.method !== 'GET' && req.header('X-CSRF-Token') !== s!.csrf)
        fail(403, 'CSRF', 'Die Sitzung bitte erneut öffnen.');
      return { s: s!, u: u! };
    };
  const assertActivePerson =
  /**
   * Verhindert neue Vorgänge für gelöschte Personen auch bei veralteten Browseransichten.
   * @param personId - Stabile Personenkennung des angeforderten Vorgangs.
   * @throws ApiError Bei unbekannter oder logisch gelöschter Person.
   */
  (personId: string) => {
    const person = database.prepare('SELECT deleted FROM people WHERE id=?').get(personId) as { deleted: number } | undefined;
    if (!person) fail(404, 'NOT_FOUND', 'Person nicht gefunden.');
    if (person!.deleted) fail(409, 'PERSON_DELETED', 'Diese Person wurde gelöscht. Neue Vorgänge sind nicht möglich.');
  };
  const publicState =
    /**
     * Erstellt die öffentliche Auswahl ohne Mitgliedsnummern und Kontodaten.
     * @returns Aktive Artikel und öffentliche Personenfelder ohne Buchungen oder Zahlungen.
     */
    (): State => {
      const state = repo.state();
      return {
        people: state.people.filter(
          /** Wählt ausschließlich aktive Personen für die öffentliche Auswahl. @param person - Personenstammsatz. @returns Wahr, wenn die Person nicht gelöscht wurde. */
          person => !person.deleted,
        ).map(
          /**
           * Entfernt die Mitgliedsnummer aus einer öffentlichen Person.
           * @param entry - Personenstammsatz; die Mitgliedsnummer wird für die öffentliche Auswahl entfernt.
           * @returns Person ohne private Mitgliedsnummer.
           */
          ({ memberNumber, ...p }) => p,
        ),
        articles: state.articles.filter(
          /**
           * Begrenzt die öffentliche Auswahl auf aktive Artikel.
           * @param a - Artikelstammsatz mit stabiler Kennung.
           * @returns Wahr bei aktivem Artikel.
           */
          (a) => a.active,
        ),
        bookings: [],
        payments: [],
      };
    };
  const ownState =
    /**
     * Erstellt den auf das eigene Konto begrenzten Zustand einer persönlichen Sitzung.
     * @param personId - Stabile Kennung der betroffenen Person.
     * @returns Öffentliche Auswahl mit ausschließlich eigenen Buchungen, Zahlungen und persönlichen Stammdaten.
     */
    (personId: string) => {
      const all = repo.state(),
        state = publicState();
      state.people = state.people.map(
        /**
         * Ergänzt persönliche Stammdaten ausschließlich für die freigegebene Person.
         * @param p - Personenstammsatz mit stabiler Kennung.
         * @returns Eigene Person mit persönlichen Feldern, sonst unveränderte öffentliche Auswahl.
         */
        (p) =>
          p.id === personId
            ? all.people.find(
                /**
                 * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
                 * @param a - Personenstammsatz mit stabiler Kennung.
                 * @returns Wahr bei passender stabiler Kennung.
                 */
                (a) => a.id === p.id,
              )!
            : p,
      );
      state.bookings = all.bookings.filter(
        /**
         * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
         * @param b - Verzehrbuchung mit stabiler Kennung und historischen Positionen.
         * @returns Wahr bei passender stabiler Kennung.
         */
        (b) => b.personId === personId,
      );
      state.payments = all.payments.filter(
        /**
         * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
         * @param p - Wirksame Zahlung mit stabiler Kennung.
         * @returns Wahr bei passender stabiler Kennung.
         */
        (p) => p.personId === personId,
      );
      state.invoiceClaims=all.invoiceClaims?.filter(/** Begrenzt Rechnungszuordnungen auf das freigegebene Konto. @param c - Rechnungszuordnung. @returns Wahr für die eigene Person. */ c=>c.personId===personId);
      return state;
    };
  const responseState =
    /**
     * Wählt den zur aktuellen Verwaltungssitzung zulässigen lokalen Datenumfang.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Vollständiger Zustand für berechtigte Mitarbeiter, andernfalls öffentliche Auswahl.
     */
    (req: Request) => {
      const s = session(req, 'admin'),
        u = s && user(s);
      return u && u.role !== 'viewer' ? repo.state() : publicState();
    };
  const setSession =
    /**
     * Erstellt eine neue serverseitige Sitzung und setzt deren HttpOnly-Cookie.
     * @remarks Sitzungstoken werden nur gehasht gespeichert; persönliche Sitzungen haben eine begrenzte Laufzeit.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @param kind - Art der betroffenen Sitzung beziehungsweise öffentlichen Schreibrate.
     * @param subject - Kennung des Kontos oder der Person für Sitzung beziehungsweise Fehlversuchsschutz.
     * @returns CSRF-Token und Ablaufzeit der neuen Sitzung.
     */
    (res: Response, kind: 'admin' | 'account', subject: string) => {
      const raw = token(),
        csrf = token(),
        expires =
          Date.now() +
          (kind === 'account'
            ? Math.min(config.sessionMinutes ?? 5, 5)
            : (config.sessionMinutes ?? 60)) *
            60000;
      database
        .prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)')
        .run(digest(raw), kind, subject, csrf, expires, Date.now());
      res.cookie(kind === 'admin' ? cookiePrefix+'_admin' : cookiePrefix+'_account', raw, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.secureCookies ?? false,
        path: '/api/v1',
        maxAge: expires - Date.now(),
      });
      return { csrfToken: csrf, expiresAt: new Date(expires).toISOString() };
    };
  const accountSession =
    /**
     * Prüft die persönliche Kontositzung und bei Änderungen deren CSRF-Token.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Gültige persönliche Sitzung.
     * @throws ApiError Bei fehlender oder abgelaufener Sitzung sowie ungültigem CSRF-Token.
     */
    (req: Request) => {
      const s = session(req, 'account');
      if (!s) fail(401, 'AUTH_REQUIRED', 'Bitte den persönlichen PIN eingeben.');
      if (req.method !== 'GET' && req.header('X-CSRF-Token') !== s!.csrf)
        fail(403, 'CSRF', 'Die Sitzung bitte erneut öffnen.');
      return s!;
    };
  const limits =
    /**
     * Prüft die persistenten Fehlversuchsgrenzen für Person beziehungsweise IP.
     * @param keys - Gemeinsam zu prüfende oder fortzuschreibende gehashte Fehlversuchsschlüssel.
     * @throws ApiError Mit Status 429 und verbleibender Wartezeit bei aktiver Sperre.
     */
    (keys: string[]) => {
      const ms = Date.now();
      for (const key of keys) {
        const row = database.prepare('SELECT * FROM auth_limits WHERE key=?').get(key) as any;
        if (row?.blocked_until > ms)
          throw new ApiError(
            429,
            'RATE_LIMIT',
            'Bitte vor dem nächsten Versuch warten.',
            Math.ceil((row.blocked_until - ms) / 1000),
          );
      }
    };
  const failed =
    /**
     * Schreibt die Fehlversuchszähler gemeinsam fort und setzt gegebenenfalls Sperrfristen.
     * @remarks Läuft atomar in einer unmittelbaren SQLite-Transaktion.
     * @param keys - Gemeinsam zu prüfende oder fortzuschreibende gehashte Fehlversuchsschlüssel.
     */
    (keys: string[]) => {
      const ms = Date.now();
      database
        .transaction(
          /**
           * Schreibt die Fehlversuchszähler gemeinsam fort und setzt gegebenenfalls Sperrfristen.
           * @remarks Läuft atomar in einer unmittelbaren SQLite-Transaktion.
           */
          () => {
            for (const key of keys) {
              const r = database.prepare('SELECT * FROM auth_limits WHERE key=?').get(key) as any;
              const n = r && r.window_start > ms - 900000 ? r.failures + 1 : 1;
              const threshold = key.startsWith('ip:') ? 30 : 5;
              database
                .prepare('INSERT OR REPLACE INTO auth_limits VALUES(?,?,?,?)')
                .run(
                  key,
                  n,
                  n >= threshold
                    ? ms + Math.min(900000, 30000 * 2 ** Math.min(5, n - threshold))
                    : 0,
                  r && r.window_start > ms - 900000 ? r.window_start : ms,
                );
            }
          },
        )
        .immediate();
    };
  const publicLimit =
    /**
     * Begrenzt öffentliche Gastanlagen und Buchungsversuche pro IP und Zeitfenster.
     * @remarks Die persistente Grenze verhindert unbeschränkte öffentliche Schreiblast.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param kind - Art der betroffenen Sitzung beziehungsweise öffentlichen Schreibrate.
     * @param maximum - Höchste zugelassene Anzahl öffentlicher Vorgänge im Zeitfenster.
     * @throws ApiError Bei erschöpftem Zeitfenster mit Status 429.
     */
    (req: Request, kind: 'guest' | 'booking', maximum: number) =>
      database
        .transaction(
          /**
           * Prüft und erhöht die persistente öffentliche Schreibrate atomar.
           * @throws ApiError Bei überschrittener Anzahl im Zeitfenster.
           */
          () => {
            const key = 'public:' + kind + ':' + digest(req.ip ?? 'unknown'),
              ms = Date.now();
            const row = database.prepare('SELECT * FROM auth_limits WHERE key=?').get(key) as
              { failures: number; window_start: number } | undefined;
            const active = !!row && row.window_start > ms - 60000,
              count = active ? row!.failures : 0;
            if (count >= maximum)
              throw new ApiError(
                429,
                'RATE_LIMIT',
                'Bitte vor weiteren Eingaben kurz warten.',
                Math.max(1, Math.ceil((row!.window_start + 60000 - ms) / 1000)),
              );
            database
              .prepare('INSERT OR REPLACE INTO auth_limits VALUES(?,?,?,?)')
              .run(key, count + 1, 0, active ? row!.window_start : ms);
          },
        )
        .immediate();
  const loginKeys =
    /**
     * Leitet getrennte Fehlversuchsschlüssel für die IP und das betroffene Konto ab.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param subject - Kennung des Kontos oder der Person für Sitzung beziehungsweise Fehlversuchsschutz.
     * @returns Gehashten IP- und Subjektschlüssel als gemeinsame Liste.
     */
    (req: Request, subject: string) => [
      'ip:' + digest(req.ip ?? 'unknown'),
      'subject:' + digest(subject),
    ];
  const mutate =
    /**
     * Bestätigt eine Änderung und ihren Wiederholungsnachweis in derselben SQLite-Transaktion.
     * @remarks Gleicher Schlüssel mit anderem Umfang oder Inhalt wird abgewiesen. Fehler nach Rollback verändern den Datenbestand nicht.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param scope - Fachlicher Umfang und gegebenenfalls verantwortliches Konto des Wiederholungsnachweises.
     * @param fn - Synchrone Fachaktion; Änderungen laufen innerhalb der umgebenden Transaktion.
     * @returns Gespeichertes Ergebnis bei identischer Wiederholung oder Ergebnis der neu bestätigten Änderung.
     * @throws ApiError Bei fehlendem oder ungültigem Schlüssel, abweichendem Wiederholungsinhalt oder gesperrtem Finanzvorgang.
     */
    (req: Request, scope: string, fn: () => unknown) => {
      const key = req.header('Idempotency-Key');
      if (!key || !/^[\x21-\x7e]{16,128}$/.test(key))
        fail(400, 'IDEMPOTENCY_REQUIRED', 'Eine gültige Vorgangs-ID fehlt.');
      const requestFingerprint = fingerprint(req.body);
      const replay =
        /**
         * Prüft einen vorhandenen Wiederholungsnachweis gegen Umfang und HMAC-Fingerabdruck.
         * @returns Gespeicherte JSON-Antwort bei identischer Anfrage, sonst undefined ohne Nachweis.
         * @throws ApiError Bei Wiederverwendung desselben Schlüssels mit anderem Umfang oder Inhalt.
         */
        () => {
          const old = database.prepare('SELECT * FROM idempotency WHERE key=?').get(key) as
            { scope: string; fingerprint: string; response: string } | undefined;
          if (!old) return undefined;
          if (old.scope !== scope || old.fingerprint !== requestFingerprint)
            fail(409, 'IDEMPOTENCY_CONFLICT', 'Diese Vorgangs-ID wurde bereits anders verwendet.');
          return JSON.parse(old.response);
        };
      const cached = replay();
      if (cached !== undefined) return cached;
      // Commit the attempt separately so a rejected business operation cannot undo its rate limit.
      if (scope === 'guests') publicLimit(req, 'guest', 10);
      if (scope === 'bookings') publicLimit(req, 'booking', 60);
      return database
        .transaction(
          /**
           * Führt die Fachänderung und Speicherung des Wiederholungsnachweises atomar aus.
           * @remarks Eine unmittelbare SQLite-Transaktion serialisiert konkurrierende Wiederholungen.
           * @returns Gespeichertes oder neu bestätigtes Fachresultat.
           * @throws ApiError Bei widersprüchlichem Wiederholungsinhalt; Fach- und Datenbankfehler führen zum Rollback.
           */
          () => {
            const concurrent = replay();
            if (concurrent !== undefined) return concurrent;
            const result = fn();
            database
              .prepare('INSERT INTO idempotency VALUES(?,?,?,?,?)')
              .run(key, scope, requestFingerprint, JSON.stringify(result), now());
            return result;
          },
        )
        .immediate();
    };
  const route =
    /**
     * Registriert eine synchrone API-Route mit JSON-Ergebnis und zentraler Fehlerbehandlung.
     * @remarks Die aufgerufene Fachfunktion liefert nur nach Abschluss ihrer synchronen Transaktion ein Ergebnis.
     * @param method - Zu registrierende HTTP-Methode.
     * @param path - API-Pfad relativ zu /api/v1.
     * @param fn - Synchrone Fachaktion; Änderungen laufen innerhalb der umgebenden Transaktion.
     * @returns Registrierte Express-Routeninstanz.
     */
    (
      method: 'get' | 'post' | 'patch' | 'delete',
      path: string,
      fn: (req: Request, res: Response) => unknown,
    ) =>
      app[method](
        '/api/v1' + path,

        /**
         * Führt die registrierte Fachroute aus und gibt ihr Ergebnis erst nach erfolgreichem Abschluss als JSON aus.
         * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
         * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
         * @param next - Übergabe an die nächste Middleware oder zentrale Fehlerbehandlung.
         */
        (req, res, next) => {
          try {
            const result = fn(req, res);
            if (result !== undefined) res.json(result);
          } catch (error) {
            next(error);
          }
        },
      );
  const extensions = config.configureRoutes?.({
    app,
    database,
    /**
     * Prüft die zum Lesen freigegebener Berichte erforderliche Verwaltungsrolle.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Berechtigter Verwaltungsbenutzer.
     * @throws ApiError Bei fehlender Sitzung oder unzureichender Berichtsrolle.
     */
    requireAdmin: (req) => admin(req, 'report').u,
    /**
     * Liest den führenden lokalen Zustand für die optionale Berichtserweiterung.
     * @returns Lokaler Anwendungszustand aus SQLite.
     */
    readState: () => repo.state(),
    mode,
  });
  const reportState =
    /**
     * Liest den freigegebenen Berichtssnapshot oder einen leeren Empfängerzustand.
     * @returns Freigegebener Berichtszustand ohne synthetische Ersatzdaten.
     */
    (): State =>
      extensions?.snapshot?.()?.state ?? { people: [], articles: [], bookings: [], payments: [] };
  const currentState =
    /**
     * Wählt zwischen führender lokaler Datenbank und freigegebenem Berichtssnapshot.
     * @returns Zur Betriebsart passender Anwendungszustand.
     */
    (): State => (mode === 'reports' ? reportState() : repo.state());
  const snapshotAt =
    /**
     * Liest den Erstellungszeitpunkt des aktuell freigegebenen Berichtssnapshots.
     * @returns UTC-Zeitstempel oder undefined ohne veröffentlichten Snapshot.
     */
    () => extensions?.snapshot?.()?.createdAt;
  app.use(
    '/api/v1',

    /**
     * Schützt alle API-Antworten vor Speicherung und prüft Betriebsart, Origin und Mutationskennzeichnung.
     * @remarks Öffentliche Schreibzugriffe erhalten persistente Ratenlimits; private Antworten werden niemals gemeinsam gecacht.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @param next - Übergabe an die nächste Middleware oder zentrale Fehlerbehandlung.
     */
    (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      try {
        if (
          mode === 'reports' &&
          ![
            '/bootstrap',
            '/auth/login',
            '/auth/logout',
            '/auth/password',
            '/admin/state',
            '/reports/monthly',
          ].includes(req.path)
        )
          fail(403, 'READ_ONLY', 'Dieser Server erlaubt nur Berichte.');
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
          if (!req.is('application/json') || req.header('X-SVOG-Request') !== '1')
            fail(403, 'REQUEST_REQUIRED', 'Die Anfrage ist nicht freigegeben.');
          const origin = req.header('Origin');
          if (origin && origin !== `${req.protocol}://${req.get('host')}`)
            fail(403, 'ORIGIN', 'Die Anfrage ist nicht freigegeben.');
          if (req.header('Sec-Fetch-Site') === 'cross-site')
            fail(403, 'ORIGIN', 'Die Anfrage ist nicht freigegeben.');
          if (
            mode === 'reports' &&
            !['/auth/login', '/auth/logout', '/auth/password'].includes(req.path)
          )
            fail(403, 'READ_ONLY', 'Dieser Server erlaubt nur Berichte.');
        }
        next();
      } catch (e) {
        next(e);
      }
    },
  );
  mountInvoiceRoutes(app,invoices,{authorize:/** Prüft die Verwaltungsberechtigung einer Rechnungsanfrage. @param req - Geschützte HTTP-Anfrage. @returns Berechtigtes Verwaltungskonto. */ (req)=>admin(req).u,financialClock,mutate,audit});
  app.get(
    '/health',

    /**
     * Prüft Datenbank und Serveruhr für den lokalen Healthcheck ohne personenbezogene Inhalte.
     * @param _req - Anfrage, deren Inhalt für diesen Verarbeitungsschritt nicht benötigt wird.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     */
    (_req, res) => {
      try {
        database.prepare('SELECT 1').get();
        const plausible = clockValid();
        res.status(plausible ? 200 : 503).json({
          ok: plausible,
          database: 'ok',
          clock: plausible ? 'ok' : 'invalid',
          testEnvironment:config.testEnvironment===true,
        serverTime: now(),
        });
      } catch {
        res.status(503).json({ ok: false, database: 'unavailable' });
      }
    },
  );
  route(
    'get',
    '/bootstrap',

    /**
     * Liefert den zur Sitzung und Betriebsart zulässigen Startzustand.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Startdaten mit minimierter Auswahl, Verwaltungsstatus und Serverzeit.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const s = session(req, 'admin'),
        u = s && user(s);
      return {
        state:
          mode === 'reports'
            ? u
              ? reportState()
              : { people: [], articles: [], bookings: [], payments: [] }
            : u && u.role !== 'viewer'
              ? repo.state()
              : publicState(),
        admin: u ?? null,
        testEnvironment: config.testEnvironment === true,
        ...(s ? { csrfToken: s.csrf } : {}),
        mode,
        serverTime: now(),
        ...(mode === 'reports' && u ? { snapshotAt: snapshotAt() } : {}),
      };
    },
  );
  route(
    'post',
    '/auth/login',

    /**
     * Prüft Verwaltungspasswort und Fehlversuchsgrenzen und erstellt eine Verwaltungssitzung.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @returns Verwaltungsbenutzer, CSRF-Token und zulässiger Zustand.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req, res) => {
      const input = z
          .object({ username: z.string().max(64), password: z.string().max(256) })
          .strict()
          .parse(req.body),
        keys = loginKeys(req, 'admin:' + input.username.toLowerCase());
      limits(keys);
      const row = database
        .prepare('SELECT * FROM users WHERE username=?')
        .get(input.username) as any;
      if (!checkSecret(input.password, row?.password_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'Anmeldung fehlgeschlagen.');
      }
      if (mode === 'local' && row.role === 'viewer')
        fail(403, 'FORBIDDEN', 'Berichtszugang ist hier nicht freigegeben.');
      const u: AdminUser = {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
      };
      return {
        user: u,
        ...setSession(res, 'admin', u.id),
        state: mode === 'reports' ? reportState() : repo.state(),
      };
    },
  );
  route(
    'post',
    '/auth/logout',

    /**
     * Invalidiert die geprüfte Verwaltungssitzung und entfernt deren Cookie.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @returns Bestätigung der serverseitig abgeschlossenen Abmeldung.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req, res) => {
      const { s } = admin(req, 'report');
      database.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash);
      res.clearCookie(cookiePrefix+'_admin', { path: '/api/v1' });
      return { ok: true };
    },
  );
  route(
    'post',
    '/auth/password',

    /**
     * Prüft das bisherige Passwort und ändert den Passwortprüfwert des angemeldeten Kontos.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Bestätigung der Passwortänderung.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { s, u } = admin(req, 'report');
      const input = z
        .object({ oldPassword: z.string().max(256), newPassword: password })
        .strict()
        .parse(req.body);
      const keys = loginKeys(req, 'password:' + u.id);
      limits(keys);
      const row = database.prepare('SELECT password_hash FROM users WHERE id=?').get(u.id) as any;
      if (!checkSecret(input.oldPassword, row.password_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'Anmeldung fehlgeschlagen.');
      }
      database
        .transaction(
          /**
           * Prüft das bisherige Passwort und ändert den Passwortprüfwert des angemeldeten Kontos.
           * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
           * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
           */
          () => {
            database
              .prepare('UPDATE users SET password_hash=? WHERE id=?')
              .run(hashSecret(input.newPassword), u.id);
            database
              .prepare('DELETE FROM sessions WHERE kind=? AND subject=? AND token_hash<>?')
              .run('admin', u.id, s.token_hash);
            audit(u.id, 'password.changed', u.id);
          },
        )
        .immediate();
      return { ok: true };
    },
  );
  route(
    'post',
    '/account/login',

    /**
     * Prüft den persönlichen PIN mit persistentem Fehlversuchsschutz und erstellt eine Kontositzung.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @returns Persönliche Freigabe mit minimiertem Kontozustand, CSRF-Token und Ablauf.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req, res) => {
      const input = z.object({ personId: id, pin }).strict().parse(req.body),
        keys = loginKeys(req, 'account:' + input.personId);
      limits(keys);
      const row = database
        .prepare('SELECT pin_hash FROM people WHERE id=? AND deleted=0')
        .get(input.personId) as any;
      if (!checkSecret(input.pin, row?.pin_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'PIN oder Person ist nicht gültig.');
      }
      return {
        personId: input.personId,
        state: ownState(input.personId),
        ...setSession(res, 'account', input.personId),
      };
    },
  );
  route(
    'get',
    '/account/state',

    /**
     * Liefert nur das zur gültigen persönlichen Sitzung gehörende Konto.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Persönliche Freigabe mit aktuellen Kontodaten und Ablauf.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const s = accountSession(req);
      return {
        personId: s.subject,
        state: ownState(s.subject),
        expiresAt: new Date(s.expires).toISOString(),
        csrfToken: s.csrf,
      };
    },
  );
  route(
    'post',
    '/account/logout',

    /**
     * Invalidiert die geprüfte persönliche Sitzung und entfernt deren Cookie.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @returns Bestätigung der persönlichen Abmeldung.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req, res) => {
      const s = accountSession(req);
      database.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash);
      res.clearCookie(cookiePrefix+'_account', { path: '/api/v1' });
      return { ok: true };
    },
  );
  route(
    'post',
    '/account/pin',

    /**
     * Prüft den bisherigen PIN erneut und ändert den PIN des persönlichen Kontos.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @returns Bestätigung der PIN-Änderung.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req, res) => {
      const s = accountSession(req),
        input = z.object({ oldPin: pin, newPin: pin }).strict().parse(req.body),
        keys = loginKeys(req, 'account:' + s.subject);
      limits(keys);
      const row = database.prepare('SELECT pin_hash FROM people WHERE id=? AND deleted=0').get(s.subject) as any;
      if (!checkSecret(input.oldPin, row?.pin_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'PIN ist nicht gültig.');
      }
      database
        .transaction(
          /**
           * Prüft den bisherigen PIN erneut und ändert den PIN des persönlichen Kontos.
           * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
           * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
           */
          () => {
            database
              .prepare('UPDATE people SET pin_hash=? WHERE id=?')
              .run(hashSecret(input.newPin), s.subject);
            database
              .prepare('DELETE FROM sessions WHERE kind=? AND subject=?')
              .run('account', s.subject);
            audit(s.subject, 'pin.changed', s.subject);
          },
        )
        .immediate();
      res.clearCookie(cookiePrefix+'_account', { path: '/api/v1' });
      return { ok: true };
    },
  );
  const savePerson =
    /**
     * Validiert Personenart, Mitgliedsnummer und PIN und speichert die Stammdaten.
     * @remarks Bestehende PINs bleiben bei Nummernänderungen erhalten, sofern kein ausdrücklicher Reset angefordert wurde. Aufruf innerhalb der umgebenden Transaktion.
     * @param input - Validierte Personenstammdaten mit optionaler Mitgliedsnummer oder neuem PIN.
     * @param existing - Optional bestehende Person zur Erhaltung ihres bisherigen PIN-Prüfwerts.
     * @returns Gespeicherte Person mit PIN-Status, ohne PIN-Prüfwert.
     * @throws ApiError Bei fehlender Mitgliedsnummer, Dublette oder fehlendem gültigem Gast-PIN.
     */
    (input: z.infer<typeof personInput>, existing?: Person) => {
      if (existing?.deleted) fail(409, 'PERSON_DELETED', 'Gelöschte Personen können nicht bearbeitet werden.');
      let memberNumber = input.memberNumber ? normalizeMemberNumber(input.memberNumber) : undefined;
      if (input.kind === 'member' && !memberNumber)
        fail(400, 'MEMBER_NUMBER', 'Eine Mitgliedsnummer ist erforderlich.');
      const existingHash = existing
        ? (database.prepare('SELECT pin_hash FROM people WHERE id=? AND deleted=0').get(existing.id) as any)
            .pin_hash
        : null;
      let pinHash = existingHash;
      if (!existing || input.resetPin) {
        const next = input.pin ?? (memberNumber ? memberInitialPin(memberNumber) : undefined);
        if (!next) fail(400, 'PIN_REQUIRED', 'Bitte einen vierstelligen PIN eingeben.');
        pinHash = hashSecret(next!);
      } else if (input.pin) pinHash = hashSecret(input.pin);
      const person: Person = {
        id: existing?.id ?? randomUUID(),
        first: input.first,
        last: input.last,
        kind: input.kind,
        memberNumber,
        hasPin: !!pinHash,
      };
      database
        .prepare(
          'INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET first=excluded.first,last=excluded.last,kind=excluded.kind,member_number=excluded.member_number,pin_hash=excluded.pin_hash',
        )
        .run(person.id, person.first, person.last, person.kind, memberNumber ?? null, pinHash);
      if (existing && pinHash !== existingHash)
        database
          .prepare('DELETE FROM sessions WHERE kind=? AND subject=?')
          .run('account', person.id);
      return person;
    };
  route(
    'post',
    '/guests',

    /**
     * Validiert und registriert einen Gast mit idempotenter öffentlicher Antwort.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Gespeicherter Gast und öffentliche Auswahl ohne private Kontodaten.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const input = guestInput.parse(req.body);
      return mutate(
        req,
        'guests',

        /**
         * Validiert und registriert einen Gast mit idempotenter öffentlicher Antwort.
         * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
         * @returns Gespeicherter Gast und öffentliche Auswahl ohne private Kontodaten.
         * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
         */
        () => {
          const result = savePerson({ ...input, kind: 'guest' });
          audit('public', 'guest.created', result.id);
          return { result: { ...result, memberNumber: undefined }, state: publicState() };
        },
      );
    },
  );
  route(
    'post',
    '/bookings',

    /**
     * Validiert einen Verzehrvorgang und bestätigt Buchung, Positionen und Wiederholungsnachweis gemeinsam.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Bestätigte Buchung mit historischen Centpreisen und öffentlicher Auswahl.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const input = bookingInput.parse(req.body);
      return mutate(
        req,
        'bookings',

        /**
         * Validiert einen Verzehrvorgang und bestätigt Buchung, Positionen und Wiederholungsnachweis gemeinsam.
         * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
         * @returns Bestätigte Buchung mit historischen Centpreisen und öffentlicher Auswahl.
         * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
         */
        () => {
          financialClock();
          assertActivePerson(input.personId);
          const state = repo.state(),
            cart: Record<string, number> = {};
          for (const item of input.items) {
            if (Object.hasOwn(cart, item.articleId))
              fail(400, 'DUPLICATE_ITEM', 'Jeden Artikel nur einmal angeben.');
            cart[item.articleId] = item.quantity;
            const article = state.articles.find(
              /**
               * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
               * @param a - Artikelstammsatz mit stabiler Kennung.
               * @returns Wahr bei passender stabiler Kennung.
               */
              (a) => a.id === item.articleId,
            );
            if (input.expectedPrices && input.expectedPrices[item.articleId] !== article?.price)
              fail(
                409,
                'PRICE_CHANGED',
                'Ein Artikelpreis wurde geändert. Bitte die Auswahl prüfen.',
              );
          }
          const b = recordBooking(state, input.personId, cart);
          repo.booking(b);
          audit('public', 'booking.created', b.id);
          return { result: b, state: publicState() };
        },
      );
    },
  );
  route(
    'get',
    '/admin/state',

    /**
     * Prüft die Verwaltungsberechtigung und liefert den passenden lokalen oder veröffentlichten Zustand.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Autorisierter Zustand mit optionalem Snapshot-Zeitpunkt.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      admin(req, mode === 'reports' ? 'report' : 'staff');
      return { state: currentState(), ...(mode === 'reports' ? { snapshotAt: snapshotAt() } : {}) };
    },
  );
  route(
    'post',
    '/people',

    /**
     * Prüft die Verwaltungsrolle und legt eine Person mit Änderungsnachweis an.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Gespeicherte Person und aktualisierter Verwaltungszustand.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { u } = admin(req);
      const input = personInput.parse(req.body);
      return database
        .transaction(
          /**
           * Prüft die Verwaltungsrolle und legt eine Person mit Änderungsnachweis an.
           * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
           * @returns Gespeicherte Person und aktualisierter Verwaltungszustand.
           * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
           */
          () => {
            const result = savePerson(input);
            audit(u.id, 'person.created', result.id);
            return { result, state: repo.state() };
          },
        )
        .immediate();
    },
  );
  route(
    'patch',
    '/people/:id',

    /**
     * Prüft die Verwaltungsrolle und ändert eine vorhandene Person mit Änderungsnachweis.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Geänderte Person und aktualisierter Verwaltungszustand.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { u } = admin(req),
        input = personInput.parse(req.body);
      return database
        .transaction(
          /**
           * Prüft die Verwaltungsrolle und ändert eine vorhandene Person mit Änderungsnachweis.
           * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
           * @returns Geänderte Person und aktualisierter Verwaltungszustand.
           * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
           */
          () => {
            const old = repo.state().people.find(
              /**
               * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
               * @param p - Personenstammsatz mit stabiler Kennung.
               * @returns Wahr bei passender stabiler Kennung.
               */
              (p) => p.id === req.params.id,
            );
            if (!old) fail(404, 'NOT_FOUND', 'Person nicht gefunden.');
            const result = savePerson(input, old);
            audit(u.id, 'person.updated', result.id);
            return { result, state: repo.state() };
          },
        )
        .immediate();
    },
  );
  route(
    'delete',
    '/people/:id',
    /**
     * Markiert eine vollständig ausgeglichene Person als gelöscht und erhält ihre Historie.
     * @param req - Autorisierte Verwaltungsanfrage mit CSRF-Token und Vorgangskennung.
     * @returns Gelöschte Person und vollständiger Verwaltungszustand einschließlich historischer Personenbezüge.
     * @throws ApiError Bei fehlender Berechtigung, offenem Saldo oder unbezahlter Rechnungsforderung.
     * @remarks Prüfung, Kennzeichnung, Sitzungsentzug, Audit und Wiederholungsnachweis sind atomar.
     */
    (req) => {
      const { u } = admin(req);
      const personId = id.parse(req.params.id);
      z.object({}).strict().parse(req.body ?? {});
      return mutate(req, 'person.delete:' + personId,
        /** Prüft die aktuellen Forderungen und setzt das Löschflag innerhalb einer unmittelbaren Transaktion. @returns Bestätigte Löschung mit aktualisiertem Zustand. @throws ApiError Bei unbekannter oder nicht ausgeglichener Person. */
        () => {
          const state = repo.state();
          const person = state.people.find(
            /** Vergleicht die stabile Personenkennung. @param entry - Historisch erhaltener Personenstammsatz. @returns Wahr bei passender Kennung. */
            entry => entry.id === personId,
          );
          if (!person) fail(404, 'NOT_FOUND', 'Person nicht gefunden.');
          if (!person!.deleted) {
            if (account(state, personId).open !== 0) {
              fail(409, 'ACCOUNT_NOT_SETTLED', 'Das Konto muss vollständig ausgeglichen sein. Bitte zuerst alle Forderungen und Zahlungen verbuchen.');
            }
            if (invoices.list(personId).some(
              /** Prüft sämtliche noch wirksamen Rechnungsforderungen. @param invoice - Rechnung mit aktuellem Zahlungssaldo. @returns Wahr bei unbezahlter Forderung. */
              invoice => invoice.status !== 'cancelled' && invoice.open !== 0,
            )) fail(409, 'INVOICES_NOT_SETTLED', 'Bitte zuerst alle offenen Rechnungsforderungen ausgleichen.');
            database.prepare('UPDATE people SET deleted=1 WHERE id=?').run(personId);
            database.prepare('DELETE FROM sessions WHERE kind=? AND subject=?').run('account', personId);
            audit(u.id, 'person.deleted', personId, 'Konto ausgeglichen und sämtliche Forderungen bezahlt.');
          }
          return { result: { ...person!, deleted: true }, state: repo.state() };
        },
      );
    },
  );
  const articleSave =
    /**
     * Prüft die Verwaltungsrolle und speichert Artikelstammdaten in einer unmittelbaren Transaktion.
     * @remarks Ändert nur künftige Preise und erhält historische Buchungspositionen.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @param existingId - Optionale Kennung eines vorhandenen Artikels.
     * @returns Gespeicherter Artikel und aktualisierter Verwaltungszustand.
     * @throws ApiError Bei fehlendem Verwaltungszugang oder unbekanntem Artikel; ZodError bei ungültigen Eingaben.
     */
    (req: Request, existingId?: string) => {
      const { u } = admin(req),
        input = articleInput.parse(req.body);
      return database
        .transaction(
          /**
           * Speichert Artikelstammdaten und Änderungsnachweis gemeinsam in der umgebenden Transaktion.
           * @remarks Historische Verzehrpreise werden nicht verändert.
           * @returns Gespeicherter Artikel und aktualisierter Zustand.
           * @throws ApiError Bei unbekannter Artikelkennung; SQLite-Fehler führen zum Rollback.
           */
          () => {
            if (
              existingId &&
              !repo.state().articles.some(
                /**
                 * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
                 * @param a - Artikelstammsatz mit stabiler Kennung.
                 * @returns Wahr bei passender stabiler Kennung.
                 */
                (a) => a.id === existingId,
              )
            )
              fail(404, 'NOT_FOUND', 'Artikel nicht gefunden.');
            const result = {
              ...input,
              id: existingId ?? randomUUID(),
              active: input.active ?? true,
              art: input.art ?? 'bottle',
            };
            database
              .prepare(
                'INSERT INTO articles VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,size=excluded.size,category=excluded.category,price=excluded.price,active=excluded.active,art=excluded.art',
              )
              .run(
                result.id,
                result.name,
                result.size,
                result.category,
                result.price,
                result.active ? 1 : 0,
                result.art,
              );
            audit(u.id, existingId ? 'article.updated' : 'article.created', result.id);
            return { result, state: repo.state() };
          },
        )
        .immediate();
    };
  route(
    'post',
    '/articles',

    /**
     * Prüft die Verwaltungsrolle und legt einen neuen Artikel an.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Gespeicherter Artikel und aktualisierter Verwaltungszustand.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => articleSave(req),
  );
  route(
    'patch',
    '/articles/:id',

    /**
     * Prüft die Verwaltungsrolle und ändert einen Artikel für künftige Buchungen.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Geänderter Artikel und aktualisierter Verwaltungszustand.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => articleSave(req, String(req.params.id)),
  );
  route(
    'post',
    '/payments',

    /**
     * Prüft Verwaltungsrolle und Eingangsdatum und erfasst eine idempotente Zahlung in ganzen Cent.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Bestätigte Zahlung und aktualisierter Verwaltungszustand.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { u } = admin(req),
        input = paymentInput.parse(req.body);
      return mutate(
        req,
        'payments:' + u.id,

        /**
         * Prüft Verwaltungsrolle und Eingangsdatum und erfasst eine idempotente Zahlung in ganzen Cent.
         * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
         * @returns Bestätigte Zahlung und aktualisierter Verwaltungszustand.
         * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
         */
        () => {
          financialClock();
          assertActivePerson(input.personId);
          const state = repo.state();
          if(input.invoiceId){const invoice=invoices.detail(input.invoiceId);if(invoice.personId!==input.personId||invoice.status==='cancelled'||input.amount>invoice.open)fail(409,'INVOICE_PAYMENT','Person und Betrag müssen zur offenen Rechnung passen.');}
          recordPayment(
            state,
            input.personId,
            input.amount,
            u.displayName,
            input.method,
            input.receivedOn,
          );
          const result = state.payments.at(-1)!;
          database
            .prepare('INSERT INTO payments VALUES(?,?,?,?,?,?)')
            .run(
              result.id,
              result.personId,
              result.date,
              result.amount,
              result.actor,
              result.method,
            );
          if(input.invoiceId){database.prepare('INSERT INTO payment_invoice_links(payment_id,invoice_id) VALUES(?,?)').run(result.id,input.invoiceId);result.invoiceId=input.invoiceId;}
          audit(u.id, 'payment.created', result.id);
          return { result, state: repo.state() };
        },
      );
    },
  );
  route(
    'post',
    '/payments/:id/reversal',

    /**
     * Erstellt eine begründete Zahlungsaufhebung, ohne die ursprüngliche Zahlung zu löschen.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Aktualisierter Zustand mit ausschließlich wirksamen Zahlungen.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { u } = admin(req),
        input = z.object({ note: text }).strict().parse(req.body);
      return mutate(
        req,
        'reversal:' + u.id + ':' + req.params.id,

        /**
         * Erstellt eine begründete Zahlungsaufhebung, ohne die ursprüngliche Zahlung zu löschen.
         * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
         * @returns Aktualisierter Zustand mit ausschließlich wirksamen Zahlungen.
         * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
         */
        () => {
          financialClock();
          const payment = repo.state().payments.find(
            /**
             * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
             * @param p - Wirksame Zahlung mit stabiler Kennung.
             * @returns Wahr bei passender stabiler Kennung.
             */
            (p) => p.id === req.params.id,
          );
          if (!payment)
            fail(
              409,
              'NOT_EFFECTIVE',
              'Die Zahlung ist nicht wirksam oder wurde bereits aufgehoben.',
            );
          assertActivePerson(payment!.personId);
          invoices.assertPaymentCanReverse(String(req.params.id));
          database
            .prepare('INSERT INTO reversals VALUES(?,?,?,?,?)')
            .run(randomUUID(), payment!.id, now(), u.id, input.note);
          audit(u.id, 'payment.reversed', payment!.id, input.note);
          return { state: repo.state() };
        },
      );
    },
  );
  route(
    'post',
    '/bookings/:id/correction',

    /**
     * Erstellt eine begründete referenzierte Gegenbuchung und gegebenenfalls eine Ersatzbuchung.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Ersatzbuchung oder null sowie aktualisierter Zustand mit unveränderter Historie.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { u } = admin(req),
        input = z
          .object({
            quantities: z.array(z.number().int().min(0).max(99)).max(100).nullable(),
            note: text,
          })
          .strict()
          .parse(req.body);
      return mutate(
        req,
        'correction:' + u.id + ':' + req.params.id,

        /**
         * Erstellt eine begründete referenzierte Gegenbuchung und gegebenenfalls eine Ersatzbuchung.
         * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
         * @returns Ersatzbuchung oder null sowie aktualisierter Zustand mit unveränderter Historie.
         * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
         */
        () => {
          financialClock();
          const state = repo.state(),
            old = state.bookings.find(
              /**
               * Prüft die fachliche Kennung gegen die aktuell gesuchte Person, Buchung oder den Artikel.
               * @param b - Verzehrbuchung mit stabiler Kennung und historischen Positionen.
               * @returns Wahr bei passender stabiler Kennung.
               */
              (b) => b.id === req.params.id,
            );
          if (!old) fail(404, 'NOT_FOUND', 'Buchung nicht gefunden.');
          assertActivePerson(old!.personId);
          invoices.assertBookingCanCorrect(String(req.params.id));
          if (input.quantities && input.quantities.length !== old!.lines.length)
            fail(400, 'QUANTITIES', 'Bitte alle Positionsmengen angeben.');
          const { reversal, replacement: result } = correctBooking(
            state,
            old!.id,
            input.quantities,
            input.note,
          );
          database
            .prepare('UPDATE bookings SET cancelled_at=? WHERE id=?')
            .run(old!.cancelledAt, old!.id);
          repo.booking(reversal);
          if (result) repo.booking(result);
          audit(u.id, 'booking.corrected', old!.id, input.note);
          return { result, state: repo.state() };
        },
      );
    },
  );
  route(
    'get',
    '/reports/monthly',

    /**
     * Prüft den Berichtszugang und erstellt den Monatsbeleg aus demselben autorisierten Datenstand.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Monatsbeleg mit getrennten Bargeld- und Überweisungsbeträgen in Cent.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { u } = admin(req, 'report');
      if (typeof req.query.month !== 'string')
        fail(400, 'MONTH', 'Bitte einen Berichtsmonat auswählen.');
      return createMonthlyReceipt(currentState(), req.query.month as string, u.displayName);
    },
  );
  route(
    'get',
    '/admin/audit',

    /**
     * Prüft die Verwaltungsrolle und liest eine begrenzte Anzahl minimierter Änderungsnachweise.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Neueste Audit-Ereignisse ohne PINs, Passwörter oder fachliche Vollinhalte.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      admin(req);
      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(1000)
        .parse(req.query.limit ?? 100);
      return {
        events: database
          .prepare(
            'SELECT id,at,actor,action,entity_id entityId,reason FROM audit ORDER BY at DESC LIMIT ?',
          )
          .all(limit),
      };
    },
  );
  route(
    'get',
    '/admin/users',

    /**
     * Beschränkt die Liste persönlicher Verwaltungskonten auf den Vorstand.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Verwaltungsbenutzer ohne Passwortprüfwerte.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      admin(req, 'board');
      return {
        users: database
          .prepare('SELECT id,username,display_name displayName,role FROM users ORDER BY username')
          .all(),
      };
    },
  );
  route(
    'post',
    '/admin/users',

    /**
     * Prüft die Vorstandsrolle und legt ein neues Verwaltungskonto mit Änderungsnachweis an.
     * @remarks Eingaben und erforderliche Rollen werden serverseitig geprüft.
     * @param req - HTTP-Anfrage mit zu prüfenden Eingaben und gegebenenfalls Sitzungscookie.
     * @returns Gespeicherter Verwaltungsbenutzer ohne Passwortprüfwert.
     * @throws ApiError Bei ungültiger Sitzung oder verletzter Fachregel; ZodError bei ungültigen Anfragedaten.
     */
    (req) => {
      const { u } = admin(req, 'board'),
        input = userInput.parse(req.body);
      return database
        .transaction(
          /**
           * Prüft die Vorstandsrolle und legt ein neues Verwaltungskonto mit Änderungsnachweis an.
           * @remarks Wird innerhalb der umgebenden unmittelbaren SQLite-Transaktion ausgeführt; die Historie und der Änderungsnachweis bleiben konsistent.
           * @returns Gespeicherter Verwaltungsbenutzer ohne Passwortprüfwert.
           * @throws ApiError Bei verletzter Fachregel; SQLite-Fehler führen zum Rollback.
           */
          () => {
            const result = createAdmin(database, input);
            audit(u.id, 'user.created', result.id);
            return { user: result };
          },
        )
        .immediate();
    },
  );
  app.use(
    '/api',

    /**
     * Beendet unbekannte API-Pfade mit einem strukturierten 404-Fehler.
     * @param _req - Anfrage, deren Inhalt für diesen Verarbeitungsschritt nicht benötigt wird.
     * @param _res - In diesem Fehlerpfad nicht benötigte Antwort.
     * @param next - Übergabe an die nächste Middleware oder zentrale Fehlerbehandlung.
     */
    (_req, _res, next) =>
      next(new ApiError(404, 'NOT_FOUND', 'Diese Schnittstelle wurde nicht gefunden.')),
  );
  if (config.webRoot) {
    mountWebAssets(app, config.webRoot);
  }
  app.use(
    /**
     * Übersetzt Fach-, Eingabe- und Datenbankfehler in minimierte HTTP-Fehlerantworten.
     * @param err - Vom Fachcode oder einer Middleware gemeldeter Fehler.
     * @param _req - Anfrage, deren Inhalt für diesen Verarbeitungsschritt nicht benötigt wird.
     * @param res - HTTP-Antwort für JSON, Sitzungs-Cookies oder Fehlerstatus.
     * @param _next - In der abschließenden Fehlerantwort nicht benötigte Weitergabe.
     */
    (err: any, _req: Request, res: Response, _next: NextFunction) => {
      if (err instanceof ApiError || err instanceof InvoiceError) {
        if ('retryAfter' in err && err.retryAfter) res.set('Retry-After', String(err.retryAfter));
        res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
            ...('retryAfter' in err && err.retryAfter ? { retryAfter: err.retryAfter } : {}),
          },
        });
        return;
      }
      if (
        err instanceof z.ZodError ||
        err?.type === 'entity.parse.failed' ||
        err?.type === 'entity.too.large'
      ) {
        res
          .status(400)
          .json({ error: { code: 'INVALID_INPUT', message: 'Bitte die Eingaben prüfen.' } });
        return;
      }
      if (String(err?.code).startsWith('SQLITE_CONSTRAINT')) {
        res.status(409).json({
          error: { code: 'CONFLICT', message: 'Diese Änderung widerspricht vorhandenen Daten.' },
        });
        return;
      }
      if (err?.code === 'SQLITE_BUSY') {
        res.status(503).json({
          error: {
            code: 'BUSY',
            message: 'Die Datenbank ist belegt. Bitte mit derselben Vorgangs-ID wiederholen.',
          },
        });
        return;
      }
      if (err instanceof Error && !('code' in err)) {
        res.status(400).json({
          error: {
            code: 'BUSINESS_RULE',
            message: 'Diese Änderung ist nicht zulässig. Bitte Betrag, Person und Mengen prüfen.',
          },
        });
        return;
      }
      res.status(500).json({
        error: { code: 'INTERNAL', message: 'Die Anfrage konnte nicht gespeichert werden.' },
      });
    },
  );
  return {
    app,
    database,
    /**
     * Beendet die optionale Berichtserweiterung und schließt die SQLite-Datenbank.
     */
    close: () => {
      extensions?.close?.();
      database.close();
    },
  };
}
/**
 * Legt ein persönliches Verwaltungskonto mit sicherem Passwortprüfwert an.
 * @remarks Die Rolle viewer ist nur mit ausdrücklicher Freigabe für den Berichtsempfänger zulässig.
 * @param database - Geöffnete lokale SQLite-Datenbank.
 * @param raw - Noch zu validierende Kontodaten einschließlich Passwort und gewünschter Rolle.
 * @param allowViewer - Erlaubt ausdrücklich die reine Leserolle am Berichtsempfänger.
 * @returns Verwaltungsbenutzer ohne Passwortprüfwert.
 * @throws ZodError Bei ungültigen Kontodaten; SQLite-Fehler bei bereits vergebenem Benutzernamen.
 */
export function createAdmin(
  database: ReturnType<typeof openDatabase>,
  raw: unknown,
  allowViewer = false,
): AdminUser {
  const input = (
      allowViewer ? userInput.extend({ role: z.enum(['cashier', 'board', 'viewer']) }) : userInput
    ).parse(raw),
    user: AdminUser = {
      id: randomUUID(),
      username: input.username,
      displayName: input.displayName,
      role: input.role,
    };
  database
    .prepare('INSERT INTO users VALUES(?,?,?,?,?)')
    .run(user.id, user.username, user.displayName, user.role, hashSecret(input.password));
  return user;
}
