import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { ApiError, AppStore } from './app-store.service';
/** Vermittelt den persönlichen PIN-Zugang und zeigt serverseitige Sperr- und Ablaufzeiten an. */
@Injectable({ providedIn: 'root' })
export class AccountAccessService implements OnDestroy {
  private store = inject(AppStore);
  readonly ready = signal(true);
  private now = signal(Date.now());
  private attempts = signal<Record<string, number>>({});
  private timer = setInterval(
    /**
     * Aktualisiert die Sperrzeitanzeige und sperrt eine abgelaufene persönliche Sitzung.
     */
    () => {
      this.now.set(Date.now());
      if (this.store.accountPerson() && this.store.accountExpires() <= Date.now()) this.lock();
    },
    1000,
  );
  /**
   * Beendet die zur Komponente beziehungsweise zum Dienst gehörenden Timer und Aufräumarbeiten.
   */
  ngOnDestroy() {
    clearInterval(this.timer);
  }
  /**
   * Erhält die asynchrone Vorbereitungsschnittstelle für den bereits serverseitig bereitgestellten PIN-Zugang.
   */
  async prepared() {}
  /**
   * Ermittelt die verbleibende angezeigte Wartezeit nach einer serverseitigen PIN-Sperre.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   * @returns Aufgerundete, nicht negative Anzahl Sekunden.
   */
  blockedSeconds(id: string) {
    return Math.max(0, Math.ceil(((this.attempts()[id] || 0) - this.now()) / 1000));
  }
  /**
   * Prüft die öffentliche PIN-Statusanzeige einer Person.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   * @returns Falsch nur bei ausdrücklich fehlendem PIN; die Freigabe prüft weiterhin der Server.
   */
  hasPin(id: string) {
    return (
      this.store.state().people.find(
        /**
         * Prüft die Übereinstimmung mit der gesuchten Kennung.
         * @param p - Person, Zahlung oder zahlende Person des aktuellen Verarbeitungsschritts; Beträge in Cent.
         * @returns Wahr bei identischer Kennung.
         */
        (p) => p.id === id,
      )?.hasPin !== false
    );
  }
  /**
   * Lässt den Server den persönlichen PIN prüfen und übernimmt eine gültige Kontositzung.
   * @remarks Die angezeigte Sperrfrist stammt aus der API; sie ersetzt keine serverseitige Prüfung.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   * @param pin - Persönlicher PIN mit genau vier Ziffern; ausschließlich vom Server zu prüfen.
   * @returns Wahr bei gültigem Zugang, falsch bei falschem PIN oder aktiver Sperre.
   * @throws ApiError Bei Verbindungsfehlern oder anderen Fehlern außerhalb von 401 und 429.
   */
  async verify(id: string, pin: string): Promise<boolean> {
    try {
      await this.store.openAccount(id, pin);
      this.attempts.update(
        /**
         * Entfernt nach gültigem PIN die bisher angezeigte Sperrfrist.
         * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
         * @returns Aktualisierte lokale Sperrfristen ohne Sperre dieser Person.
         */
        (a) => ({ ...a, [id]: 0 }),
      );
      return true;
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.retryAfter)
          this.attempts.update(
            /**
             * Übernimmt die vom Server angeordnete Sperrfrist für die PIN-Anzeige.
             * @param a - Artikel beziehungsweise erster Vergleichseintrag mit historischen Mengen und Centbeträgen.
             * @returns Aktualisierte Sperrfristen als Zeitpunkte in Millisekunden.
             */
            (a) => ({ ...a, [id]: Date.now() + error.retryAfter * 1000 }),
          );
        if (error.status === 401 || error.status === 429) return false;
      }
      throw error;
    }
  }
  /**
   * Erhält den bisherigen Freigabeaufruf; die tatsächliche Freigabe wurde bereits vom Server übernommen.
   * @remarks Dieser Kompatibilitätsaufruf ändert keine Berechtigungen.
   * @param _id - Personenkennung des bisherigen Aufrufvertrags; die Sitzung ist bereits serverseitig bestätigt.
   */
  unlock(_id: string) {}
  /**
   * Prüft, ob die aktuelle persönliche Sitzung zur Person gehört und noch gültig ist.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   * @returns Wahr bei passender, noch nicht abgelaufener Kontositzung.
   */
  canView(id: string) {
    return this.store.accountPerson() === id && this.store.accountExpires() > this.now();
  }
  /**
   * Verwirft persönliche Kontodaten und stößt die serverseitige Abmeldung an.
   * @remarks Die Bildschirmsperre erfolgt sofort, auch wenn die Abmeldung keine Verbindung findet.
   */
  lock() {
    void this.store.lockAccount();
  }
  /**
   * Ändert den PIN über die geschützte API und öffnet die Sitzung anschließend mit dem neuen PIN.
   * @remarks Der Server prüft den bisherigen PIN und invalidiert bestehende persönliche Sitzungen.
   * @param id - Stabile Kennung der betroffenen Person, des Artikels oder des Navigationsziels.
   * @param oldPin - Bisheriger vierstelliger PIN zur erneuten serverseitigen Prüfung.
   * @param newPin - Neuer persönlicher PIN mit genau vier Ziffern.
   * @throws Error Bei abgelaufenem Zugang; ApiError bei abgelehnter Änderung oder fehlgeschlagener Neuanmeldung.
   */
  async changePin(id: string, oldPin: string, newPin: string) {
    if (!this.canView(id)) throw Error('Bitte das Konto erneut mit deinem PIN öffnen.');
    await this.store.request('/account/pin', 'POST', { oldPin, newPin }, undefined, 'account');
    this.store.forgetAccount();
    await this.store.openAccount(id, newPin);
  }
}
