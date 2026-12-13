import {test,expect,request as requestFactory,type Page,type Route} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const username='vorstand-e2e',password='Nur-fuer-E2E-Tests-2026!';
async function setup(){
 const api=await requestFactory.newContext({baseURL:'http://127.0.0.1:4180'});
 const response=await api.post('/api/v1/auth/login',{headers:{'X-SVOG-Request':'1'},data:{username,password}});expect(response.ok()).toBeTruthy();
 const csrf=(await response.json()).csrfToken,suffix=randomUUID().slice(0,8);
 const post=async(path:string,data:unknown)=>{const r=await api.post('/api/v1'+path,{headers:{'X-SVOG-Request':'1','X-CSRF-Token':csrf,'Idempotency-Key':randomUUID()},data});expect(r.ok(),await r.text()).toBeTruthy();return r.json();};
 const person=(await post('/people',{first:'Ada',last:'Test-'+suffix,kind:'member',memberNumber:String(Date.now())+'0007'})).result;
 const article=(await post('/articles',{name:'Cola '+suffix,size:'0,33 l',category:'Alkoholfrei',price:150})).result;
 return {api,csrf,person,article,post};
}
async function login(page:Page){await page.getByRole('button',{name:'Verwaltung',exact:true}).click();await page.getByLabel('Benutzername',{exact:true}).fill(username);await page.getByLabel('Passwort',{exact:true}).fill(password);await page.getByRole('button',{name:'Anmelden',exact:true}).click();await expect(page.locator('.admin-heading h1')).toHaveText('Dashboard');}
async function nav(page:Page,name:string){await page.locator('.admin-sidebar nav').getByRole('button',{name,exact:true}).click();}
async function fetchRoute(route:Route){const url=new URL(route.request().url());return route.fetch({url:'http://127.0.0.1:4180'+url.pathname+url.search,headers:{...route.request().headers(),host:url.host}});}
async function choose(page:Page,id:string){await page.locator(`[data-person="${id}"]`).click();}
async function pin(page:Page,value:string){await page.getByLabel('Dein vierstelliger PIN',{exact:true}).fill(value);await page.getByRole('dialog',{name:'Konto mit PIN öffnen',exact:true}).getByRole('button',{name:'Konto öffnen',exact:true}).click();}

test('ordinary HTTP: booking, PIN account, cash/bank receipt and tablet layout',async({page},info)=>{
 const f=await setup();try{
 await page.goto('/');expect(await page.evaluate(()=>window.isSecureContext)).toBe(false);
 const bootstrap=await page.evaluate(async()=>{const r=await fetch('/api/v1/bootstrap');return r.json();});expect(bootstrap.state.bookings).toEqual([]);expect(JSON.stringify(bootstrap)).not.toContain(f.person.memberNumber);
 await choose(page,f.person.id);await page.locator(`[data-article="${f.article.id}"]`).click();await page.locator(`[data-article="${f.article.id}"]`).click();await page.getByTestId('book-now').click();await expect(page.locator('.success-screen')).toBeVisible();await page.getByRole('button',{name:'Fertig',exact:true}).click();
 await page.getByTestId('public-account-mode').click();await choose(page,f.person.id);await pin(page,'0000');await expect(page.getByRole('dialog')).toContainText('Der PIN stimmt nicht');await pin(page,'0007');await expect(page.locator('.public-account')).toBeVisible();await expect(page.locator('.public-account-metrics article>strong').last()).toHaveText('3,00 €');
 await page.locator('.public-account-footer .button').click();await login(page);await nav(page,'Mitgliederkonten');await page.getByLabel('Konto suchen',{exact:true}).fill(f.person.last);
 for(const [method,amount,label,confirm]of [['bank','1.00','Eingegangene Überweisung in Euro','Überweisung eingegangen · bestätigen'],['cash','2.00','Erhaltenes Bargeld in Euro','Bargeld erhalten · bestätigen']]){
  await page.getByRole('button',{name:'Zahlung erfassen',exact:true}).click();await page.getByLabel('Zahlungsart',{exact:true}).selectOption(method);await page.getByLabel(label,{exact:true}).fill(amount);await page.getByRole('button',{name:confirm,exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 }
 await nav(page,'Monatsbeleg');await expect(page.locator('.receipt-cash>strong')).toHaveText('2,00 €');await expect(page.locator('.receipt-bank .surface-heading>strong')).toHaveText('1,00 €');
 const downloading=page.waitForEvent('download');await page.getByTestId('receipt-export').click();const file=await downloading;const filename=info.outputPath('Einnahmenbeleg.pdf');await file.saveAs(filename);expect((await readFile(filename)).subarray(0,5).toString()).toBe('%PDF-');
 for(const [width,height]of [[1280,800],[1024,768],[800,1280],[390,844]]){await page.setViewportSize({width,height});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath(`receipt-${width}.png`)});}
 await page.getByRole('button',{name:'Abmelden',exact:true}).click();await expect(page.getByRole('heading',{name:'Wer bist du?',exact:true})).toBeVisible();
 const after=await page.evaluate(async()=>{const r=await fetch('/api/v1/bootstrap');return r.json();});expect(after.admin).toBeNull();expect(after.state.payments).toEqual([]);
 }finally{await f.api.dispose();}
});

test('lost booking response retries same transaction after a price refresh',async({page})=>{
 const f=await setup();try{
 const keys:string[]=[];let first=true;
 await page.route('**/api/v1/bookings',async route=>{keys.push(route.request().headers()['idempotency-key']);const response=await fetchRoute(route);if(first){first=false;await route.abort('failed');}else await route.fulfill({response});});
 await page.goto('/');await choose(page,f.person.id);await page.locator(`[data-article="${f.article.id}"]`).click();await page.getByTestId('book-now').click();await expect(page.getByTestId('book-now')).toContainText('Status erneut prüfen');
 const updated=await f.api.patch('/api/v1/articles/'+f.article.id,{headers:{'X-SVOG-Request':'1','X-CSRF-Token':f.csrf},data:{name:f.article.name,size:f.article.size,category:f.article.category,price:200,active:true,art:'water'}});expect(updated.ok()).toBeTruthy();
 // The public poll refreshes prices while the unconfirmed request must keep its original payload.
 await page.clock.install();await page.clock.fastForward(31000);
 await page.getByTestId('book-now').click();await expect(page.locator('.success-screen')).toBeVisible();expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);
 const state=(await (await f.api.get('/api/v1/admin/state')).json()).state;const bookings=state.bookings.filter((b:any)=>b.personId===f.person.id);expect(bookings).toHaveLength(1);expect(bookings[0].lines[0].price).toBe(150);
 }finally{await f.api.dispose();}
});

for(const origin of ['selection','order'])test('late PIN response after cancelling '+origin+' is discarded and its grant revoked',async({page})=>{
 const f=await setup();let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);let intercepted!:()=>void;const started=new Promise<void>(resolve=>intercepted=resolve);
 try{
 await page.route('**/api/v1/account/login',async route=>{const response=await fetchRoute(route);intercepted();await gate;await route.fulfill({response});});
 await page.goto('/');if(origin==='selection')await page.getByTestId('public-account-mode').click();await choose(page,f.person.id);if(origin==='order')await page.getByRole('button',{name:'Mein Konto',exact:true}).click();await pin(page,'0007');await started;await page.getByRole('dialog').getByRole('button',{name:'Abbrechen',exact:true}).click();release();
 await expect(page.locator('.public-account')).toHaveCount(0);
 await expect.poll(async()=>page.evaluate(async()=>{const r=await fetch('/api/v1/account/state');return r.status;})).toBe(401);
 }finally{release();await f.api.dispose();}
});

test('failed admin logout locks the screen until server confirmation',async({page})=>{
 await page.goto('/');await login(page);await page.route('**/api/v1/auth/logout',route=>route.abort('failed'));await page.getByRole('button',{name:'Abmelden',exact:true}).click();await expect(page.getByRole('heading',{name:'Abmeldung noch nicht bestätigt',exact:true})).toBeVisible();await expect(page.locator('.admin-shell')).toHaveCount(0);
 await page.reload();await expect(page.getByRole('heading',{name:'Abmeldung noch nicht bestätigt',exact:true})).toBeVisible();await page.unroute('**/api/v1/auth/logout');await page.getByRole('button',{name:'Abmeldung erneut prüfen',exact:true}).click();await expect(page.getByRole('heading',{name:'Wer bist du?',exact:true})).toBeVisible();
});

test('guest self-registration and personal PIN change need no administration',async({page})=>{
 const surname='Gast-'+randomUUID().slice(0,8);
 await page.goto('/');await page.getByTestId('new-guest').click();await page.getByLabel('Vorname',{exact:true}).fill('Testgast');await page.getByLabel('Nachname',{exact:true}).fill(surname);await page.getByLabel('Persönlicher PIN',{exact:true}).fill('0426');await page.getByLabel('PIN wiederholen',{exact:true}).fill('0426');await page.getByRole('button',{name:'Gast anlegen',exact:true}).click();
 await page.getByRole('button',{name:'Mein Konto',exact:true}).click();await pin(page,'0426');await expect(page.locator('.public-account')).toBeVisible();await page.getByRole('button',{name:'PIN ändern',exact:true}).click();await page.getByLabel('Bisheriger PIN',{exact:true}).fill('0426');await page.getByLabel('Neuer PIN',{exact:true}).fill('0726');await page.getByLabel('Neuen PIN wiederholen',{exact:true}).fill('0726');await page.getByRole('button',{name:'PIN speichern',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.public-account')).toBeVisible();await page.locator('.public-account-footer .button').click();
 await page.getByTestId('public-account-mode').click();await page.getByRole('button').filter({hasText:surname}).click();await pin(page,'0426');await expect(page.getByRole('dialog')).toContainText('Der PIN stimmt nicht');await pin(page,'0726');await expect(page.locator('.public-account')).toBeVisible();await expect(page.locator('.public-account-metrics article>strong').last()).toHaveText('0,00 €');
});
