import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApplication, createAdmin } from '../src/app.js';
const password = 'a-long-test-password';
function fixture() { const dir = mkdtempSync(join(tmpdir(), 'svog-api-')), filename = join(dir, 'test.db'); let instance = createApplication({ database: filename }); createAdmin(instance.database, { username: 'board', displayName: 'Vorstand', role: 'board', password }); return { get instance() { return instance; }, restart() { instance.close(); instance = createApplication({ database: filename }); }, close() { instance.close(); rmSync(dir, { recursive: true, force: true }); } }; }
const headers = { 'X-SVOG-Request': '1' }, key = () => crypto.randomUUID();
function post(agent: any, path: string, body: any, csrf?: string, requestId?: string) { let call = agent.post('/api/v1' + path).set(headers).send(body); if (csrf)
    call = call.set('X-CSRF-Token', csrf); if (requestId)
    call = call.set('Idempotency-Key', requestId); return call; }
async function login(f: ReturnType<typeof fixture>) { const agent = request.agent(f.instance.app), response = await post(agent, '/auth/login', { username: 'board', password }); assert.equal(response.status, 200); return { agent, csrf: response.body.csrfToken }; }
async function setup(f: ReturnType<typeof fixture>) { const auth = await login(f); const person = await post(auth.agent, '/people', { first: 'Ada', last: 'Test', kind: 'member', memberNumber: '12345678' }, auth.csrf); assert.equal(person.status, 200); const article = await post(auth.agent, '/articles', { name: 'Wasser', size: '0,5 l', category: 'Getraenk', price: 150 }, auth.csrf); assert.equal(article.status, 200); return { ...auth, person: person.body.result, article: article.body.result }; }
function book(f: ReturnType<typeof fixture>, person: any, article: any, quantity = 2, requestId = key()) { return post(request(f.instance.app), '/bookings', { personId: person.id, items: [{ articleId: article.id, quantity }], expectedPrices: { [article.id]: article.price } }, undefined, requestId); }
const count = (f: ReturnType<typeof fixture>, table: string) => (f.instance.database.prepare('SELECT count(*) n FROM ' + table).get() as any).n;
test('public data minimization, access separation, forged inputs and CSRF', async () => {
    const f = fixture();
    try {
        const { agent, csrf, person, article } = await setup(f);
        await book(f, person, article);
        const r = await request(f.instance.app).get('/api/v1/bootstrap');
        assert.equal(r.body.state.bookings.length, 0);
        assert.equal(r.body.state.people[0].memberNumber, undefined);
        assert.equal(r.body.state.people[0].hasPin, true);
        assert.doesNotMatch(JSON.stringify(r.body), /password|pin_hash|pinHash|12345678/);
        for (const path of ['/admin/state', '/admin/users', '/admin/audit', '/reports/monthly?month=2026-12', '/account/state'])
            assert.equal((await request(f.instance.app).get('/api/v1' + path)).status, 401);
        assert.equal((await post(agent, '/articles', { name: 'x', size: '', category: 'x', price: 1 })).status, 403);
        assert.equal((await post(agent, '/articles', { name: 'x', size: '', category: 'x', price: 1 }, csrf).set('Origin', 'https://evil.example')).status, 403);
        assert.equal((await post(request(f.instance.app), '/bookings', { personId: person.id, items: [{ articleId: article.id, quantity: 1 }], price: 1 }, undefined, key())).status, 400);
        const member = request.agent(f.instance.app), own = await post(member, '/account/login', { personId: person.id, pin: '5678' });
        assert.equal(own.status, 200);
        assert.equal(own.body.state.bookings.length, 1);
        assert.equal((await member.get('/api/v1/admin/state')).status, 401);
        assert.equal((await agent.get('/api/v1/account/state')).status, 401);
        assert.equal((await post(agent, '/admin/users', { username: 'cashier', displayName: 'Kasse', role: 'cashier', password }, csrf)).status, 200);
        const cash = request.agent(f.instance.app);
        await post(cash, '/auth/login', { username: 'cashier', password });
        assert.equal((await cash.get('/api/v1/admin/users')).status, 403);
    }
    finally {
        f.close();
    }
});
test('integer cents, authoritative prices, correction prices, overpayment and reversal', async () => {
    const f = fixture();
    try {
        const { agent, csrf, person, article } = await setup(f), booked = await book(f, person, article);
        assert.equal(booked.status, 200);
        const booking = booked.body.result;
        assert.equal((await agent.patch('/api/v1/articles/' + article.id).set(headers).set('X-CSRF-Token', csrf).send({ name: article.name, size: article.size, category: article.category, price: 180 })).status, 200);
        assert.equal((await book(f, person, article)).status, 409);
        assert.equal((await post(agent, '/payments', { personId: person.id, amount: 0.1, method: 'cash', receivedOn: '2026-01-02' }, csrf, key())).status, 400);
        const paid = await post(agent, '/payments', { personId: person.id, amount: 200, method: 'bank', receivedOn: '2026-01-02' }, csrf, key());
        assert.equal(paid.status, 200);
        assert.equal((await post(agent, '/payments', { personId: person.id, amount: 101, method: 'cash', receivedOn: '2026-01-02' }, csrf, key())).status, 400);
        assert.equal((await post(agent, '/bookings/' + booking.id + '/correction', { quantities: [1], note: 'Fehler' }, csrf, key())).status, 400);
        assert.equal((await post(agent, '/payments/' + paid.body.result.id + '/reversal', { note: 'Falsch zugeordnet' }, csrf, key())).status, 200);
        const corrected = await post(agent, '/bookings/' + booking.id + '/correction', { quantities: [1], note: 'Fehler' }, csrf, key());
        assert.equal(corrected.status, 200);
        assert.equal(corrected.body.result.lines[0].price, 150);
        assert.equal(corrected.body.state.bookings.find((b: any) => b.id === booking.id).status, 'posted');
        assert.equal(corrected.body.state.payments.length, 0);
        assert.equal(count(f, 'payments'), 1);
        assert.equal(count(f, 'reversals'), 1);
    }
    finally {
        f.close();
    }
});
test('idempotency survives restart and conflicts cannot mutate; audit failure rolls back', async () => {
    const f = fixture();
    try {
        const { person, article } = await setup(f), requestId = key(), first = await book(f, person, article, 2, requestId);
        assert.equal(first.status, 200);
        f.restart();
        assert.deepEqual((await book(f, person, article, 2, requestId)).body, first.body);
        assert.equal((await book(f, person, article, 3, requestId)).status, 409);
        assert.equal(count(f, 'bookings'), 1);
        f.instance.database.exec("CREATE TRIGGER reject_audit BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'test rollback'); END");
        assert.notEqual((await book(f, person, article)).status, 200);
        assert.equal(count(f, 'bookings'), 1);
        assert.equal(count(f, 'booking_lines'), 1);
    }
    finally {
        f.close();
    }
});
test('personal scope, persistent PIN lock, PIN update and admin session invalidation', async () => {
    const f = fixture();
    try {
        const { agent, csrf, person, article } = await setup(f), guest = await post(request(f.instance.app), '/guests', { first: 'Other', last: 'Person', pin: '4321' }, undefined, key());
        await book(f, person, article);
        await book(f, guest.body.result, article);
        const one = request.agent(f.instance.app), two = request.agent(f.instance.app), a = await post(one, '/account/login', { personId: person.id, pin: '5678' });
        await post(two, '/account/login', { personId: person.id, pin: '5678' });
        assert.equal(a.body.state.bookings.length, 1);
        assert.ok(a.body.state.bookings.every((b: any) => b.personId === person.id));
        assert.equal((await post(one, '/account/pin', { oldPin: '5678', newPin: '9876' }, a.body.csrfToken)).status, 200);
        assert.equal((await one.get('/api/v1/account/state')).status, 401);
        assert.equal((await two.get('/api/v1/account/state')).status, 401);
        const second = await login(f);
        assert.equal((await post(agent, '/auth/password', { oldPassword: password, newPassword: 'another-long-password' }, csrf)).status, 200);
        assert.equal((await second.agent.get('/api/v1/admin/state')).status, 401);
        assert.equal((await agent.get('/api/v1/admin/state')).status, 200);
        for (let i = 0; i < 5; i++)
            assert.equal((await post(request(f.instance.app), '/account/login', { personId: person.id, pin: '0000' })).status, 401);
        f.restart();
        assert.equal((await post(request(f.instance.app), '/account/login', { personId: person.id, pin: '9876' })).status, 429);
        assert.doesNotMatch(JSON.stringify(f.instance.database.prepare('SELECT * FROM audit').all()), /5678|9876|long-password/);
    }
    finally {
        f.close();
    }
});
test('Berlin month boundaries and retrospective bank receipts', async () => {
    const f = fixture();
    try {
        const { agent, csrf, person, article } = await setup(f), a = await book(f, person, article), b = await book(f, person, article);
        f.instance.database.prepare('UPDATE bookings SET date=? WHERE id=?').run('2026-03-31T22:30:00.000Z', a.body.result.id);
        f.instance.database.prepare('UPDATE bookings SET date=? WHERE id=?').run('2026-03-31T21:30:00.000Z', b.body.result.id);
        assert.equal((await post(agent, '/payments', { personId: person.id, amount: 200, method: 'bank', receivedOn: '2026-03-31' }, csrf, key())).status, 200);
        assert.equal((await post(agent, '/payments', { personId: person.id, amount: 100, method: 'cash', receivedOn: '2026-04-01' }, csrf, key())).status, 200);
        const march = await agent.get('/api/v1/reports/monthly?month=2026-03');
        assert.equal(march.body.totalConsumption, 300);
        assert.equal(march.body.totalBank, 200);
        assert.equal(march.body.totalCash, 0);
        const april = await agent.get('/api/v1/reports/monthly?month=2026-04');
        assert.equal(april.body.totalConsumption, 300);
        assert.equal(april.body.totalCash, 100);
        assert.equal(april.body.createdBy, 'Vorstand');
    }
    finally {
        f.close();
    }
});
test('payment retry across restart never duplicates money; future dates and malformed corrections fail', async () => {
    const f = fixture();
    try {
        const { agent, csrf, person, article } = await setup(f);
        const booking = await book(f, person, article), requestId = key(), body = { personId: person.id, amount: 200, method: 'cash', receivedOn: '2026-01-02' };
        const first = await post(agent, '/payments', body, csrf, requestId);
        assert.equal(first.status, 200);
        f.restart();
        const auth = await login(f), again = await post(auth.agent, '/payments', body, auth.csrf, requestId);
        assert.deepEqual(again.body, first.body);
        assert.equal(count(f, 'payments'), 1);
        assert.equal((await post(auth.agent, '/payments', { ...body, amount: 100 }, auth.csrf, requestId)).status, 409);
        assert.equal((await post(auth.agent, '/payments', { ...body, amount: 1, receivedOn: '9999-12-31' }, auth.csrf, key())).status, 400);
        assert.equal((await post(auth.agent, '/bookings/' + booking.body.result.id + '/correction', { quantities: [], note: 'Fehler' }, auth.csrf, key())).status, 400);
    }
    finally {
        f.close();
    }
});
test('member number updates preserve PIN; explicit reset invalidates personal session', async () => {
    const f = fixture();
    try {
        const { agent, csrf, person } = await setup(f);
        let response = await agent.patch('/api/v1/people/' + person.id).set(headers).set('X-CSRF-Token', csrf).send({ first: person.first, last: person.last, kind: 'member', memberNumber: '88889999' });
        assert.equal(response.status, 200);
        const member = request.agent(f.instance.app);
        assert.equal((await post(member, '/account/login', { personId: person.id, pin: '5678' })).status, 200);
        response = await agent.patch('/api/v1/people/' + person.id).set(headers).set('X-CSRF-Token', csrf).send({ first: person.first, last: person.last, kind: 'member', memberNumber: '88889999', resetPin: true });
        assert.equal(response.status, 200);
        assert.equal((await member.get('/api/v1/account/state')).status, 401);
        assert.equal((await post(member, '/account/login', { personId: person.id, pin: '9999' })).status, 200);
    }
    finally {
        f.close();
    }
});
test('reports viewer reads reports exclusively; mode prevents public writes', async () => { const dir = mkdtempSync(join(tmpdir(), 'svog-reports-')), instance = createApplication({ database: join(dir, 'reports.db'), mode: 'reports' }); try {
    createAdmin(instance.database, { username: 'viewer', displayName: 'Bericht', role: 'viewer', password }, true);
    const viewer = request.agent(instance.app), auth = await post(viewer, '/auth/login', { username: 'viewer', password });
    assert.equal(auth.status, 200);
    assert.equal((await viewer.get('/api/v1/reports/monthly?month=2026-12')).status, 200);
    assert.equal((await viewer.get('/api/v1/admin/state')).status, 200);
    assert.equal((await post(viewer, '/guests', { first: 'x', last: 'y', pin: '1234' }, undefined, key())).status, 403);
    assert.equal((await post(viewer, '/auth/logout', {}, auth.body.csrfToken)).status, 200);
    assert.equal((await viewer.get('/api/v1/reports/monthly?month=2026-12')).status, 401);
}
finally {
    instance.close();
    rmSync(dir, { recursive: true, force: true });
} });

test('credentials and cookie tokens are salted/hashed; cookie session expires and logs out on server', async () => {
    const f = fixture();
    try {
        const { person } = await setup(f);
        const agent = request.agent(f.instance.app);
        const auth = await post(agent, '/auth/login', { username: 'board', password });
        const cookie = (auth.headers['set-cookie'] as unknown as string[])[0];
        assert.match(cookie, /HttpOnly/);
        assert.match(cookie, /SameSite=Strict/);
        const raw = /^svog_admin=([^;]+)/.exec(cookie)![1];
        const row = f.instance.database.prepare('SELECT * FROM sessions WHERE kind=? ORDER BY last_seen DESC').get('admin') as any;
        assert.notEqual(row.token_hash, raw);
        assert.match(row.token_hash, /^[a-f0-9]{64}$/);
        const user = f.instance.database.prepare('SELECT password_hash FROM users').get() as any;
        const p = f.instance.database.prepare('SELECT pin_hash FROM people WHERE id=?').get(person.id) as any;
        assert.match(user.password_hash, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
        assert.match(p.pin_hash, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
        assert.equal((await post(agent, '/auth/logout', {}, auth.body.csrfToken)).status, 200);
        assert.equal((await agent.get('/api/v1/admin/state')).status, 401);
        const next = await post(agent, '/auth/login', { username: 'board', password });
        f.instance.database.prepare('UPDATE sessions SET last_seen=? WHERE kind=?').run(Date.now() - 16 * 60000, 'admin');
        assert.equal((await agent.get('/api/v1/admin/state')).status, 401);
        assert.equal((await post(agent, '/auth/logout', {}, next.body.csrfToken)).status, 401);
    } finally { f.close(); }
});

test('correction ledger preserves original period, signed rows and restart idempotency',async()=>{
 const f=fixture();try{
  const {agent,csrf,person,article}=await setup(f),booking=await book(f,person,article);
  f.instance.database.prepare('UPDATE bookings SET date=? WHERE id=?').run('2026-01-10T12:00:00Z',booking.body.result.id);
  const requestId=key(),path='/bookings/'+booking.body.result.id+'/correction',body={quantities:[1],note:'Menge berichtigt'};
  const correction=await post(agent,path,body,csrf,requestId);assert.equal(correction.status,200);
  const rows=correction.body.state.bookings,original=rows.find((b:any)=>b.id===booking.body.result.id),reversal=rows.find((b:any)=>b.reversalOf===original.id);
  assert.equal(original.status,'posted');assert.ok(original.cancelledAt);assert.equal(original.date,'2026-01-10T12:00:00Z');assert.equal(original.note,'');assert.equal(original.lines[0].quantity,2);assert.equal(reversal.lines[0].quantity,-2);assert.equal(reversal.lines[0].price,150);
  assert.equal(rows.reduce((sum:number,b:any)=>sum+b.lines.reduce((n:number,l:any)=>n+l.price*l.quantity,0),0),150);
  const jan=await agent.get('/api/v1/reports/monthly?month=2026-01');assert.equal(jan.body.totalConsumption,300);
  const current=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}).slice(0,7);assert.equal((await agent.get('/api/v1/reports/monthly?month='+current)).body.totalConsumption,-150);
  assert.equal((await post(agent,path,{quantities:null,note:'nochmal'},csrf,key())).status,400);
  assert.equal((await post(agent,'/bookings/'+reversal.id+'/correction',{quantities:null,note:'unzulassig'},csrf,key())).status,400);
  f.restart();const auth=await login(f);assert.deepEqual((await post(auth.agent,path,body,auth.csrf,requestId)).body,correction.body);assert.equal(count(f,'bookings'),3);
 }finally{f.close();}
});

test('backward financial clock blocks every financial write and health but retry remains committed',async()=>{
 const f=fixture();try{
  const {agent,csrf,person,article}=await setup(f),requestId=key(),booked=await book(f,person,article,2,requestId);
  const paid=await post(agent,'/payments',{personId:person.id,amount:100,method:'cash',receivedOn:'2026-01-02'},csrf,key());assert.equal(paid.status,200);
  f.instance.database.prepare('UPDATE audit SET at=? WHERE action=?').run(new Date(Date.now()+3600000).toISOString(),'booking.created');
  assert.equal((await request(f.instance.app).get('/health')).status,503);
  assert.equal((await book(f,person,article)).status,503);
  assert.deepEqual((await book(f,person,article,2,requestId)).body,booked.body);
  assert.equal((await post(agent,'/payments',{personId:person.id,amount:1,method:'cash',receivedOn:'2026-01-02'},csrf,key())).status,503);
  assert.equal((await post(agent,'/payments/'+paid.body.result.id+'/reversal',{note:'Korrektur'},csrf,key())).status,503);
  assert.equal((await post(agent,'/bookings/'+booked.body.result.id+'/correction',{quantities:[1],note:'Korrektur'},csrf,key())).status,503);
  assert.equal(count(f,'bookings'),1);assert.equal(count(f,'payments'),1);assert.equal(count(f,'reversals'),0);
 }finally{f.close();}
});

test('guest PIN participates in keyed fingerprint without cheap raw-hash PIN enumeration',async()=>{
 const f=fixture();try{
  const requestId=key(),body={first:'Pin',last:'Test',pin:'1234'};
  const first=await post(request(f.instance.app),'/guests',body,undefined,requestId);assert.equal(first.status,200);
  const stored=f.instance.database.prepare('SELECT fingerprint FROM idempotency WHERE key=?').get(requestId) as any;
  const {createHash}=await import('node:crypto');assert.notEqual(stored.fingerprint,createHash('sha256').update(JSON.stringify(body)).digest('hex'));
  f.restart();assert.deepEqual((await post(request(f.instance.app),'/guests',body,undefined,requestId)).body,first.body);
  assert.equal((await post(request(f.instance.app),'/guests',{...body,pin:'4321'},undefined,requestId)).status,409);
 }finally{f.close();}
});

test('public limits persist across restart, retries bypass count, member session caps five minutes',async()=>{
 const f=fixture();try{
  const {person,article}=await setup(f),requestId=key(),first=await book(f,person,article,2,requestId);assert.equal(first.status,200);
  f.instance.database.prepare("UPDATE auth_limits SET failures=60 WHERE key LIKE 'public:booking:%'").run();
  assert.equal((await book(f,person,article)).status,429);assert.deepEqual((await book(f,person,article,2,requestId)).body,first.body);
  const guestId=key(),body={first:'Guest',last:'One',pin:'1234'},guest=await post(request(f.instance.app),'/guests',body,undefined,guestId);assert.equal(guest.status,200);
  f.instance.database.prepare("UPDATE auth_limits SET failures=10 WHERE key LIKE 'public:guest:%'").run();f.restart();
  assert.equal((await post(request(f.instance.app),'/guests',{...body,last:'Two'},undefined,key())).status,429);
  assert.deepEqual((await post(request(f.instance.app),'/guests',body,undefined,guestId)).body,guest.body);
  const member=request.agent(f.instance.app),auth=await post(member,'/account/login',{personId:person.id,pin:'5678'});assert.equal(auth.status,200);assert.ok(Date.parse(auth.body.expiresAt)<=Date.now()+5*60000);
 }finally{f.close();}
});

test('versioned migration converts legacy cancellation into a signed immutable ledger',async()=>{
 const {default:SQLite}=await import('better-sqlite3');const {readFileSync}=await import('node:fs');
 const dir=mkdtempSync(join(tmpdir(),'svog-migration-')),filename=join(dir,'old.db'),db=new SQLite(filename);
 try{
  db.exec('CREATE TABLE migrations(version TEXT PRIMARY KEY,applied_at TEXT NOT NULL)');db.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));db.prepare('INSERT INTO migrations VALUES(?,?)').run('0001_initial.sql','2026-01-01T12:00:00Z');
  db.exec("INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES('p','Test','Person','guest',NULL,NULL);INSERT INTO articles VALUES('a','Wasser','','Drink',150,1,'bottle');INSERT INTO bookings VALUES('original','p','2026-01-10T12:00:00Z','cancelled','Menge berichtigt',NULL,'2026-02-10T12:00:00Z');INSERT INTO booking_lines VALUES('original',0,'a','Wasser','','Drink',150,2);INSERT INTO bookings VALUES('replacement','p','2026-02-10T12:00:00Z','posted','Menge berichtigt','original',NULL);INSERT INTO booking_lines VALUES('replacement',0,'a','Wasser','','Drink',150,1);");db.close();
  const migrated=createApplication({database:filename});try{const rows=migrated.database.prepare('SELECT * FROM bookings').all() as any[];assert.equal(rows.length,3);assert.equal(rows.find(b=>b.id==='original').status,'posted');assert.equal(rows.find(b=>b.reversal_of==='original').date,'2026-02-10T12:00:00Z');assert.deepEqual(migrated.database.pragma('foreign_key_check'),[]);assert.equal((migrated.database.prepare("SELECT deleted FROM people WHERE id='p'").get() as any).deleted,0);assert.equal((migrated.database.prepare('SELECT SUM(price*quantity) amount FROM booking_lines').get() as any).amount,150);}finally{migrated.close();}
 }finally{if(db.open)db.close();rmSync(dir,{recursive:true,force:true});}
});

test('public failures consume persistent quota without blocking a committed retry',async()=>{
 const f=fixture();try{
  const {person,article}=await setup(f),requestId=key(),first=await book(f,person,article,2,requestId);assert.equal(first.status,200);
  for(let i=0;i<3;i++)assert.equal((await book(f,person,{...article,price:999})).status,409);
  const row=f.instance.database.prepare("SELECT failures FROM auth_limits WHERE key LIKE 'public:booking:%'").get() as any;assert.equal(row.failures,4);
  assert.deepEqual((await book(f,person,article,2,requestId)).body,first.body);
  assert.equal((f.instance.database.prepare("SELECT failures FROM auth_limits WHERE key LIKE 'public:booking:%'").get() as any).failures,4);
  f.restart();assert.equal((f.instance.database.prepare("SELECT failures FROM auth_limits WHERE key LIKE 'public:booking:%'").get() as any).failures,4);
 }finally{f.close();}
});
