import { Component, OnDestroy, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { KioskComponent } from './kiosk';
import { AdminComponent } from './admin';
import { IconComponent } from './ui';
import { AppStore } from './app-store.service';
@Component({selector:'app-root',standalone:true,imports:[KioskComponent,AdminComponent,IconComponent,FormsModule,DialogModule],template:`
@if(store.connectionError()){<div class="storage-warning" role="alert">{{store.connectionError()}} <button class="button outline small" (click)="store.bootstrap()">Erneut verbinden</button></div>}
@if(store.logoutPending()){<main class="kiosk-main"><section class="surface empty-state"><app-icon name="lock"/><h1>Abmeldung noch nicht bestätigt</h1><p>Die Verbindung muss wiederhergestellt werden, damit die Sitzung auf dem Server beendet werden kann.</p><button class="button primary" (click)="logout()">Abmeldung erneut prüfen</button></section></main>}@else if(store.loading()){
  <main class="kiosk-main"><section class="surface empty-state"><app-icon name="spinner pi-spin"/><h1>Vereinsserver wird geladen …</h1></section></main>
}@else if(mode()==='kiosk'){
<header class="kiosk-header"><a class="club-brand" href="/" aria-label="Zur Personenauswahl"><img src="assets/vereinslogo.png" alt="Vereinswappen SV OG Kaufungen 1951 e.V."><span><strong>SV OG Kaufungen</strong><small>Getränke & Speisen</small></span></a><div class="header-time"><strong>{{date()}}</strong><span>{{time()}}</span></div><button class="button admin-entry" (click)="openLogin()"><app-icon name="lock"/><span>{{store.mode()==='reports'?'Auswertungen öffnen':'Verwaltung'}}</span></button></header>
<main class="kiosk-main">@if(store.mode()==='reports'){<section class="surface empty-state"><app-icon name="chart-bar"/><h1>Vereinsauswertungen</h1><p>Bitte anmelden, um den freigegebenen Berichtsstand anzusehen.</p><button class="button primary" (click)="openLogin()">Anmelden</button></section>}@else{<app-kiosk/>}</main>
} @else {<app-admin [readOnly]="store.mode()==='reports'||store.admin()?.role==='viewer'" [actor]="store.admin()?.displayName||''" (exit)="logout()" (logout)="logout()"/>}
<p-dialog header="Verwaltung öffnen" [visible]="loginVisible" (visibleChange)="!$event && closeLogin()" [modal]="true" [style]="{width:'480px'}" [breakpoints]="{'600px':'94vw'}" [draggable]="false"><div class="login-logo"><img src="assets/vereinslogo.png" alt="Vereinslogo"></div><p>Mit deinem persönlichen Verwaltungskonto anmelden.</p><form (ngSubmit)="login()"><label for="username">Benutzername</label><input class="field" id="username" name="username" [(ngModel)]="username" autocomplete="username" [disabled]="loginBusy"><label for="password">Passwort</label><input class="field" id="password" name="password" type="password" [(ngModel)]="password" autocomplete="current-password" [disabled]="loginBusy">@if(loginError){<p class="error" role="alert">{{loginError}}</p>}<div class="dialog-actions"><button type="button" class="button outline" (click)="closeLogin()">Abbrechen</button><button type="submit" class="button primary" [disabled]="loginBusy">{{loginBusy?'Wird geprüft …':'Anmelden'}} <app-icon name="arrow-right"/></button></div></form></p-dialog>
`})
export class AppComponent implements OnDestroy {
 store=inject(AppStore);mode=signal<'kiosk'|'admin'>('kiosk');loginVisible=false;loginBusy=false;username='';password='';loginError='';now=signal(new Date());private interval=setInterval(()=>this.now.set(new Date()),1000);
 constructor(){void this.store.bootstrap().then(()=>{if(this.store.admin())this.mode.set('admin');});effect(()=>{if(!this.store.admin())this.mode.set('kiosk');});}
 date(){return this.now().toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',weekday:'long',day:'numeric',month:'long',year:'numeric'});}
 time(){return this.now().toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'});}
 openLogin(){this.loginError='';this.password='';this.loginVisible=true;}
 closeLogin(){if(this.loginBusy)return;this.loginVisible=false;this.password='';}
 async login(){if(this.loginBusy)return;this.loginBusy=true;this.loginError='';try{await this.store.login(this.username.trim(),this.password);this.mode.set('admin');this.loginVisible=false;}catch(error){this.loginError=(error as Error).message;}finally{this.password='';this.loginBusy=false;}}
 async logout(){this.mode.set('kiosk');this.password='';await this.store.logout().catch(()=>this.store.connectionError.set('Bitte Verbindung wiederherstellen und die Abmeldung erneut prüfen.'));}
 ngOnDestroy(){clearInterval(this.interval);}
}
