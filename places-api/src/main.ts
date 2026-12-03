import { createApp } from "./app";
import { Catalog } from "./catalog";
import { serviceConfig } from "./config";
import { createDatabase } from "./db/connection";

async function main() {
  const config = serviceConfig();
  const { db, pool } = createDatabase(config.databaseUrl);
  const management = config.internalKey ? { db, key: config.internalKey } : undefined;
  const app = createApp(new Catalog(db, config.cacheBytes), true, management);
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
