import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";

export type PaidPlacesOperation = "suggest" | "discover" | "nearby" | "details";
const MAX_POSTGRES_INTEGER = 2_147_483_647;

export interface ProviderUsageLimits {
  monthlyRequestCap: number;
  dailyRequestCap: number;
  userMonthlyRequestCap: number;
  userDailyRequestCap: number;
}

function isPositiveSafeInteger(value: number) {
  return (
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_POSTGRES_INTEGER
  );
}

/**
 * Reserves paid requests transactionally in Postgres so limits are shared by
 * Places API instances. The request is charged before the provider is called.
 */
export class ProviderUsageMeter {
  private cleanedThroughMonth = "";

  constructor(
    private readonly pool: Pool,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async reserveRequest(
    provider: string,
    userId: string,
    operation: PaidPlacesOperation,
    limits: ProviderUsageLimits,
  ): Promise<boolean> {
    if (
      !/^[a-z][a-z0-9-]{0,30}$/.test(provider) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(userId) ||
      !["suggest", "discover", "nearby", "details"].includes(operation) ||
      !Object.values(limits).every(isPositiveSafeInteger)
    ) {
      return false;
    }

    const now = this.clock();
    const monthStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const dayStart = now.toISOString().slice(0, 10);
    const userScope = createHash("sha256").update(userId).digest("hex");
    const client = await this.pool.connect();
    let transactionOpen = false;
    try {
      await this.removeExpiredUserUsage(client, monthStart);
      await client.query("begin");
      transactionOpen = true;

      const providerReservation = await client.query(
        `insert into provider_monthly_usage
           (provider, month_start, request_count, day_start, daily_request_count, operation_counts, updated_at)
         values ($1, $2::date, 1, $3::date, 1, jsonb_build_object($4::text, 1), now())
         on conflict (provider, month_start) do update
         set request_count = provider_monthly_usage.request_count + 1,
             day_start = $3::date,
             daily_request_count = case
               when provider_monthly_usage.day_start = $3::date
                 then provider_monthly_usage.daily_request_count + 1
               else 1
             end,
             operation_counts = jsonb_set(
               provider_monthly_usage.operation_counts,
               array[$4::text],
               to_jsonb(coalesce((provider_monthly_usage.operation_counts ->> $4::text)::integer, 0) + 1),
               true
             ),
             updated_at = now()
         where provider_monthly_usage.request_count < $5
           and case
             when provider_monthly_usage.day_start = $3::date
               then provider_monthly_usage.daily_request_count
             else 0
           end < $6
         returning request_count`,
        [
          provider,
          monthStart,
          dayStart,
          operation,
          limits.monthlyRequestCap,
          limits.dailyRequestCap,
        ],
      );
      if (providerReservation.rowCount !== 1) {
        await client.query("rollback");
        transactionOpen = false;
        return false;
      }

      const userReservation = await client.query(
        `insert into provider_user_monthly_usage
           (provider, user_id, month_start, day_start, request_count, daily_request_count, operation_counts, updated_at)
         values ($1, $2, $3::date, $4::date, 1, 1, jsonb_build_object($5::text, 1), now())
         on conflict (provider, user_id, month_start) do update
         set request_count = provider_user_monthly_usage.request_count + 1,
             day_start = $4::date,
             daily_request_count = case
               when provider_user_monthly_usage.day_start = $4::date
                 then provider_user_monthly_usage.daily_request_count + 1
               else 1
             end,
             operation_counts = jsonb_set(
               provider_user_monthly_usage.operation_counts,
               array[$5::text],
               to_jsonb(coalesce((provider_user_monthly_usage.operation_counts ->> $5::text)::integer, 0) + 1),
               true
             ),
             updated_at = now()
         where provider_user_monthly_usage.request_count < $6
           and case
             when provider_user_monthly_usage.day_start = $4::date
               then provider_user_monthly_usage.daily_request_count
             else 0
           end < $7
         returning request_count`,
        [
          provider,
          userScope,
          monthStart,
          dayStart,
          operation,
          limits.userMonthlyRequestCap,
          limits.userDailyRequestCap,
        ],
      );
      if (userReservation.rowCount !== 1) {
        await client.query("rollback");
        transactionOpen = false;
        return false;
      }

      await client.query("commit");
      transactionOpen = false;
      return true;
    } catch (error) {
      if (transactionOpen) await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async removeExpiredUserUsage(client: PoolClient, monthStart: string) {
    if (this.cleanedThroughMonth === monthStart) return;
    await client.query(
      "delete from provider_user_monthly_usage where month_start < $1::date",
      [monthStart],
    );
    this.cleanedThroughMonth = monthStart;
  }
}
