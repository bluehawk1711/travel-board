/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

// Execute the real TypeScript helper with native bridges stubbed. No device or Metro required.
const source = ts.transpileModule(
  readFileSync(path.join(__dirname, '../src/lib/trip-pdf.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

function loadPdf({ print = false, sharing = false, platform = 'android' } = {}) {
  const loaded = [];
  const calls = [];
  const exports = {};
  const native = {
    'expo-print': {
      printAsync: async (options) => { calls.push(['print', options]); },
      printToFileAsync: async (options) => { calls.push(['file', options]); return { uri: 'file:///trip.pdf' }; },
    },
    'expo-sharing': {
      isAvailableAsync: async () => sharing,
      shareAsync: async (uri, options) => { calls.push(['share', uri, options]); },
    },
  };
  const requireStub = (name) => {
    if (name === 'react-native') return { Platform: { OS: platform } };
    if (name === 'expo') return {
      requireOptionalNativeModule: (module) =>
        module === 'ExpoPrint' ? (print ? {} : null) : (sharing ? {} : null),
    };
    if (name === '@travel-board/shared') return {
      formatMinor: (value, currency) => `${currency} ${value}`,
      UI_MESSAGES: { BOARDS: { PDF_REQUIRES_UPDATE: 'native-update-required' } },
    };
    loaded.push(name);
    assert(native[name], `Unexpected dependency ${name}`);
    if (name === 'expo-print') assert(print || platform === 'web', 'Missing native print was imported');
    if (name === 'expo-sharing') assert(sharing, 'Missing native sharing was imported');
    return native[name];
  };
  vm.runInNewContext(source, { exports, require: requireStub });
  return { pdf: exports, loaded, calls };
}

const plan = {
  title: 'Jaipur <trip>', destination: 'Jaipur', description: 'Private & safe',
  days: [], entries: [], travelers: [],
};

test('missing printing cannot break route import and export returns the update message', async () => {
  const { pdf, loaded } = loadPdf();
  assert.equal(pdf.canPrintTripPdf(), false);
  assert.deepEqual(loaded, []);
  await assert.rejects(pdf.exportTripPdf(plan), /native-update-required/);
  assert.deepEqual(loaded, []);
});

test('printing and sharing load only during PDF export', async () => {
  const { pdf, loaded, calls } = loadPdf({ print: true, sharing: true });
  assert.equal(pdf.canPrintTripPdf(), true);
  assert.deepEqual(loaded, []);
  await pdf.exportTripPdf(plan);
  assert.deepEqual(loaded, ['expo-print', 'expo-sharing']);
  assert.deepEqual(calls.map(([kind]) => kind), ['file', 'share']);
  assert.equal(calls[1][1], 'file:///trip.pdf');
  assert.match(calls[0][1].html, /Jaipur &lt;trip&gt;/);
});

test('missing sharing falls back to native printing', async () => {
  const { pdf, loaded, calls } = loadPdf({ print: true });
  await pdf.exportTripPdf(plan);
  assert.deepEqual(loaded, ['expo-print']);
  assert.deepEqual(calls.map(([kind]) => kind), ['print']);
});

test('web export uses browser printing without native bridge modules', async () => {
  const { pdf, loaded, calls } = loadPdf({ platform: 'web' });
  assert.equal(pdf.canPrintTripPdf(), true);
  await pdf.exportTripPdf(plan);
  assert.deepEqual(loaded, ['expo-print']);
  assert.deepEqual(calls.map(([kind]) => kind), ['print']);
});
