import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import ts from 'typescript';

test(
  'production JavaScript avoids class static blocks unsupported by the club iPad on iPadOS 15.8',
  /**
   * Prüft die tatsächlich ausgelieferten Einstiegspunkte und Lazy Chunks auf den Safari-Startfehler.
   * @remarks Benötigt den zuvor erstellten Production Build; analysiert keine Abhängigkeiten oder Quelldateien.
   */
  () => {
    const directory = fileURLToPath(new URL('../dist/verein/browser/', import.meta.url));
    const incompatible: string[] = [];
    let scripts = 0;
    for (const name of readdirSync(directory)) {
      if (!name.endsWith('.js')) continue;
      scripts++;
      const source = ts.createSourceFile(
        name,
        readFileSync(join(directory, name), 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.JS,
      );
      /**
       * Erfasst statische Klassenblöcke, deren Syntax Safari vor Version 16.4 nicht einlesen kann.
       * @param node - Syntaxknoten einer gebauten JavaScript-Datei.
       */
      function inspect(node: ts.Node) {
        if (ts.isClassStaticBlockDeclaration(node)) incompatible.push(name);
        ts.forEachChild(node, inspect);
      }
      inspect(source);
    }
    assert.ok(scripts > 0, 'Production Build fehlt.');
    assert.deepEqual(
      [...new Set(incompatible)],
      [],
      'Der Build enthält für das Vereins-iPad unlesbare Klassenblöcke.',
    );
  },
);
