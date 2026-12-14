/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourceRoot = path.resolve(__dirname, '../src');
const config = JSON.parse(readFileSync(path.resolve(__dirname, '../app.json'), 'utf8'));
const hook = readFileSync(path.join(sourceRoot, 'hooks/use-push-registration.ts'), 'utf8');
const helperFile = path.join(sourceRoot, 'lib/push-notification-config.ts');
const helperJs = ts.transpileModule(readFileSync(helperFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const helperExports = {};
vm.runInNewContext(helperJs, { exports: helperExports });
const routingFile = path.join(sourceRoot, 'lib/push-notification-routing.ts');
const routingJs = ts.transpileModule(readFileSync(routingFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const routingExports = {};
vm.runInNewContext(routingJs, { exports: routingExports });

test('the runtime channel matches the native default channel in Expo config', () => {
  const notificationPlugin = config.expo.plugins.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-notifications',
  );
  assert(notificationPlugin, 'expo-notifications config plugin must be present');
  assert.equal(
    notificationPlugin[1].defaultChannel,
    helperExports.PUSH_NOTIFICATION_CHANNEL_ID,
  );
  const options = helperExports.androidPushChannelOptions(3);
  assert.equal(options.name, 'Outscout updates');
  assert.equal(Object.hasOwn(options, 'sound'), false);
});

test('Android creates the channel before token registration and foreground sound is enabled', () => {
  const createChannel = hook.indexOf('setNotificationChannelAsync(');
  const requestToken = hook.indexOf('getExpoPushTokenAsync(');
  assert.notEqual(createChannel, -1, 'Android notification channel must be created');
  assert.notEqual(requestToken, -1, 'Expo push token must be requested');
  assert(createChannel < requestToken, 'channel setup must happen before token registration');
  assert.match(hook, /shouldPlaySound:\s*true/);
  assert.match(hook, /requestPermissionsAsync\(\)/);
});

test('notification taps map chat, board, follower and unknown payloads safely', () => {
  const route = routingExports.pushNotificationRoute;
  assert.deepEqual(JSON.parse(JSON.stringify(route({
    type: 'NEW_CHAT_MESSAGE', targetId: 'conversation-1', targetType: 'CONVERSATION',
  }))), { pathname: '/chat/[id]', params: { id: 'conversation-1' } });
  assert.deepEqual(JSON.parse(JSON.stringify(route({
    type: 'TRIP_REMINDER', targetId: 'board-1', targetType: 'BOARD',
  }))), { pathname: '/board/[id]', params: { id: 'board-1' } });
  assert.deepEqual(JSON.parse(JSON.stringify(route({
    type: 'BOARD_CHECKLIST_CHANGE', targetId: 'board-1', targetType: 'BOARD',
  }))), { pathname: '/board/[id]', params: { id: 'board-1' } });
  assert.deepEqual(JSON.parse(JSON.stringify(route({
    type: 'NEW_FOLLOWER', actorId: 'user-1',
  }))), { pathname: '/user/[id]', params: { id: 'user-1' } });
  assert.equal(route({ type: 'COLLABORATION_INVITATION' }), '/(tabs)/chat');
  assert.equal(route({ type: 'UNRECOGNIZED' }), '/notifications');
  assert.equal(route(null), '/notifications');
});

test('the registration hook handles foreground and cold-start notification responses', () => {
  assert.match(hook, /addNotificationResponseReceivedListener/);
  assert.match(hook, /getLastNotificationResponseAsync/);
  assert.match(hook, /clearLastNotificationResponseAsync/);
  assert.match(hook, /pendingRouteRef/);
});
