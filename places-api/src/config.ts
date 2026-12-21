function integerEnv(name: string, fallback: number, max: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}.`);
  }
  return value;
}

const MAX_POSTGRES_INTEGER = 2_147_483_647;
const DEFAULT_TOMTOM_LIMITS = {
  monthlyRequestCap: 15_000,
  dailyRequestCap: 500,
  userMonthlyRequestCap: 3_000,
  userDailyRequestCap: 100,
} as const;

function optionalUsageCap(name: string, fallback: number) {
  const configured = process.env[name]?.trim();
  if (!configured) return fallback;
  const value = Number(configured);
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > MAX_POSTGRES_INTEGER
  ) {
    throw new Error(
      `${name} must be an integer between 1 and ${MAX_POSTGRES_INTEGER}.`,
    );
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
  return (
    (url.hostname === "127.0.0.1" || url.hostname === "localhost") &&
    url.pathname === "/outscout_places"
  );
}

export function serviceConfig() {
  const tomtomKey = process.env.TOMTOM_API_KEY?.trim();
  const tomtomLimits = {
    monthlyRequestCap: optionalUsageCap(
      "TOMTOM_MONTHLY_REQUEST_CAP",
      DEFAULT_TOMTOM_LIMITS.monthlyRequestCap,
    ),
    dailyRequestCap: optionalUsageCap(
      "TOMTOM_DAILY_REQUEST_CAP",
      DEFAULT_TOMTOM_LIMITS.dailyRequestCap,
    ),
    userMonthlyRequestCap: optionalUsageCap(
      "TOMTOM_USER_MONTHLY_REQUEST_CAP",
      DEFAULT_TOMTOM_LIMITS.userMonthlyRequestCap,
    ),
    userDailyRequestCap: optionalUsageCap(
      "TOMTOM_USER_DAILY_REQUEST_CAP",
      DEFAULT_TOMTOM_LIMITS.userDailyRequestCap,
    ),
  };
  const googleKey = process.env.GOOGLE_PLACES_NEW_API_KEY?.trim();
  const googleCap = Number(
    process.env.GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP ?? 0,
  );
  const googleDailyCap = Number(
    process.env.GOOGLE_PLACES_NEW_DAILY_REQUEST_CAP ?? 0,
  );
  const googleUserMonthlyCap = Number(
    process.env.GOOGLE_PLACES_NEW_USER_MONTHLY_REQUEST_CAP ?? 0,
  );
  const googleUserDailyCap = Number(
    process.env.GOOGLE_PLACES_NEW_USER_DAILY_REQUEST_CAP ?? 0,
  );
  const validCaps = (...caps: number[]) =>
    caps.every(
      (cap) =>
        Number.isSafeInteger(cap) && cap > 0 && cap <= MAX_POSTGRES_INTEGER,
    );
  const tomtomEnabled =
    process.env.TOMTOM_ENABLED === "true" &&
    Boolean(tomtomKey);
  const googleEnabled =
    process.env.GOOGLE_PLACES_NEW_ENABLED === "true" &&
    process.env.GOOGLE_PLACES_NEW_TERMS_VERIFIED === "true" &&
    process.env.GOOGLE_PLACES_NEW_RETENTION_VERIFIED === "true" &&
    process.env.GOOGLE_PLACES_NEW_DISPLAY_VERIFIED === "true" &&
    process.env.GOOGLE_PLACES_NEW_BILLING_LIMIT_CONFIGURED === "true" &&
    Boolean(process.env.PLACES_API_INTERNAL_KEY?.trim()) &&
    Boolean(googleKey) &&
    validCaps(
      googleCap,
      googleDailyCap,
      googleUserMonthlyCap,
      googleUserDailyCap,
    );
  const providerRoute = (
    variable: string,
    allowed: readonly string[],
    aliases: readonly string[] = [],
  ): string | undefined => {
    const configured = [variable, ...aliases]
      .map((name) => ({
        name,
        value: process.env[name]?.trim().toLowerCase(),
      }))
      .filter(
        (entry): entry is { name: string; value: string } =>
          Boolean(entry.value),
      );
    if (!configured.length) return undefined;
    if (configured.some((entry) => entry.value !== configured[0].value)) {
      throw new Error(
        `${variable} conflicts with ${configured
          .map((entry) => entry.name)
          .join(", ")}.`,
      );
    }
    const value = configured[0].value;
    if (!allowed.includes(value)) {
      throw new Error(`${variable} must be one of: ${allowed.join(", ")}.`);
    }
    if (
      (value === "google" && !googleEnabled) ||
      (value === "tomtom" && !tomtomEnabled)
    ) {
      throw new Error(
        `${variable} requires the selected provider to be enabled.`,
      );
    }
    if (value === "tomtom" && !process.env.PLACES_API_INTERNAL_KEY?.trim()) {
      throw new Error(`${variable} requires PLACES_API_INTERNAL_KEY.`);
    }
    return value;
  };
  return {
    databaseUrl: databaseUrl(),
    port: integerEnv("PORT", 4001, 65_535),
    cacheBytes: integerEnv("PLACES_CACHE_MB", 64, 128) * 1024 * 1024,
    internalKey: process.env.PLACES_API_INTERNAL_KEY?.trim() || undefined,
    tomtom: {
      enabled: tomtomEnabled,
      apiKey: tomtomEnabled ? tomtomKey : undefined,
      ...tomtomLimits,
    },
    google: {
      enabled: googleEnabled,
      apiKey: googleEnabled ? googleKey : undefined,
      monthlyRequestCap: googleEnabled ? googleCap : 0,
      dailyRequestCap: googleEnabled ? googleDailyCap : 0,
      userMonthlyRequestCap: googleEnabled ? googleUserMonthlyCap : 0,
      userDailyRequestCap: googleEnabled ? googleUserDailyCap : 0,
    },
    routing: {
      suggest: providerRoute("PLACES_SUGGEST_PROVIDER", [
        "google",
        "tomtom",
      ]),
      discover: providerRoute(
        "PLACES_DISCOVER_PROVIDER",
        ["google", "tomtom"],
        ["PLACES_DISCOVERY_PROVIDER"],
      ),
      // TomTom's current adapter has no Nearby operation.
      nearby: providerRoute("PLACES_NEARBY_PROVIDER", ["google"]),
    },
  };
}
