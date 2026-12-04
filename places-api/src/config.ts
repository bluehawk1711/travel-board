function integerEnv(name: string, fallback: number, max: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}.`);
  }
  return value;
}

export function databaseUrl() {
  const value = process.env.PLACES_DATABASE_URL;
  if (!value || !/^postgres(ql)?:\/\//.test(value)) {
    throw new Error(
      "PLACES_DATABASE_URL must be a PostgreSQL connection string.",
    );
  }
  return value;
}

export function isLocalCatalogDatabase(connectionString: string) {
  const url = new URL(connectionString);
  return (url.hostname === "127.0.0.1" || url.hostname === "localhost") &&
    url.pathname === "/outscout_places";
}

export function serviceConfig() {
  return {
    databaseUrl: databaseUrl(),
    port: integerEnv("PORT", 4001, 65_535),
    cacheBytes: integerEnv("PLACES_CACHE_MB", 64, 128) * 1024 * 1024,
    internalKey: process.env.PLACES_API_INTERNAL_KEY?.trim() || undefined,
  };
}
