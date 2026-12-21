function integerEnv(name: string, fallback: number, max: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}.`);
  }
  return value;
}

const MAX_POSTGRES_INTEGER = 2_147_483_647;
const DEFAULT_GOOGLE_LIMITS = {
  monthlyRequestCap: 15_000,
  dailyRequestCap: 500,
  userMonthlyRequestCap: 3_000,
  userDailyRequestCap: 100,
} as const;

function optionalUsageCap(name: string, fallback: number) {
  const configured = process.env[name]?.trim();
  if (!configured || configured === "0") return fallback;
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
  const internalKey = process.env.PLACES_API_INTERNAL_KEY?.trim() || undefined;
  const googleKey = process.env.GOOGLE_PLACES_NEW_API_KEY?.trim();
  const googleLimits = {
    monthlyRequestCap: optionalUsageCap(
      "GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP",
      DEFAULT_GOOGLE_LIMITS.monthlyRequestCap,
    ),
    dailyRequestCap: optionalUsageCap(
      "GOOGLE_PLACES_NEW_DAILY_REQUEST_CAP",
      DEFAULT_GOOGLE_LIMITS.dailyRequestCap,
    ),
    userMonthlyRequestCap: optionalUsageCap(
      "GOOGLE_PLACES_NEW_USER_MONTHLY_REQUEST_CAP",
      DEFAULT_GOOGLE_LIMITS.userMonthlyRequestCap,
    ),
    userDailyRequestCap: optionalUsageCap(
      "GOOGLE_PLACES_NEW_USER_DAILY_REQUEST_CAP",
      DEFAULT_GOOGLE_LIMITS.userDailyRequestCap,
    ),
  };
  const googleEnabled =
    process.env.GOOGLE_PLACES_NEW_ENABLED === "true" &&
    Boolean(internalKey) &&
    Boolean(googleKey);
  const providerRoute = (
    variable: string,
    aliases: readonly string[] = [],
  ): string | undefined => {
    // Only Google is supported. Removed provider route values fall back to Google.
    const values = [variable, ...aliases]
      .map((name) => process.env[name]?.trim().toLowerCase())
      .filter((value): value is string => Boolean(value));
    if (!values.includes("google")) {
      return googleEnabled ? "google" : undefined;
    }
    if (!googleEnabled) {
      throw new Error(
        `${variable} requires the selected provider to be enabled.`,
      );
    }
    return "google";
  };
  return {
    databaseUrl: databaseUrl(),
    port: integerEnv("PORT", 4001, 65_535),
    internalKey,
    google: {
      enabled: googleEnabled,
      apiKey: googleEnabled ? googleKey : undefined,
      ...(googleEnabled
        ? googleLimits
        : {
            monthlyRequestCap: 0,
            dailyRequestCap: 0,
            userMonthlyRequestCap: 0,
            userDailyRequestCap: 0,
          }),
    },
    routing: {
      suggest: providerRoute("PLACES_SUGGEST_PROVIDER"),
      discover: providerRoute("PLACES_DISCOVER_PROVIDER", [
        "PLACES_DISCOVERY_PROVIDER",
      ]),
      nearby: providerRoute("PLACES_NEARBY_PROVIDER"),
    },
  };
}
