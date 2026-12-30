import { Component, OnDestroy, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { KioskComponent } from './kiosk';
import { AdminComponent } from './admin';
import { IconComponent } from './ui';
import { AppStore } from './app-store.service';
/** Steuert Selbstbedienung, Verwaltungsanmeldung und die bedarfsgeladene Verwaltung. */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [KioskComponent, AdminComponent, IconComponent, FormsModule, DialogModule],
  template: `
    @if(store.testEnvironment()){<div class="storage-warning" role="status">TESTUMGEBUNG · Keine echten Zahlungseingänge</div>}
    @if (store.initialized() && store.connectionError() && !store.logoutPending()) {
      <div class="connection-notice" role="alert">
        <app-icon name="exclamation-triangle" /> {{ store.connectionError() }} Daten können veraltet sein.
        <button class="button outline small" (click)="store.refresh()">Erneut verbinden</button>
      </div>
    }
    @if (store.logoutPending()) {
      <main class="kiosk-main">
        <section class="surface empty-state">
          <app-icon name="lock" />
          <h1>Abmeldung noch nicht bestätigt</h1>
          <p>
            Die Verbindung muss wiederhergestellt werden, damit die Sitzung auf dem Server beendet
            werden kann.
          </p>
          <button class="button primary" (click)="logout()">Abmeldung erneut prüfen</button>
        </section>
      </main>
    } @else if (store.loading()) {
      <main class="kiosk-main">
        <section class="surface empty-state">
          <app-icon name="spinner pi-spin" />
          <h1 role="status">Vereinsserver wird geladen …</h1>
        </section>
      </main>
    } @else if (!store.initialized()) {
      <main class="kiosk-main">
        <section class="surface empty-state" role="alert">
          <app-icon name="exclamation-triangle" />
          <h1>Vereinsserver nicht erreichbar</h1>
          <p>Die Daten konnten nicht geladen werden. Prüfe die Verbindung zum Vereinsnetz.</p>
          <button class="button primary" (click)="start()">Erneut verbinden</button>
        </section>
      </main>
    } @else if (mode() === 'kiosk') {
      <header class="kiosk-header">
        <a class="club-brand" href="/" aria-label="Zur Personenauswahl"
          ><img src="assets/platzpause-logo-v1.png" alt="PlatzPause · SV OG Kaufungen" /></a
        >
        <div class="header-time">
          <strong>{{ date() }}</strong><span>{{ time() }}</span>
        </div>
        <button class="button admin-entry" (click)="openLogin()" [attr.aria-label]="store.mode()==='reports'?'Auswertungen öffnen':'Verwaltung'">
          <app-icon name="lock" /><span>{{
            store.mode() === 'reports' ? 'Auswertungen öffnen' : 'Verwaltung'
          }}</span>
        </button>
      </header>
      <main class="kiosk-main">
        @if (store.mode() === 'reports') {
          <section class="surface empty-state">
            <app-icon name="chart-bar" />
            <h1>Vereinsauswertungen</h1>
            <p>Bitte anmelden, um den freigegebenen Berichtsstand anzusehen.</p>
            <button class="button primary" (click)="openLogin()">Anmelden</button>
          </section>
        } @else {
          <app-kiosk />
        }
      </main>
    } @else {
      @defer (when mode()==='admin') {
        <app-admin
          [readOnly]="store.mode() === 'reports' || store.admin()?.role === 'viewer'"
          [actor]="store.admin()?.displayName || ''"
          (exit)="logout()"
          (logout)="logout()"
        />
      } @loading {
        <main class="kiosk-main">
          <section class="surface empty-state">
            <app-icon name="spinner pi-spin" />
            <h1>Verwaltung wird geladen …</h1>
          </section>
        </main>
      } @error {
        <main class="kiosk-main">
          <section class="surface empty-state" role="alert">
            <h1>Verwaltung konnte nicht geladen werden</h1>
            <a class="button primary" href="/">Erneut laden</a>
          </section>
        </main>
      }
    }
    <p-dialog
      header="Verwaltung öffnen"
      [visible]="loginVisible"
      (visibleChange)="!$event && closeLogin()"
      [modal]="true"
      [style]="{ width: '480px' }"
      [breakpoints]="{ '600px': '94vw' }"
      [draggable]="false"
      ><div class="login-logo"><img src="assets/platzpause-logo-v1.png" alt="PlatzPause · SV OG Kaufungen" /></div>
      <p>Mit deinem persönlichen Verwaltungskonto anmelden.</p>
      <form (ngSubmit)="login()">
        <label for="username">Benutzername</label
        ><input
          class="field"
          id="username"
          name="username"
          [(ngModel)]="username"
          autocomplete="username"
          [disabled]="loginBusy"
        /><label for="password">Passwort</label
        ><input
          class="field"
          id="password"
          name="password"
          type="password"
          [(ngModel)]="password"
          autocomplete="current-password"
          [disabled]="loginBusy"
        />
        @if (loginError) {
          <p class="error" role="alert">{{ loginError }}</p>
        }
        <div class="dialog-actions">
          <button type="button" class="button outline" (click)="closeLogin()">Abbrechen</button
          ><button type="submit" class="button primary" [disabled]="loginBusy">
            {{ loginBusy ? 'Wird geprüft …' : 'Anmelden' }} <app-icon name="arrow-right" />
          </button>
        </div></form
    ></p-dialog>
  `,
})
export class AppComponent implements OnDestroy {
  store = inject(AppStore);
  mode = signal<'kiosk' | 'admin'>('kiosk');
  loginVisible = false;
  loginBusy = false;
  username = '';
  password = '';
  loginError = '';
  now = signal(new Date());
  private interval = setInterval(
    /**
     * Aktualisiert die Uhr für die Berliner Datums- und Zeitanzeige.
     */
    () => this.now.set(new Date()),
    1000,
  );
  /**
   * Initialisiert die zur Rolle und Sitzung passende Anzeige und beobachtet deren Änderungen.
   */
  /** Lädt die Sitzung auch nach einem fehlgeschlagenen Erstabruf. */
  async start() {
    await this.store.bootstrap();
    if (this.store.admin()) this.mode.set('admin');
  }

  /** Lädt die Sitzung und beobachtet ihre Gültigkeit. */
  constructor() {
    void this.start();
    effect(
      /**
       * Kehrt nach Verlust der Verwaltungssitzung zur Selbstbedienung zurück.
       */
      () => {
        if (!this.store.admin()) this.mode.set('kiosk');
      },
    );
  }
  /**
   * Formatiert ein Datum für die deutsche Anzeige in Europe/Berlin.
   * @returns Aktuelles deutsches Datum mit Wochentag in Europe/Berlin.
   */
  date() {
    return this.now().toLocaleDateString('de-DE', {
      timeZone: 'Europe/Berlin',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
  /**
   * Formatiert die aktuelle Berliner Uhrzeit für die Kopfzeile.
   * @returns Uhrzeit mit Stunden und Minuten.
   */
  time() {
    return this.now().toLocaleTimeString('de-DE', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  /**
   * Öffnet den Verwaltungslogin mit geleertem Passwort und Fehlertext.
   */
  openLogin() {
    this.loginError = '';
    this.password = '';
    this.loginVisible = true;
  }
  /**
   * Schließt einen nicht laufenden Verwaltungslogin und entfernt das Passwort.
   */
  closeLogin() {
    if (this.loginBusy) return;
    this.loginVisible = false;
    this.password = '';
  }
  /**
   * Meldet das Verwaltungskonto an und übernimmt den serverseitig freigegebenen Zustand.
   * @remarks Verwendet die lokale API; Passwörter werden nicht persistiert.
   */
  async login() {
    if (this.loginBusy) return;
    this.loginBusy = true;
    this.loginError = '';
    try {
      await this.store.login(this.username.trim(), this.password);
      this.mode.set('admin');
      this.loginVisible = false;
    } catch (error) {
      this.loginError = (error as Error).message;
    } finally {
      this.password = '';
      this.loginBusy = false;
    }
  }
  /**
   * Beendet den Verwaltungszugang und hält den Bildschirm bis zur Serverbestätigung gesperrt.
   * @remarks Der Store merkt ausstehende Abmeldungen auch über einen Reload hinweg; die Wurzelkomponente zeigt Verbindungsfehler an.
   */
  async logout() {
    this.mode.set('kiosk');
    this.password = '';
    await this.store.logout().catch(
      /**
       * Zeigt eine noch nicht bestätigte Abmeldung als Verbindungsfehler an.
       */
      () =>
        this.store.connectionError.set(
          'Bitte Verbindung wiederherstellen und die Abmeldung erneut prüfen.',
        ),
    );
  }
  /**
   * Beendet die zur Komponente beziehungsweise zum Dienst gehörenden Timer und Aufräumarbeiten.
   */
  ngOnDestroy() {
    clearInterval(this.interval);
  }
}
