import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { randomUUID,randomBytes,createHmac } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync,readFileSync,writeFileSync } from 'node:fs';
import { z } from 'zod';
import { account, recordBooking, recordPayment, correctBooking, createMonthlyReceipt, normalizeMemberNumber, memberInitialPin, berlinDay, type State, type AdminUser, type Person } from '@svog/shared';
import { openDatabase, repository } from './db/database.js';
import { hashSecret, checkSecret, token, digest } from './auth.js';
export interface ApplicationConfig {
    database: string;
    webRoot?: string;
    mode?: 'local' | 'reports';
    secureCookies?: boolean;
    sessionMinutes?: number;
    idempotencySecret?: string;
    trustProxy?: boolean;
    configureRoutes?: (context:{app:express.Express;database:ReturnType<typeof openDatabase>;requireAdmin:(req:Request)=>AdminUser;readState:()=>State;mode:'local'|'reports'})=>{snapshot?:()=>{state:State;createdAt:string}|null;close?:()=>void};
}
class ApiError extends Error {
    constructor(public status: number, public code: string, message: string, public retryAfter?: number) { super(message); }
}
const fail = (status: number, code: string, message: string): never => { throw new ApiError(status, code, message); };
const text = z.string().trim().min(1).max(100);
const id = z.string().min(1).max(100);
const pin = z.string().regex(/^\d{4}$/);
const password = z.string().min(12).max(256);
const personInput = z.object({ first: text, last: text, kind: z.enum(['member', 'guest']), memberNumber: z.string().max(40).optional(), pin: pin.optional(), resetPin: z.boolean().optional() }).strict();
const guestInput = personInput.omit({ kind: true, resetPin: true });
const articleInput = z.object({ name: text, size: z.string().trim().max(100), category: text, price: z.number().int().min(0).max(10000000), active: z.boolean().optional(), art: z.string().max(100).optional() }).strict();
const bookingInput = z.object({ personId: id, items: z.array(z.object({ articleId: id, quantity: z.number().int().min(1).max(99) }).strict()).min(1).max(100), expectedPrices: z.record(z.string(), z.number().int().min(0).max(10000000)).optional() }).strict();
const paymentInput = z.object({ personId: id, amount: z.number().int().min(1).max(1000000000), method: z.enum(['cash', 'bank']), receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();
const userInput = z.object({ username: z.string().trim().regex(/^[A-Za-z0-9._-]{3,64}$/), displayName: text, password, role: z.enum(['cashier', 'board']) }).strict();
type Session = {
    token_hash: string;
    kind: string;
    subject: string;
    csrf: string;
    expires: number;
    last_seen: number;
};
export function createApplication(config: ApplicationConfig) {
    const database = openDatabase(config.database), repo = repository(database), app = express();
    app.disable('x-powered-by');
    if(config.trustProxy)app.set('trust proxy','loopback');
    app.use(helmet({ crossOriginOpenerPolicy:config.secureCookies?{policy:'same-origin'}:false,originAgentCluster:!!config.secureCookies,contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } }, strictTransportSecurity: false }));
    const json=express.json({limit:'32kb',strict:true});
    app.use((req,res,next)=>req.path==='/api/v1/sync/ingest'?next():json(req,res,next));
    const now = () => new Date().toISOString();
    const mode = config.mode ?? 'local';
    const keyPath=config.database+'.idempotency.key';
    let idempotencySecret=config.idempotencySecret;
    if(!idempotencySecret){
      if(config.database===':memory:')idempotencySecret=randomBytes(32).toString('hex');
      else {try{writeFileSync(keyPath,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}catch(error:any){if(error.code!=='EEXIST')throw error;}idempotencySecret=readFileSync(keyPath,'utf8').trim();}
    }
    if(Buffer.byteLength(idempotencySecret)<32)throw Error('Idempotenzschluessel ist zu kurz.');
    const fingerprint=(body:unknown)=>createHmac('sha256',idempotencySecret).update(JSON.stringify(body)).digest('hex');
    const clockValid=()=>{
      const ms=Date.now();if(ms<Date.UTC(2026,0,1)||ms>=Date.UTC(2100,0,1))return false;
      const row=database.prepare("SELECT MAX(at) at FROM (SELECT at FROM audit WHERE action IN ('booking.created','booking.corrected','payment.created','payment.reversed') UNION ALL SELECT date at FROM bookings UNION ALL SELECT cancelled_at at FROM bookings UNION ALL SELECT at FROM reversals)").get() as {at:string|null};
      return !row.at||(Number.isFinite(Date.parse(row.at))&&ms>=Date.parse(row.at));
    };
    const financialClock=()=>{if(!clockValid())fail(503,'CLOCK_INVALID','Die Serveruhr muss vor weiteren Buchungen geprueft werden.');};
    const audit = (actor: string, action: string, entityId: string, reason?: string) => database.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)').run(randomUUID(), now(), actor, action, entityId, reason ?? null);
    const cookies = (req: Request) => Object.fromEntries((req.headers.cookie ?? '').split(';').map(s => s.trim().split('=')).filter(p => p.length === 2));
    const session = (req: Request, kind: 'admin' | 'account'): Session | undefined => { const value = cookies(req)[kind === 'admin' ? 'svog_admin' : 'svog_account']; if (!value || !/^[a-f0-9]{64}$/.test(value))
        return; const s = database.prepare('SELECT * FROM sessions WHERE token_hash=? AND kind=?').get(digest(value), kind) as Session | undefined; if (!s)
        return; const ms = Date.now(); if (s.expires <= ms || s.last_seen + 15 * 60000 <= ms) {
        database.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash);
        return;
    } database.prepare('UPDATE sessions SET last_seen=? WHERE token_hash=?').run(ms, s.token_hash); return s; };
    const user = (s: Session): AdminUser | undefined => database.prepare('SELECT id,username,display_name displayName,role FROM users WHERE id=?').get(s.subject) as AdminUser | undefined;
    const admin = (req: Request, role: 'staff' | 'board' | 'report' = 'staff') => { const s = session(req, 'admin'); const u = s && user(s); if (!s || !u)
        fail(401, 'AUTH_REQUIRED', 'Bitte zuerst anmelden.'); if ((role === 'board' && u!.role !== 'board') || (role === 'staff' && u!.role === 'viewer') || (role === 'report' && mode === 'local' && u!.role === 'viewer'))
        fail(403, 'FORBIDDEN', 'Diese Aktion ist nicht freigegeben.'); if (req.method !== 'GET' && req.header('X-CSRF-Token') !== s!.csrf)
        fail(403, 'CSRF', 'Die Sitzung bitte erneut öffnen.'); return { s: s!, u: u! }; };
    const publicState = (): State => { const state = repo.state(); return { people: state.people.map(({ memberNumber, ...p }) => p), articles: state.articles.filter(a => a.active), bookings: [], payments: [] }; };
    const ownState = (personId: string) => { const all = repo.state(), state = publicState(); state.people = state.people.map(p => p.id === personId ? all.people.find(a => a.id === p.id)! : p); state.bookings = all.bookings.filter(b => b.personId === personId); state.payments = all.payments.filter(p => p.personId === personId); return state; };
    const responseState = (req: Request) => { const s = session(req, 'admin'), u = s && user(s); return u && u.role !== 'viewer' ? repo.state() : publicState(); };
    const setSession = (res: Response, kind: 'admin' | 'account', subject: string) => { const raw = token(), csrf = token(), expires = Date.now() + (kind==='account'?Math.min(config.sessionMinutes??5,5):(config.sessionMinutes??60)) * 60000; database.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(digest(raw), kind, subject, csrf, expires, Date.now()); res.cookie(kind === 'admin' ? 'svog_admin' : 'svog_account', raw, { httpOnly: true, sameSite: 'strict', secure: config.secureCookies ?? false, path: '/api/v1', maxAge: expires - Date.now() }); return { csrfToken: csrf, expiresAt: new Date(expires).toISOString() }; };
    const accountSession = (req: Request) => { const s = session(req, 'account'); if (!s)
        fail(401, 'AUTH_REQUIRED', 'Bitte den persönlichen PIN eingeben.'); if (req.method !== 'GET' && req.header('X-CSRF-Token') !== s!.csrf)
        fail(403, 'CSRF', 'Die Sitzung bitte erneut öffnen.'); return s!; };
    const limits = (keys: string[]) => { const ms = Date.now(); for (const key of keys) {
        const row = database.prepare('SELECT * FROM auth_limits WHERE key=?').get(key) as any;
        if (row?.blocked_until > ms)
            throw new ApiError(429, 'RATE_LIMIT', 'Bitte vor dem nächsten Versuch warten.', Math.ceil((row.blocked_until - ms) / 1000));
    } };
    const failed = (keys: string[]) => { const ms = Date.now(); database.transaction(() => { for (const key of keys) {
        const r = database.prepare('SELECT * FROM auth_limits WHERE key=?').get(key) as any;
        const n = r && r.window_start > ms - 900000 ? r.failures + 1 : 1;
        const threshold = key.startsWith('ip:') ? 30 : 5;
        database.prepare('INSERT OR REPLACE INTO auth_limits VALUES(?,?,?,?)').run(key, n, n >= threshold ? ms + Math.min(900000, 30000 * 2 ** Math.min(5, n - threshold)) : 0, r && r.window_start > ms - 900000 ? r.window_start : ms);
    } }).immediate(); };
    const publicLimit=(req:Request,kind:'guest'|'booking',maximum:number)=>database.transaction(()=>{
      const key='public:'+kind+':'+digest(req.ip??'unknown'),ms=Date.now();
      const row=database.prepare('SELECT * FROM auth_limits WHERE key=?').get(key) as {failures:number;window_start:number}|undefined;
      const active=!!row&&row.window_start>ms-60000,count=active?row!.failures:0;
      if(count>=maximum)throw new ApiError(429,'RATE_LIMIT','Bitte vor weiteren Eingaben kurz warten.',Math.max(1,Math.ceil((row!.window_start+60000-ms)/1000)));
      database.prepare('INSERT OR REPLACE INTO auth_limits VALUES(?,?,?,?)').run(key,count+1,0,active?row!.window_start:ms);
    }).immediate();
    const loginKeys = (req: Request, subject: string) => ['ip:' + digest(req.ip ?? 'unknown'), 'subject:' + digest(subject)];
    const mutate = (req: Request, scope: string, fn: () => unknown) => {
        const key = req.header('Idempotency-Key');
        if (!key || !/^[\x21-\x7e]{16,128}$/.test(key))
            fail(400, 'IDEMPOTENCY_REQUIRED', 'Eine gültige Vorgangs-ID fehlt.');
        const requestFingerprint = fingerprint(req.body);
        const replay = () => {
            const old = database.prepare('SELECT * FROM idempotency WHERE key=?').get(key) as {scope:string;fingerprint:string;response:string}|undefined;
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
        return database.transaction(() => {
            const concurrent = replay();
            if (concurrent !== undefined) return concurrent;
            const result = fn();
            database.prepare('INSERT INTO idempotency VALUES(?,?,?,?,?)').run(key, scope, requestFingerprint, JSON.stringify(result), now());
            return result;
        }).immediate();
    };
    const route = (method: 'get' | 'post' | 'patch', path: string, fn: (req: Request, res: Response) => unknown) => app[method]('/api/v1' + path, (req, res, next) => { try {
        const result = fn(req, res);
        if (result !== undefined)
            res.json(result);
    }
    catch (error) {
        next(error);
    } });
    const extensions=config.configureRoutes?.({app,database,requireAdmin:(req)=>admin(req,'report').u,readState:()=>repo.state(),mode});
    const reportState=():State=>extensions?.snapshot?.()?.state??{people:[],articles:[],bookings:[],payments:[]};
    const currentState=():State=>mode==='reports'?reportState():repo.state();
    const snapshotAt=()=>extensions?.snapshot?.()?.createdAt;
    app.use('/api/v1', (req, res, next) => { res.set('Cache-Control', 'no-store'); try {
        if(mode==='reports'&&!['/bootstrap','/auth/login','/auth/logout','/auth/password','/admin/state','/reports/monthly'].includes(req.path))fail(403,'READ_ONLY','Dieser Server erlaubt nur Berichte.');
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            if (!req.is('application/json') || req.header('X-SVOG-Request') !== '1')
                fail(403, 'REQUEST_REQUIRED', 'Die Anfrage ist nicht freigegeben.');
            const origin = req.header('Origin');
            if (origin && origin !== `${req.protocol}://${req.get('host')}`)
                fail(403, 'ORIGIN', 'Die Anfrage ist nicht freigegeben.');
            if (req.header('Sec-Fetch-Site') === 'cross-site')
                fail(403, 'ORIGIN', 'Die Anfrage ist nicht freigegeben.');
            if (mode === 'reports' && !['/auth/login', '/auth/logout', '/auth/password'].includes(req.path))
                fail(403, 'READ_ONLY', 'Dieser Server erlaubt nur Berichte.');
        }
        next();
    }
    catch (e) {
        next(e);
    } });
    app.get('/health', (_req, res) => { try {
        database.prepare('SELECT 1').get();
        const plausible = clockValid();
        res.status(plausible ? 200 : 503).json({ ok: plausible, database: 'ok', clock: plausible ? 'ok' : 'invalid', serverTime: now() });
    }
    catch {
        res.status(503).json({ ok: false, database: 'unavailable' });
    } });
    route('get', '/bootstrap', (req) => { const s=session(req,'admin'),u=s&&user(s);return {state:mode==='reports'?(u?reportState():{people:[],articles:[],bookings:[],payments:[]}):(u&&u.role!=='viewer'?repo.state():publicState()),admin:u??null,...(s?{csrfToken:s.csrf}:{}),mode,serverTime:now(),...(mode==='reports'&&u?{snapshotAt:snapshotAt()}: {})}; });
    route('post', '/auth/login', (req, res) => { const input = z.object({ username: z.string().max(64), password: z.string().max(256) }).strict().parse(req.body), keys = loginKeys(req, 'admin:' + input.username.toLowerCase()); limits(keys); const row = database.prepare('SELECT * FROM users WHERE username=?').get(input.username) as any; if (!checkSecret(input.password, row?.password_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'Anmeldung fehlgeschlagen.');
    } if (mode === 'local' && row.role === 'viewer')
        fail(403, 'FORBIDDEN', 'Berichtszugang ist hier nicht freigegeben.'); const u: AdminUser = { id: row.id, username: row.username, displayName: row.display_name, role: row.role }; return { user: u, ...setSession(res, 'admin', u.id), state: mode==='reports'?reportState():repo.state() }; });
    route('post', '/auth/logout', (req, res) => { const { s } = admin(req, 'report'); database.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash); res.clearCookie('svog_admin', { path: '/api/v1' }); return { ok: true }; });
    route('post', '/auth/password', (req) => { const { s, u } = admin(req, 'report'); const input = z.object({ oldPassword: z.string().max(256), newPassword: password }).strict().parse(req.body); const keys = loginKeys(req, 'password:' + u.id); limits(keys); const row = database.prepare('SELECT password_hash FROM users WHERE id=?').get(u.id) as any; if (!checkSecret(input.oldPassword, row.password_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'Anmeldung fehlgeschlagen.');
    } database.transaction(() => { database.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashSecret(input.newPassword), u.id); database.prepare('DELETE FROM sessions WHERE kind=? AND subject=? AND token_hash<>?').run('admin', u.id, s.token_hash); audit(u.id, 'password.changed', u.id); }).immediate(); return { ok: true }; });
    route('post', '/account/login', (req, res) => { const input = z.object({ personId: id, pin }).strict().parse(req.body), keys = loginKeys(req, 'account:' + input.personId); limits(keys); const row = database.prepare('SELECT pin_hash FROM people WHERE id=?').get(input.personId) as any; if (!checkSecret(input.pin, row?.pin_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'PIN oder Person ist nicht gültig.');
    } return { personId: input.personId, state: ownState(input.personId), ...setSession(res, 'account', input.personId) }; });
    route('get', '/account/state', (req) => { const s = accountSession(req); return { personId: s.subject, state: ownState(s.subject), expiresAt: new Date(s.expires).toISOString(), csrfToken: s.csrf }; });
    route('post', '/account/logout', (req, res) => { const s = accountSession(req); database.prepare('DELETE FROM sessions WHERE token_hash=?').run(s.token_hash); res.clearCookie('svog_account', { path: '/api/v1' }); return { ok: true }; });
    route('post', '/account/pin', (req, res) => { const s = accountSession(req), input = z.object({ oldPin: pin, newPin: pin }).strict().parse(req.body), keys = loginKeys(req, 'account:' + s.subject); limits(keys); const row = database.prepare('SELECT pin_hash FROM people WHERE id=?').get(s.subject) as any; if (!checkSecret(input.oldPin, row?.pin_hash)) {
        failed(keys);
        fail(401, 'INVALID_LOGIN', 'PIN ist nicht gültig.');
    } database.transaction(() => { database.prepare('UPDATE people SET pin_hash=? WHERE id=?').run(hashSecret(input.newPin), s.subject); database.prepare('DELETE FROM sessions WHERE kind=? AND subject=?').run('account', s.subject); audit(s.subject, 'pin.changed', s.subject); }).immediate(); res.clearCookie('svog_account', { path: '/api/v1' }); return { ok: true }; });
    const savePerson = (input: z.infer<typeof personInput>, existing?: Person) => { let memberNumber = input.memberNumber ? normalizeMemberNumber(input.memberNumber) : undefined; if (input.kind === 'member' && !memberNumber)
        fail(400, 'MEMBER_NUMBER', 'Eine Mitgliedsnummer ist erforderlich.'); const existingHash = existing ? (database.prepare('SELECT pin_hash FROM people WHERE id=?').get(existing.id) as any).pin_hash : null; let pinHash = existingHash; if (!existing || input.resetPin) {
        const next = input.pin ?? (memberNumber ? memberInitialPin(memberNumber) : undefined);
        if (!next)
            fail(400, 'PIN_REQUIRED', 'Bitte einen vierstelligen PIN eingeben.');
        pinHash = hashSecret(next!);
    }
    else if (input.pin)
        pinHash = hashSecret(input.pin); const person: Person = { id: existing?.id ?? randomUUID(), first: input.first, last: input.last, kind: input.kind, memberNumber, hasPin: !!pinHash }; database.prepare('INSERT INTO people VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET first=excluded.first,last=excluded.last,kind=excluded.kind,member_number=excluded.member_number,pin_hash=excluded.pin_hash').run(person.id, person.first, person.last, person.kind, memberNumber ?? null, pinHash); if (existing && pinHash !== existingHash)
        database.prepare('DELETE FROM sessions WHERE kind=? AND subject=?').run('account', person.id); return person; };
    route('post', '/guests', (req) => { const input = guestInput.parse(req.body); return mutate(req, 'guests', () => { const result = savePerson({ ...input, kind: 'guest' }); audit('public', 'guest.created', result.id); return { result: { ...result, memberNumber: undefined }, state: publicState() }; }); });
    route('post', '/bookings', (req) => { const input = bookingInput.parse(req.body); return mutate(req, 'bookings', () => { financialClock(); const state = repo.state(), cart: Record<string, number> = {}; for (const item of input.items) {
        if (Object.hasOwn(cart, item.articleId))
            fail(400, 'DUPLICATE_ITEM', 'Jeden Artikel nur einmal angeben.');
        cart[item.articleId] = item.quantity;
        const article = state.articles.find(a => a.id === item.articleId);
        if (input.expectedPrices && input.expectedPrices[item.articleId] !== article?.price)
            fail(409, 'PRICE_CHANGED', 'Ein Artikelpreis wurde geändert. Bitte die Auswahl prüfen.');
    } const b = recordBooking(state, input.personId, cart); repo.booking(b); audit('public', 'booking.created', b.id); return { result: b, state: publicState() }; }); });
    route('get', '/admin/state', (req) => { admin(req,mode==='reports'?'report':'staff');return {state:currentState(),...(mode==='reports'?{snapshotAt:snapshotAt()}: {})}; });
    route('post', '/people', (req) => { const { u } = admin(req); const input = personInput.parse(req.body); return database.transaction(() => { const result = savePerson(input); audit(u.id, 'person.created', result.id); return { result, state: repo.state() }; }).immediate(); });
    route('patch', '/people/:id', (req) => { const { u } = admin(req), input = personInput.parse(req.body); return database.transaction(() => { const old = repo.state().people.find(p => p.id === req.params.id); if (!old)
        fail(404, 'NOT_FOUND', 'Person nicht gefunden.'); const result = savePerson(input, old); audit(u.id, 'person.updated', result.id); return { result, state: repo.state() }; }).immediate(); });
    const articleSave = (req: Request, existingId?: string) => { const { u } = admin(req), input = articleInput.parse(req.body); return database.transaction(() => { if (existingId && !repo.state().articles.some(a => a.id === existingId))
        fail(404, 'NOT_FOUND', 'Artikel nicht gefunden.'); const result = { ...input, id: existingId ?? randomUUID(), active: input.active ?? true, art: input.art ?? 'bottle' }; database.prepare('INSERT INTO articles VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,size=excluded.size,category=excluded.category,price=excluded.price,active=excluded.active,art=excluded.art').run(result.id, result.name, result.size, result.category, result.price, result.active ? 1 : 0, result.art); audit(u.id, existingId ? 'article.updated' : 'article.created', result.id); return { result, state: repo.state() }; }).immediate(); };
    route('post', '/articles', (req) => articleSave(req));
    route('patch', '/articles/:id', (req) => articleSave(req, String(req.params.id)));
    route('post', '/payments', (req) => { const { u } = admin(req), input = paymentInput.parse(req.body); return mutate(req, 'payments:' + u.id, () => { financialClock();const state = repo.state(); recordPayment(state, input.personId, input.amount, u.displayName, input.method, input.receivedOn); const result = state.payments.at(-1)!; database.prepare('INSERT INTO payments VALUES(?,?,?,?,?,?)').run(result.id, result.personId, result.date, result.amount, result.actor, result.method); audit(u.id, 'payment.created', result.id); return { result, state: repo.state() }; }); });
    route('post', '/payments/:id/reversal', (req) => { const { u } = admin(req), input = z.object({ note: text }).strict().parse(req.body); return mutate(req, 'reversal:' + u.id + ':' + req.params.id, () => { financialClock();const payment = repo.state().payments.find(p => p.id === req.params.id); if (!payment)
        fail(409, 'NOT_EFFECTIVE', 'Die Zahlung ist nicht wirksam oder wurde bereits aufgehoben.'); database.prepare('INSERT INTO reversals VALUES(?,?,?,?,?)').run(randomUUID(), payment!.id, now(), u.id, input.note); audit(u.id, 'payment.reversed', payment!.id, input.note); return { state: repo.state() }; }); });
    route('post', '/bookings/:id/correction', (req) => { const { u } = admin(req), input = z.object({ quantities: z.array(z.number().int().min(0).max(99)).max(100).nullable(), note: text }).strict().parse(req.body); return mutate(req, 'correction:' + u.id + ':' + req.params.id, () => { financialClock();const state = repo.state(), old = state.bookings.find(b => b.id === req.params.id); if (!old)
        fail(404, 'NOT_FOUND', 'Buchung nicht gefunden.'); if (input.quantities && input.quantities.length !== old!.lines.length)
        fail(400, 'QUANTITIES', 'Bitte alle Positionsmengen angeben.'); const {reversal,replacement:result}=correctBooking(state,old!.id,input.quantities,input.note); database.prepare('UPDATE bookings SET cancelled_at=? WHERE id=?').run(old!.cancelledAt,old!.id);repo.booking(reversal);if(result)repo.booking(result); audit(u.id, 'booking.corrected', old!.id, input.note); return { result, state: repo.state() }; }); });
    route('get', '/reports/monthly', (req) => { const { u } = admin(req, 'report'); if (typeof req.query.month !== 'string')
        fail(400, 'MONTH', 'Bitte einen Berichtsmonat auswählen.'); return createMonthlyReceipt(currentState(), req.query.month as string, u.displayName); });
    route('get', '/admin/audit', (req) => { admin(req); const limit = z.coerce.number().int().min(1).max(1000).parse(req.query.limit ?? 100); return { events: database.prepare('SELECT id,at,actor,action,entity_id entityId,reason FROM audit ORDER BY at DESC LIMIT ?').all(limit) }; });
    route('get', '/admin/users', (req) => { admin(req, 'board'); return { users: database.prepare('SELECT id,username,display_name displayName,role FROM users ORDER BY username').all() }; });
    route('post', '/admin/users', (req) => { const { u } = admin(req, 'board'), input = userInput.parse(req.body); return database.transaction(() => { const result = createAdmin(database, input); audit(u.id, 'user.created', result.id); return { user: result }; }).immediate(); });
    app.use('/api', (_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Diese Schnittstelle wurde nicht gefunden.')));
    if (config.webRoot) {
        const root = resolve(config.webRoot);
        app.use(express.static(root, { index: false }));
        app.get('/{*path}', (req, res, next) => { if (req.accepts('html') && existsSync(resolve(root, 'index.html')))
            res.sendFile(resolve(root, 'index.html'));
        else
            next(); });
    }
    app.use((err: any, _req: Request, res: Response, _next: NextFunction) => { if (err instanceof ApiError) {
        if (err.retryAfter)
            res.set('Retry-After', String(err.retryAfter));
        res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.retryAfter ? { retryAfter: err.retryAfter } : {}) } });
        return;
    } if (err instanceof z.ZodError || err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
        res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Bitte die Eingaben prüfen.' } });
        return;
    } if (String(err?.code).startsWith('SQLITE_CONSTRAINT')) {
        res.status(409).json({ error: { code: 'CONFLICT', message: 'Diese Änderung widerspricht vorhandenen Daten.' } });
        return;
    } if (err?.code === 'SQLITE_BUSY') {
        res.status(503).json({ error: { code: 'BUSY', message: 'Die Datenbank ist belegt. Bitte mit derselben Vorgangs-ID wiederholen.' } });
        return;
    } if (err instanceof Error && !('code' in err)) {
        res.status(400).json({ error: { code: 'BUSINESS_RULE', message: 'Diese Änderung ist nicht zulässig. Bitte Betrag, Person und Mengen prüfen.' } });
        return;
    } res.status(500).json({ error: { code: 'INTERNAL', message: 'Die Anfrage konnte nicht gespeichert werden.' } }); });
    return { app, database, close: () => {extensions?.close?.();database.close();} };
}
export function createAdmin(database: ReturnType<typeof openDatabase>, raw: unknown, allowViewer = false): AdminUser { const input = (allowViewer ? userInput.extend({ role: z.enum(['cashier', 'board', 'viewer']) }) : userInput).parse(raw), user: AdminUser = { id: randomUUID(), username: input.username, displayName: input.displayName, role: input.role }; database.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(user.id, user.username, user.displayName, user.role, hashSecret(input.password)); return user; }
