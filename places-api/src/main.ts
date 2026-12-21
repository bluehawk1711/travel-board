import { createApp } from "./app";
import { Catalog } from "./catalog";
import { createReadStream, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { isLocalCatalogDatabase, serviceConfig } from "./config";
import { createDatabase } from "./db/connection";
import { GooglePlacesProvider } from "./providers/google";
import { ProviderUsageMeter } from "./providers/provider-usage";
import { registerProviderUsageDiagnostics } from "./providers/usage-diagnostics";
import { WikipediaGeoSearch } from "./wikipedia";

async function main() {
  const config = serviceConfig();
  const { db, pool } = createDatabase(config.databaseUrl);
  const management = config.internalKey
    ? { db, key: config.internalKey }
    : undefined;
  const usageMeter = new ProviderUsageMeter(pool);
  const providerGateways = [];
  const google =
    config.google.enabled && config.google.apiKey && config.internalKey
      ? {
          provider: new GooglePlacesProvider({
            apiKey: config.google.apiKey,
            reserveRequest: (userId, operation) =>
              usageMeter.reserveRequest("google", userId, operation, {
                monthlyRequestCap: config.google.monthlyRequestCap,
                dailyRequestCap: config.google.dailyRequestCap,
                userMonthlyRequestCap: config.google.userMonthlyRequestCap,
                userDailyRequestCap: config.google.userDailyRequestCap,
              }),
          }),
          key: config.internalKey,
        }
      : undefined;
  if (google) providerGateways.push(google);
  const app = createApp(
    new Catalog(
      db,
      new WikipediaGeoSearch({ userAgent: process.env.WIKIMEDIA_USER_AGENT }),
    ),
    true,
    management,
    providerGateways,
    config.routing,
  );
  app.log.info(
    {
      routing: {
        suggest: config.routing.suggest ?? null,
        discover: config.routing.discover ?? null,
        nearby: config.routing.nearby ?? null,
      },
      google: {
        enabled: config.google.enabled,
        gatewayReady: Boolean(google),
      },
    },
    "Places provider configuration loaded",
  );
  if (config.internalKey) {
    registerProviderUsageDiagnostics(app, pool, config.internalKey);
  }
  if (
    process.env.NODE_ENV !== "production" &&
    isLocalCatalogDatabase(config.databaseUrl)
  ) {
    const photos = resolve(__dirname, "../../tmp/places-import");
    app.get<{ Params: { file: string } }>(
      "/dev-photos/:file",
      (request, reply) => {
        const file = request.params.file;
        if (!/^Q\d+\.webp$/.test(file) || !existsSync(join(photos, file))) {
          return reply.code(404).send();
        }
        return reply
          .type("image/webp")
          .send(createReadStream(join(photos, file)));
      },
    );
  }
  pool.on("error", () =>
    app.log.warn("An idle Places database connection was lost."),
  );
  app.addHook("onClose", () => pool.end());

  try {
    await app.listen({ host: "0.0.0.0", port: config.port });
  } catch (error) {
    await app.close();
    throw error;
  }
  function stop() {
    void app.close().catch(() => {
      process.exitCode = 1;
    });
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

void main().catch((error: unknown) => {
  console.error(
    "Places API failed to start:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
});
