import type SQLite from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { hashSecret } from './auth.js';

const text = z.string().trim().min(1).max(100);
const initialData = z
  .object({
    members: z
      .array(
        z
          .object({
            first: text,
            last: text,
            memberNumber: z.string().regex(/^\d{4,24}$/),
          })
          .strict(),
      )
      .max(10000),
    articles: z
      .array(
        z
          .object({
            name: text,
            size: z.string().trim().max(100),
            category: text,
            price: z.number().int().min(0).max(10000000),
            art: z.string().max(100),
          })
          .strict(),
      )
      .max(10000),
  })
  .strict();

/**
 * Ergänzt geprüfte initiale Mitglieder und Artikel in einer gemeinsamen Transaktion.
 * @param db - Geöffnete lokale Datenbank mit bereits geprüftem Release-Schema.
 * @param input - Minimierte Stammdaten; Preise in ganzen Cent, ohne Verwaltungszugänge.
 * @returns Anzahl neu angelegter Mitglieder und Artikel; identische Wiederholungen bleiben unverändert.
 * @throws Error Bei ungültigen oder doppelten Eingaben und abweichenden vorhandenen Stammdaten.
 * @remarks Nur bei gestopptem Dienst verwenden. Bestehende PINs, Preise und historische Buchungen bleiben erhalten.
 */
export function importInitialData(db: SQLite.Database, input: unknown) {
  const data = initialData.parse(input);
  const members = new Set<string>();
  const articles = new Set<string>();
  for (const row of data.members) {
    if (members.has(row.memberNumber)) throw Error('Doppelte Mitgliedsnummer.');
    members.add(row.memberNumber);
  }
  for (const row of data.articles) {
    const identity = JSON.stringify([row.name, row.size, row.category]);
    if (articles.has(identity)) throw Error('Doppelter Artikel.');
    articles.add(identity);
  }
  return db
    .transaction(
      /**
       * Speichert nur fehlende Stammdaten und ihre Auditnachweise atomar.
       * @returns Anzahlen der in dieser Transaktion neu angelegten Datensätze.
       * @throws Error Bei Konflikten mit dem vorhandenen Datenbestand; alle Änderungen werden zurückgerollt.
       */
      () => {
        let createdMembers = 0;
        let createdArticles = 0;
        for (const row of data.members) {
          const old = db
            .prepare('SELECT first,last,kind FROM people WHERE member_number=?')
            .get(row.memberNumber) as any;
          if (old) {
            if (
              old.first !== row.first ||
              old.last !== row.last ||
              old.kind !== 'member'
            )
              throw Error('Vorhandenes Mitglied abweichend.');
            continue;
          }
          const id = randomUUID();
          db.prepare(
            'INSERT INTO people(id,first,last,kind,member_number,pin_hash) VALUES(?,?,?,?,?,?)',
          ).run(
            id,
            row.first,
            row.last,
            'member',
            row.memberNumber,
            hashSecret(row.memberNumber.slice(-4)),
          );
          recordImport(db, 'member.imported', id);
          createdMembers++;
        }
        for (const row of data.articles) {
          const old = db
            .prepare(
              'SELECT price,active,art FROM articles WHERE name=? AND size=? AND category=?',
            )
            .all(row.name, row.size, row.category) as any[];
          if (old.length) {
            if (
              old.length !== 1 ||
              old[0].price !== row.price ||
              old[0].active !== 1 ||
              old[0].art !== row.art
            )
              throw Error('Vorhandener Artikel abweichend.');
            continue;
          }
          const id = randomUUID();
          db.prepare(
            'INSERT INTO articles(id,name,size,category,price,active,art) VALUES(?,?,?,?,?,1,?)',
          ).run(id, row.name, row.size, row.category, row.price, row.art);
          recordImport(db, 'article.imported', id);
          createdArticles++;
        }
        return { createdMembers, createdArticles };
      },
    )
    .immediate();
}

/**
 * Protokolliert einen neu angelegten Stammdatensatz ohne personenbezogene Quelldaten.
 * @param db - Datenbank innerhalb der laufenden Importtransaktion.
 * @param action - Fachliche Importaktion für Mitglied oder Artikel.
 * @param id - Identität des neu angelegten Datensatzes.
 */
function recordImport(db: SQLite.Database, action: string, id: string) {
  db.prepare(
    'INSERT INTO audit(id,at,actor,action,entity_id,reason) VALUES(?,?,?,?,?,?)',
  ).run(
    randomUUID(),
    new Date().toISOString(),
    'system:initial-setup',
    action,
    id,
    'Initialer Stammdatenimport',
  );
}
