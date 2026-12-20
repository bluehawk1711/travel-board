/* global __dirname */
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const appRequire = createRequire(path.join(root, 'package.json'));
assert(Object.hasOwn(manifest.dependencies, 'zustand'), 'zustand must remain a direct mobile dependency');
assert(appRequire.resolve('zustand'), 'zustand must resolve from the mobile application root');
for (const store of ['auth-store.ts', 'onboarding-store.ts']) {
  const sourcePath = path.join(root, 'src', 'lib', store);
  assert(existsSync(sourcePath), `${store} must exist`);
  assert.match(readFileSync(sourcePath, 'utf8'), /from ['"]zustand['"]/, `${store} must import the installed zustand package`);
}
const expoRequire = createRequire(appRequire.resolve('expo/package.json'));
const autolinkingPackage = expoRequire.resolve('expo-modules-autolinking/package.json');
const autolinkingCli = path.join(path.dirname(autolinkingPackage), 'bin/expo-modules-autolinking.js');
const platform = process.argv[2] ?? 'android';
assert(['android', 'apple'].includes(platform), 'Choose android or apple');
const resolved = spawnSync(process.execPath, [autolinkingCli, 'resolve', '--platform', platform, '--json'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 10 * 1024 * 1024,
});
assert.equal(resolved.status, 0, resolved.stderr || 'Expo autolinking failed');
const modules = new Set(JSON.parse(resolved.stdout).modules.map((module) => module.packageName));

let checked = 0;
for (const name of Object.keys(manifest.dependencies)) {
  const packageDirectory = path.join(root, 'node_modules', name);
  assert(existsSync(packageDirectory), `${name} is declared but not installed`);
  const moduleFile = path.join(packageDirectory, 'expo-module.config.json');
  if (!existsSync(moduleFile)) continue;
  const config = JSON.parse(readFileSync(moduleFile, 'utf8'));
  if (!config.platforms?.includes(platform)) continue;
  assert(modules.has(name), `${name} is installed but missing from ${platform} native autolinking`);
  checked++;
}
assert(modules.has('expo-print'), 'The native build must include expo-print');
assert(modules.has('expo-sharing'), 'The native build must include expo-sharing');

// These optional features must never prevent the router from importing a screen.
const deferredPackages = new Set(['expo-print', 'expo-sharing']);
function checkSources(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) { checkSources(filename); continue; }
    if (!/\.tsx?$/.test(entry.name)) continue;
    const source = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
    for (const statement of source.statements) {
      if (ts.isImportDeclaration(statement) && !statement.importClause?.isTypeOnly) {
        assert(!deferredPackages.has(statement.moduleSpecifier.text), `${filename} must load optional print/share modules inside their action`);
      }
    }
    if (filename.includes(path.sep + 'app' + path.sep) && entry.name.endsWith('.tsx')) {
      const defaultExport = source.statements.some((statement) =>
        ts.isExportAssignment(statement) || statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword) ||
        ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause) &&
          statement.exportClause.elements.some((element) => element.name.text === 'default'));
      assert(defaultExport, `${filename} needs a default route component`);
    }
  }
}
checkSources(path.join(root, 'src'));
console.log(`Verified zustand manifest and runtime resolution, plus ${checked} direct Expo native dependencies for ${platform}, including printing and sharing. Route exports and deferred PDF imports passed.`);
