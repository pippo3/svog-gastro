import ts from 'typescript';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const files = [];

/**
 * Erfasst handgeschriebene TypeScript-Dateien eines ausdrücklich gewählten Quellordners.
 * @param {string} directory - Projektordner ohne Abhängigkeiten oder generierte Build-Ausgaben.
 */
function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) collect(path);
    else if (entry.name.endsWith('.ts')) files.push(path);
  }
}

collect('apps/web/src');
collect('apps/web/test');
for (const path of [
  'apps/api/src/app.ts',
  'apps/api/src/web-assets.ts',
  'apps/api/src/cli.ts',
  'apps/api/src/main.ts',
  'apps/api/src/initial-data.ts',
  'apps/api/test/cli.test.ts',
  'apps/api/test/initial-data.test.ts',
  'deploy/scripts/storage-health.mjs',
  'deploy/tests/operations.test.mjs',
  'deploy/tests/sd-storage.test.mjs',
  'apps/api/test/web-assets.test.ts',
  'tests/e2e/offline.spec.ts',
  'tests/e2e/cache.spec.ts',
  'tests/e2e/application.spec.ts',
  'tests/e2e/server.mjs',
  'tools/measure-web-browser.ts',
  'tools/web-build-metrics.mjs',
  'tools/check-web-docs.mjs',
])
  files.push(resolve(path));

const program = ts.createProgram(files, {
  strict: true,
  allowJs: true,
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.Preserve,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  experimentalDecorators: true,
  skipLibCheck: true,
});
const checker = program.getTypeChecker();
const errors = [];
let functions = 0;

/**
 * Prüft einen Funktionskörper einschließlich Konstruktoren, Getter, Setter und Inline-Callbacks.
 * @param {import('typescript').Node} node - Zu untersuchender AST-Knoten.
 * @param {import('typescript').SourceFile} source - Ursprüngliche handgeschriebene Quelldatei.
 * @remarks Prüft Blockposition, Parameterabdeckung und Rückgabedokumentation, nicht die fachliche Richtigkeit.
 */
function inspect(node, source) {
  if (ts.isFunctionLike(node) && node.body) {
    functions++;
    const start = node.getStart(source);
    const commentStart = source.text.lastIndexOf('/**', start);
    const commentEnd = source.text.indexOf('*/', commentStart) + 2;
    const location = `${source.fileName}:${source.getLineAndCharacterOfPosition(start).line + 1}`;
    const gap = source.text.slice(commentEnd, start);
    const adjacent = /^(?:\s|[\w$]+\s*:)*$/.test(gap);
    if (commentStart < 0 || commentEnd > start || !adjacent) {
      errors.push(`${location}: Deutscher Dokumentationsblock unmittelbar vor der Funktion fehlt.`);
    } else {
      const doc = source.text.slice(commentStart, commentEnd);
      if ((doc.match(/@param\b/g) || []).length !== node.parameters.length) {
        errors.push(`${location}: Genau ein @param je Parameter erforderlich.`);
      }
      for (const parameter of node.parameters) {
        if (
          ts.isIdentifier(parameter.name) &&
          !doc.includes(`@param ${parameter.name.text} `) &&
          !doc.includes(`@param {`)
        ) {
          errors.push(`${location}: @param ${parameter.name.text} fehlt.`);
        }
      }
      const signature = checker.getSignatureFromDeclaration(node);
      const returnType =
        signature && checker.typeToString(checker.getReturnTypeOfSignature(signature));
      if (
        !ts.isConstructorDeclaration(node) &&
        ![
          'void',
          'undefined',
          'Promise<void>',
          'Promise<undefined>',
          'never',
          'Promise<never>',
        ].includes(returnType) &&
        !doc.includes('@returns')
      ) {
        errors.push(`${location}: @returns für ${returnType} fehlt.`);
      }
    }
  }
  ts.forEachChild(
    node,
    /**
     * Setzt die Prüfung für jedes Kind des aktuellen AST-Knotens fort.
     * @param {import('typescript').Node} child - Nächster zu untersuchender Quellknoten.
     */
    (child) => {
      inspect(child, source);
    },
  );
}

for (const file of files) inspect(program.getSourceFile(file), program.getSourceFile(file));
console.log(
  `${functions} Funktionen in ${files.length} Dateien geprüft; ${errors.length} Dokumentationsfehler.`,
);
for (const error of errors) console.error(error);
if (errors.length) process.exitCode = 1;
