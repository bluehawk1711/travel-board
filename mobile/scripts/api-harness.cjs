/* global __dirname */
// Node-only transport fixture: no native modules, UI, Metro or device required.
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function evaluate(filename, globals = {}) {
  const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, ...globals }, { filename });
  return exports;
}

function loadApi(fetchRequest, origin = 'http://api.example.test') {
  const shared = {
    ...evaluate(path.resolve(__dirname, '../../shared/travel-workspace-client.ts')),
    ...evaluate(path.resolve(__dirname, '../../shared/collaboration.ts')),
    UI_MESSAGES: { COMMON: { API_UNAVAILABLE: 'unavailable', API_TUNNEL_OFFLINE: 'tunnel-offline' } },
  };
  const imports = {
    'expo-secure-store': {},
    'react-native': { Platform: { OS: 'web' } },
    '@travel-board/shared': shared,
    './api-url-store': { apiUrlReady: Promise.resolve(), getApiUrl: () => origin },
    './device-info': {
      getSessionDeviceMeta: () => ({ deviceName: 'Transport test browser', platform: 'web' }),
    },
    './logger': { logger: { error() {}, warn() {} } },
    './development-photo': evaluate(path.resolve(__dirname, '../src/lib/development-photo.ts')),
    './uuid': evaluate(path.resolve(__dirname, '../src/lib/uuid.ts')),
  };
  return evaluate(path.resolve(__dirname, '../src/lib/api.ts'), {
    require(name) {
      if (!(name in imports)) throw new Error('Unexpected native or module dependency: ' + name);
      return imports[name];
    },
    fetch: fetchRequest, URL, URLSearchParams, FormData, setTimeout, clearTimeout,
  });
}

module.exports = { loadApi };
