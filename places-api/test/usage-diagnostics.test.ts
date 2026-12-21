import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app";
import { registerProviderUsageDiagnostics } from "../src/providers/usage-diagnostics";

test("provider usage diagnostics require service auth and omit user scopes", async () => {
  const app = createApp({} as never);
  const queries: string[] = [];
  const pool = {
    query: async (query: string) => {
      queries.push(query);
      return {
        rows: [
          {
            provider: "google",
            month_start: "2026-12-01",
            day_start: "2026-12-07",
            request_count: 12,
            daily_request_count: 4,
            operation_counts: { suggest: 8, details: 4 },
          },
        ],
      };
    },
  };
  registerProviderUsageDiagnostics(app, pool as never, "internal-key");
  await app.ready();
  try {
    const denied = await app.inject({
      method: "GET",
      url: "/internal/usage/providers",
    });
    assert.equal(denied.statusCode, 401);

    const response = await app.inject({
      method: "GET",
      url: "/internal/usage/providers",
      headers: { authorization: "Bearer internal-key" },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.deepEqual(response.json(), {
      items: [
        {
          provider: "google",
          monthStart: "2026-12-01",
          trackedDay: "2026-12-07",
          monthlyRequestCount: 12,
          dailyRequestCount: 4,
          operationCounts: { suggest: 8, details: 4 },
        },
      ],
      metric: "request_count",
      monetaryCostIncluded: false,
    });
    assert.doesNotMatch(queries[0] ?? "", /provider_user_monthly_usage|user_id/i);
  } finally {
    await app.close();
  }
});
