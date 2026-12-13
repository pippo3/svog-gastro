import { readFileSync } from 'node:fs';
import { createApplication } from './app.js';
const port = Number(process.env.SVOG_PORT ?? 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Ungültiger Port.');
const mode = process.env.SVOG_MODE ?? 'local';
if (mode !== 'local' && mode !== 'reports')
    throw Error('Ungültiger Betriebsmodus.');
const keyFile=process.env.SVOG_IDEMPOTENCY_KEY_FILE??(process.env.NODE_ENV==='production'?'/etc/svog/idempotency.key':undefined);
const idempotencySecret=keyFile?readFileSync(keyFile,'utf8').trim():undefined;
const instance = createApplication({ idempotencySecret,database: process.env.SVOG_DATABASE ?? './data/svog.db', webRoot: process.env.SVOG_WEB_ROOT, mode, secureCookies: process.env.SVOG_SECURE_COOKIES === '1' });
const server = instance.app.listen(port, process.env.SVOG_HOST ?? '127.0.0.1', () => console.info('SVOG-Dienst gestartet.'));
for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => server.close(() => { instance.close(); process.exit(0); }));
