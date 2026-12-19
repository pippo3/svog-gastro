import { mkdirSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createApplication, createAdmin } from '../../apps/api/dist/app.js';
const root = resolve('.runtime/e2e');
// This fixed directory contains only disposable test data.
if (root !== join(process.cwd(), '.runtime', 'e2e')) throw Error('Unexpected test data directory');
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
const instance = createApplication({
  database: join(root, 'test.db'),
  invoicing: {name:'Synthetic Testverein',street:'Teststra?e 1',postalCode:'00000',city:'Teststadt',iban:'TEST'},
  webRoot: resolve('apps/web/dist/verein/browser'),
  idempotencySecret: 'e2e-only-key-never-used-in-production-2026',
});
createAdmin(instance.database, {
  username: 'vorstand-e2e',
  displayName: 'Testvorstand',
  role: 'board',
  password: 'Nur-fuer-E2E-Tests-2026!',
});
const server = instance.app.listen(4180, '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(
    signal,
    /** Beendet bei einem Prozesssignal zuerst den lokalen HTTP-Testserver. */
    () => {
      server.close(
        /** Schließt die synthetische Testdatenbank und beendet den Testserver-Prozess. */
        () => {
          instance.close();
          process.exit(0);
        },
      );
    },
  );
