/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the installed Worklets compiler and serialized functions without a device.
const plugin = require.resolve('react-native-worklets/plugin');
const babel = createRequire(plugin)('@babel/core');
const filename = path.resolve(__dirname, '../src/lib/canvas-geometry.ts');
const javascript = ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = babel.transformSync(javascript, {
  filename, configFile: false, babelrc: false, plugins: [plugin],
}).code;
const commonjs = ts.transpileModule(compiled, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const geometry = {};
vm.runInNewContext(commonjs, { exports: geometry, global: { Error }, Error });

function uiFunction(name) {
  const helper = geometry[name];
  assert.equal(typeof helper.__workletHash, 'number', `${name} must compile as a UI worklet`);
  const serialized = vm.runInNewContext('(' + helper.__initData.code + ')');
  return (...args) => serialized.apply({ __closure: helper.__closure }, args);
}

test('drag/resize/pinch clamping executes from serialized worklet code', () => {
  const clamp = uiFunction('clamp');
  assert.equal(clamp(75, 0, 100), 75);
  assert.equal(clamp(-10, 0, 100), 0);
  assert.equal(clamp(120, 0, 100), 100);
  assert.equal(clamp(-80, -50000, 50000), -80);
  assert.equal(clamp(3, 0.16, 2.2), 2.2);
});

test('frame drag snapping runs with the default grid captured on the UI runtime', () => {
  const snap = uiFunction('snap');
  assert.equal(snap(13), 16);
  assert.equal(snap(-13), -16);
  assert.equal(snap(25, 10), 30);
  assert.equal(geometry.snap(13), snap(13));
});
