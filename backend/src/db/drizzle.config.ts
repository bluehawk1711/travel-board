import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// Drizzle Kit preloads .env. Read the development override independently so
// the local migration command cannot accidentally target that remote URL.
const localUrl =
  process.env.NODE_ENV !== 'production' && existsSync('.env.local')
    ? parse(readFileSync('.env.local')).DATABASE_URL
    : undefined;

export default defineConfig({
  out: './drizzle',
  schema: ['./src/db/schema.ts'],
  dialect: 'postgresql',
  dbCredentials: {
    url: localUrl || process.env.DATABASE_URL || '',
  },
});
