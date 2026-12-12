import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { KioskComponent } from './kiosk';
import { AdminComponent } from './admin';
import { IconComponent } from './ui';
import { MockService } from './mock.service';
@Component({selector:'app-root',standalone:true,imports:[KioskComponent,AdminComponent,IconComponent,FormsModule,DialogModule],template:`
@if(mode()==='kiosk'){
<header class="kiosk-header"><a class="club-brand" href="/" aria-label="Zur Personenauswahl"><img src="assets/vereinslogo.png" alt="Vereinswappen SV OG Kaufungen 1951 e.V."><span><strong>SV OG Kaufungen</strong><small>Getränke & Speisen</small></span></a><div class="header-time"><strong>{{date()}}</strong><span>{{time()}}</span></div><button class="button admin-entry" (click)="loginVisible=true"><app-icon name="lock"/><span>Verwaltung</span></button></header>
<main class="kiosk-main"><app-kiosk/></main><div class="demo-indicator">Interaktiver Entwurf · Fiktive Demo-Daten</div>
} @else {<app-admin [readOnly]="mode()==='online'" [actor]="actor()" (exit)="mode.set('kiosk')" (online)="mode.set('online')" (logout)="logout()"/>}
@if(store.storageWarning()){<div class="storage-warning" role="alert">{{store.storageWarning()}}</div>}
<p-dialog header="Verwaltung öffnen" [(visible)]="loginVisible" [modal]="true" [style]="{width:'480px'}" [breakpoints]="{'600px':'94vw'}" [draggable]="false"><div class="login-logo"><img src="assets/vereinslogo.png" alt="Vereinslogo"></div><p>Für Kassierer und Vorstand. Die Anmeldung wird in diesem Entwurf nur simuliert.</p><form (ngSubmit)="login()"><label for="username">Benutzername</label><input class="field" id="username" name="username" [(ngModel)]="username" autocomplete="username"><label for="password">Passwort</label><input class="field" id="password" name="password" type="password" [(ngModel)]="password" autocomplete="current-password">@if(loginError){<p class="error" role="alert">{{loginError}}</p>}<div class="demo-credentials"><app-icon name="info-circle"/> Demo: <b>kasse / verein1951</b><br>Alternativ: vorstand / verein1951</div><div class="dialog-actions"><button type="button" class="button outline" (click)="loginVisible=false">Abbrechen</button><button type="submit" class="button primary">Anmelden <app-icon name="arrow-right"/></button></div></form></p-dialog>
`})
export class AppComponent implements OnDestroy {
 store=inject(MockService); mode=signal<'kiosk'|'admin'|'online'>('kiosk');actor=signal('Demo-Kassiererin');loginVisible=false;username='kasse';password='';loginError=''; now=signal(new Date());private interval=setInterval(()=>this.now.set(new Date()),1000);
 date(){return this.now().toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long',year:'numeric'});}
 time(){return this.now().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});}
 login(){if(!['kasse','vorstand'].includes(this.username.trim().toLowerCase())||this.password!=='verein1951'){this.loginError='Bitte die angegebenen Demo-Zugangsdaten verwenden.';return;}this.actor.set(this.username.trim().toLowerCase()==='kasse'?'Demo-Kassiererin':'Demo-Vorstand');this.mode.set('admin');this.loginVisible=false;this.password='';this.loginError='';}
 logout(){this.mode.set('kiosk');this.password='';}
 ngOnDestroy(){clearInterval(this.interval);}
}
