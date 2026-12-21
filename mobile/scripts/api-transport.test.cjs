const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadApi } = require('./api-harness.cjs');
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

test('email and Google sign-in send session device metadata with their credentials', async () => {
  const calls = [];
  const client = loadApi(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return json({ accessToken: 'access', refreshToken: 'refresh', user: { id: 'user' } });
  });

  await client.api.login('traveler@example.test', 'test-password');
  await client.api.register('traveler@example.test', 'test-password');
  await client.api.googleMobile('test-google-id-token');

  assert.deepEqual(calls.map(({ url }) => new URL(url).pathname), [
    '/auth/login', '/auth/register', '/auth/google/mobile',
  ]);
  assert.equal(calls[0].body.email, 'traveler@example.test');
  assert.equal(calls[0].body.password, 'test-password');
  assert.equal(calls[1].body.email, 'traveler@example.test');
  assert.equal(calls[1].body.username, undefined);
  assert.equal(calls[2].body.idToken, 'test-google-id-token');
  for (const { body } of calls) {
    assert.equal(body.deviceName, 'Transport test browser');
    assert.equal(body.platform, 'web');
  }
});

test('a gateway failure during token refresh preserves the stored session', async () => {
  const client = loadApi(async (url) => json({}, url.endsWith('/auth/refresh') ? 502 : 401));
  await client.saveTokens('expired-access', 'valid-refresh');
  await assert.rejects(client.api.me(), (error) => error.status === 502);
  assert.equal(await client.getRefreshToken(), 'valid-refresh');
});

test('a network failure during token refresh preserves the stored session', async () => {
  const client = loadApi(async (url) => {
    if (url.endsWith('/auth/refresh')) throw new TypeError('offline');
    return json({}, 401);
  });
  await client.saveTokens('expired-access', 'valid-refresh');
  await assert.rejects(client.api.me(), /offline/);
  assert.equal(await client.getRefreshToken(), 'valid-refresh');
});

test('an invalid refresh token revokes local credentials', async () => {
  const client = loadApi(async () => json({}, 401));
  await client.saveTokens('expired-access', 'invalid-refresh');
  await assert.rejects(client.api.me(), (error) => error.status === 401);
  assert.equal(await client.getRefreshToken(), null);
});

test('multipart uploads refresh authentication and retain their multipart boundary', async () => {
  const calls = [];
  const client = loadApi(async (url, init) => {
    calls.push({ url, ...init, headers: { ...init.headers } });
    if (url.endsWith('/auth/refresh')) return json({ accessToken: 'new-access', refreshToken: 'new-refresh' });
    if (calls.length === 1) return json({}, 401);
    return json({ url: '/uploads/photo.webp' });
  });
  await client.saveTokens('expired-access', 'valid-refresh');
  const result = await client.api.uploadImage({ uri: 'file:///image.jpg', name: 'image.jpg', type: 'image/jpeg' });
  assert.equal(result.url, 'http://api.example.test/uploads/photo.webp');
  assert.equal(calls.length, 3);
  assert(calls[0].body instanceof FormData);
  assert.equal(calls[2].body, calls[0].body);
  assert.equal(calls[2].headers.Authorization, 'Bearer new-access');
  assert.equal(calls[2].headers['Content-Type'], undefined);
  for (const call of calls) assert.equal(call.headers['ngrok-skip-browser-warning'], '1');
});

test('plain-text ngrok upstream errors use the shared recovery message', async () => {
  const client = loadApi(async () => new Response('ERR_NGROK_8012', { status: 502 }), 'https://fixture.ngrok-free.dev');
  await assert.rejects(client.api.getCatalogPlaces({ destination: 'Amber fort', limit: 20 }),
    (error) => error.status === 502 && error.message === 'tunnel-offline');
});

test('coordinate-free provider discover results remain visible and can resolve Details on selection', async () => {
  const calls = [];
  const client = loadApi(async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/places/catalog/provider/discover')) {
      return json({
        provider: 'google',
        attribution: ['Google Maps'],
        items: [{
          reference: { provider: 'google', providerId: 'poi_1', providerType: 'poi' },
          name: 'Jaipur Coffee House',
          location: null,
          formattedAddress: 'Jaipur, Rajasthan',
          locality: 'Jaipur',
          region: 'Rajasthan',
          country: 'India',
          countryCodeIso2: 'IN',
          categories: ['Coffee shop'],
          attribution: ['Google Maps'],
        }],
      });
    }
    if (url.endsWith('/places/catalog/provider/details')) {
      return json({
        reference: { provider: 'google', providerId: 'poi_1', providerType: 'poi' },
        name: 'Jaipur Coffee House',
        location: { latitude: 26.9124, longitude: 75.7873 },
        formattedAddress: 'Jaipur, Rajasthan, India',
        categories: ['Coffee shop'],
        attribution: ['Google Maps'],
      });
    }
    return json({ items: [], nextOffset: null });
  });

  const response = await client.api.getCatalogPlaces({ q: 'coffee Jaipur', limit: 5 });
  assert.equal(response.items.length, 1);
  assert.equal(response.items[0].coordinatesAvailable, false);
  assert.equal(client.asPlaceResult(response.items[0]).location, null);

  const suggestion = response.items[0];
  const details = await client.api.getProviderPlaceDetails(
    suggestion.providerReference,
    suggestion.providerReference.sessionId,
  );
  assert.deepEqual(JSON.parse(JSON.stringify(details.location)), { latitude: 26.9124, longitude: 75.7873 });
  assert.equal(calls.at(-1).url.endsWith('/places/catalog/provider/details'), true);
});
