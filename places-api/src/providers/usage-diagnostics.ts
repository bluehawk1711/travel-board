import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { verifyInternalKey } from "../management";

interface ProviderUsageRow {
  provider: string;
  month_start: string;
  day_start: string;
  request_count: number;
  daily_request_count: number;
  operation_counts: Record<string, number>;
}

/** Internal operational view. It deliberately excludes per-user usage rows. */
export function registerProviderUsageDiagnostics(
  app: FastifyInstance,
  pool: Pool,
  internalKey: string,
) {
  app.get(
    "/internal/usage/providers",
    {
      preHandler: async (request, reply) => {
        const supplied = request.headers.authorization?.match(
          /^Bearer\s+(.+)$/i,
        )?.[1];
        if (!verifyInternalKey(internalKey, supplied)) {
          return reply.code(401).send({
            message: "Provider diagnostics require service authentication.",
          });
        }
      },
      onSend: (_request, reply, payload, done) => {
        reply.header("Cache-Control", "no-store");
        done(null, payload);
      },
    },
    async () => {
      const now = new Date();
      const fromMonth = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1),
      )
        .toISOString()
        .slice(0, 10);
      const result = await pool.query<ProviderUsageRow>(
        `select provider, month_start, day_start, request_count,
                daily_request_count, operation_counts
         from provider_monthly_usage
         where month_start >= $1::date
         order by month_start desc, provider asc`,
        [fromMonth],
      );
      return {
        items: result.rows.map((row) => ({
          provider: row.provider,
          monthStart: row.month_start,
          trackedDay: row.day_start,
          monthlyRequestCount: row.request_count,
          dailyRequestCount: row.daily_request_count,
          operationCounts: row.operation_counts,
        })),
        metric: "request_count",
        monetaryCostIncluded: false,
      };
    },
  );
}
