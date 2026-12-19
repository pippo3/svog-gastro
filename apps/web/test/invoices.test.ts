import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppStore } from '../src/app/app-store.service.js';
/** Prüft die servergesteuerte Testkennzeichnung und entfernt den Store-Timer zuverlässig. */
test('bootstrap exposes test environment only when server explicitly enables it', /** Prüft die explizite Serverfreigabe. */ async () => {
  const original=globalThis.fetch;
  const store=new AppStore();
  try {
    globalThis.fetch=/** Simuliert eine Bootstrapantwort. @returns HTTP-Antwort. */ async()=>new Response(JSON.stringify({state:{people:[],articles:[],bookings:[],payments:[]},admin:null,mode:'local',testEnvironment:true}));
    await store.bootstrap();
    assert.equal(store.testEnvironment(),true);
    globalThis.fetch=/** Simuliert eine Bootstrapantwort. @returns HTTP-Antwort. */ async()=>new Response(JSON.stringify({state:{people:[],articles:[],bookings:[],payments:[]},admin:null,mode:'local'}));
    await store.bootstrap();
    assert.equal(store.testEnvironment(),false);
  } finally {globalThis.fetch=original;store.ngOnDestroy();}
});
