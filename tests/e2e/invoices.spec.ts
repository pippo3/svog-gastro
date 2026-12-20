import {test,expect,request} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
test('invoice UI issues immutable PDF and bank partial receipt settles only real money',async({page},info)=>{
 const api=await request.newContext({baseURL:'http://127.0.0.1:4180'});
 try{
 const login=await api.post('/api/v1/auth/login',{headers:{'X-SVOG-Request':'1'},data:{username:'vorstand-e2e',password:'Nur-fuer-E2E-Tests-2026!'}});
 const csrf=(await login.json()).csrfToken,headers={'X-SVOG-Request':'1','X-CSRF-Token':csrf};
 const post=async(path:string,data:unknown)=>{const r=await api.post('/api/v1'+path,{headers:{...headers,'Idempotency-Key':randomUUID()},data});expect(r.ok(),await r.text()).toBeTruthy();return r.json();};
 const suffix=randomUUID().slice(0,8),person=(await post('/people',{first:'Invoice',last:'Synthetic-'+suffix,kind:'guest',pin:'0426'})).result;
 const article=(await post('/articles',{name:'Wasser '+suffix,size:'0,3 l',category:'Getraenk',price:150})).result;
 await post('/bookings',{personId:person.id,items:[{articleId:article.id,quantity:2}],expectedPrices:{[article.id]:150}});
 await page.goto('/');await page.getByRole('button',{name:'Verwaltung',exact:true}).click();
 await page.getByLabel('Benutzername',{exact:true}).fill('vorstand-e2e');await page.getByLabel('Passwort',{exact:true}).fill('Nur-fuer-E2E-Tests-2026!');await page.getByRole('button',{name:'Anmelden',exact:true}).click();
 await page.locator('.admin-sidebar nav').getByRole('button',{name:'Rechnungen',exact:true}).click();
 await page.getByLabel('Person',{exact:true}).selectOption(person.id);
 await page.getByLabel('Straße und Hausnummer').fill('Private Syntheticstraße 1');await page.getByLabel('Postleitzahl',{exact:true}).fill('00000');await page.getByLabel('Ort',{exact:true}).fill('Teststadt');
 await page.getByRole('button',{name:'Adresse speichern',exact:true}).click();await expect(page.getByRole('status')).toContainText('gespeichert');
 await page.getByRole('button',{name:'Rechnung prüfen',exact:true}).click();await expect(page.getByRole('heading',{name:/Vorschau/})).toBeVisible();
 for(const [width,height] of [[1280,800],[800,1280],[390,844]]){await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('invoice-preview-'+width+'.png'),fullPage:true});}
 await page.setViewportSize({width:1280,height:800});
 await page.getByRole('button',{name:/Verbindlich ausstellen/}).click();await expect(page.getByRole('status')).toContainText('kein Zahlungseingang');
 const invoices=await (await api.get('/api/v1/admin/invoices?personId='+person.id)).json(),invoice=invoices.invoices[0];expect(invoice.total).toBe(300);expect(invoice.open).toBe(300);
 const downloading=page.waitForEvent('download');await page.getByRole('link',{name:'Original-PDF herunterladen'}).click();const download=await downloading,path=info.outputPath('original.pdf');await download.saveAs(path);const original=await readFile(path);expect(original.subarray(0,5).toString()).toBe('%PDF-');
 const pdfPath='/api/v1/admin/invoices/'+invoice.id+'/pdf';expect(await (await api.get(pdfPath)).body()).toEqual(original);
 const anonymous=await request.newContext({baseURL:'http://127.0.0.1:4180'});try{expect((await anonymous.get(pdfPath)).status()).toBe(401);expect(JSON.stringify(await (await anonymous.get('/api/v1/bootstrap')).json())).not.toContain('Private Syntheticstraße');}finally{await anonymous.dispose();}
 await post('/payments',{personId:person.id,invoiceId:invoice.id,amount:100,method:'bank',receivedOn:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date())});
 expect((await (await api.get('/api/v1/admin/invoices/'+invoice.id)).json()).open).toBe(200);expect(await (await api.get(pdfPath)).body()).toEqual(original);
 await page.getByLabel('Person',{exact:true}).selectOption('');await page.getByLabel('Person',{exact:true}).selectOption(person.id);await expect(page.locator('app-invoices')).toContainText('Teilbezahlt');
 for(const [width,height] of [[1280,800],[800,1280],[390,844]]){await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('invoice-'+width+'.png')});}
 }finally{await api.dispose();}
});