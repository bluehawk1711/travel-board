import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { ProviderUsageMeter } from "../src/providers/provider-usage";

test("paid provider reservations enforce atomic provider and user caps", async () => {
  const database = new PGlite();
  await database.exec(`
    create table provider_monthly_usage (
      provider text not null,
      month_start date not null,
      request_count integer not null default 0,
      day_start date not null,
      daily_request_count integer not null default 0,
      operation_counts jsonb not null default '{}'::jsonb,
      updated_at timestamptz not null default now(),
      primary key (provider, month_start)
    );
    create table provider_user_monthly_usage (
      provider text not null,
      user_id text not null,
      month_start date not null,
      day_start date not null,
      request_count integer not null default 0,
      daily_request_count integer not null default 0,
      operation_counts jsonb not null default '{}'::jsonb,
      updated_at timestamptz not null default now(),
      primary key (provider, user_id, month_start)
    );
  `);
  const pool = {
    connect: async () => ({
      query: (sql: string, values?: unknown[]) =>
        database.query(sql, values ?? []),
      release: () => undefined,
    }),
  } as unknown as Pool;
  let now = new Date("2026-12-07T18:00:00.000Z");
  const meter = new ProviderUsageMeter(pool, () => now);
  const limits = {
    monthlyRequestCap: 5,
    dailyRequestCap: 4,
    userMonthlyRequestCap: 3,
    userDailyRequestCap: 2,
  };

  try {
    assert.equal(
      await meter.reserveRequest("test-provider", "user-a", "suggest", limits),
      true,
    );
    assert.equal(
      await meter.reserveRequest("test-provider", "user-a", "discover", limits),
      true,
    );
    // The per-user daily cap rejects the third request and rolls back the
    // provider-wide reservation made earlier in the same transaction.
    assert.equal(
      await meter.reserveRequest("test-provider", "user-a", "details", limits),
      false,
    );
    const afterUserCap = await database.query<{
      request_count: number;
      daily_request_count: number;
      operation_counts: Record<string, number>;
    }>(
      `select request_count, daily_request_count, operation_counts
       from provider_monthly_usage where provider = 'test-provider'`,
    );
    assert.deepEqual(afterUserCap.rows[0], {
      request_count: 2,
      daily_request_count: 2,
      operation_counts: { suggest: 1, discover: 1 },
    });

    assert.equal(
      await meter.reserveRequest("test-provider", "user-b", "nearby", limits),
      true,
    );
    assert.equal(
      await meter.reserveRequest("test-provider", "user-c", "details", limits),
      true,
    );
    // Provider daily cap is shared across users and provider instances.
    assert.equal(
      await meter.reserveRequest("test-provider", "user-d", "suggest", limits),
      false,
    );
    const afterProviderCap = await database.query<{
      request_count: number;
      operation_counts: Record<string, number>;
    }>(
      `select request_count, operation_counts
       from provider_monthly_usage where provider = 'test-provider'`,
    );
    assert.equal(afterProviderCap.rows[0]?.request_count, 4);
    assert.deepEqual(afterProviderCap.rows[0]?.operation_counts, {
      suggest: 1,
      discover: 1,
      nearby: 1,
      details: 1,
    });

    now = new Date("2026-12-08T02:00:00.000Z");
    assert.equal(
      await meter.reserveRequest("test-provider", "user-a", "details", limits),
      true,
    );
    assert.equal(
      await meter.reserveRequest("test-provider", "user-other", "suggest", limits),
      false,
    );

    const monthlyLimits = {
      monthlyRequestCap: 2,
      dailyRequestCap: 20,
      userMonthlyRequestCap: 1,
      userDailyRequestCap: 20,
    };
    assert.equal(
      await meter.reserveRequest("google", "user-x", "suggest", monthlyLimits),
      true,
    );
    assert.equal(
      await meter.reserveRequest("google", "user-x", "details", monthlyLimits),
      false,
    );
    assert.equal(
      await meter.reserveRequest("google", "user-y", "discover", monthlyLimits),
      true,
    );
    assert.equal(
      await meter.reserveRequest("google", "user-z", "nearby", monthlyLimits),
      false,
    );
  } finally {
    await database.close();
  }
});
