/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/components/panelui/select-position.ts');
const javascript = ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const geometry = {};
vm.runInNewContext(javascript, { exports: geometry });
const position = (overrides = {}) => geometry.selectPosition({
  anchor: { x: 24, y: 100, width: 280, height: 48 },
  viewport: { width: 390, top: 24, bottom: 800 },
  listHeight: 200,
  width: 280,
  offset: 8,
  ...overrides,
});

test('menu anchors below the field when its options fit', () => {
  const menu = position();
  assert.equal(menu.top, 156);
  assert.equal(menu.left, 24);
  assert.equal(menu.width, 280);
});

test('menu opens above a field close to the bottom of the screen', () => {
  const menu = position({ anchor: { x: 24, y: 700, width: 280, height: 48 } });
  assert.equal(menu.top, 492);
});

test('keyboard-visible bounds keep the menu above the keyboard', () => {
  const menu = position({
    viewport: { width: 390, top: 24, bottom: 380 },
    anchor: { x: 24, y: 300, width: 280, height: 48 },
    listHeight: 640,
  });
  assert.equal(menu.maxHeight, 340);
  assert.ok(menu.top >= 32);
  assert.ok(menu.top + menu.maxHeight <= 372);
});

test('oversized menus stay within landscape and horizontal safe edges', () => {
  const menu = position({
    viewport: { width: 320, top: 20, bottom: 270 },
    anchor: { x: 300, y: 190, width: 280, height: 48 },
    listHeight: 1000,
    width: 600,
  });
  assert.equal(menu.left, 8);
  assert.equal(menu.width, 304);
  assert.ok(menu.top >= 28);
  assert.ok(menu.top + menu.maxHeight <= 262);
});

test('a list remains bounded before its first measured layout', () => {
  const menu = position({ listHeight: 0 });
  assert.ok(menu.top >= 32);
  assert.ok(menu.top + menu.maxHeight <= 792);
});

test('short filtered results can return below the field', () => {
  const menu = position({
    anchor: { x: 24, y: 650, width: 280, height: 48 },
    listHeight: 48,
  });
  assert.equal(menu.top, 706);
});

test('landscape cutouts constrain the menu on both sides', () => {
  const menu = position({
    viewport: { width: 800, top: 0, bottom: 360, left: 48, right: 44 },
    anchor: { x: 0, y: 70, width: 780, height: 48 },
    width: 780,
  });
  assert.equal(menu.left, 56);
  assert.equal(menu.width, 692);
});
