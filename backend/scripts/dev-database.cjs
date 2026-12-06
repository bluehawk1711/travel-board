// Resolve the same database as Nest, without printing credentials.
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { parse } = require('dotenv');
const { Client } = require('pg');

async function main() {
  const root = path.resolve(__dirname, '..');
  const production = process.env.NODE_ENV === 'production';
  const files = production ? ['.env'] : ['.env', '.env.local'];
  const settings = Object.assign({}, ...files.map((file) => path.join(root, file))
    .filter(existsSync).map((file) => parse(readFileSync(file))), process.env);
  const url = new URL(settings.DATABASE_URL || '');
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Invalid database URL');
  const managedLocal = !production && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    && url.port === '55432' && url.pathname === '/outscout_app';
  if (process.argv[2] === 'inspect') {
    console.log(JSON.stringify({ managedLocal }));
    return;
  }
  const client = new Client({
    connectionString: settings.DATABASE_URL,
    connectionTimeoutMillis: 4000,
    query_timeout: 4000,
  });
  try {
    await client.connect();
    await client.query('select 1');
    console.log(JSON.stringify({ managedLocal, ready: true }));
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ready: false, error: error.code || error.name }));
  process.exitCode = 1;
});
