import Fastify, { type FastifyInstance } from "fastify";
import { desc } from "drizzle-orm";
import type { Catalog, PlaceQuery } from "./catalog";
import type {
  PlacesProvider,
  PlacesSearchOptions,
} from "./providers/contracts";
import { ProviderRouter, type ProviderRoutingConfig } from "./providers/router";
import { withWikipediaImages } from "./providers/wiki-images";
import { assertProviderCachePolicy } from "./providers/cache-policy";
import {
  ProviderQuotaExceededError,
  ProviderUnavailableError,
} from "./providers/errors";
import { catalogActions } from "./db/schema";
import {
  attachManagedPhoto,
  catalogImportReport,
  catalogManagement,
  catalogModels,
  editManagedPhoto,
  listManagedPhotos,
  managementFields,
  managementId,
  photoAttachFields,
  photoEditFields,
  removeManagedPhoto,
  verifyInternalKey,
  type CatalogManagementDatabase,
  type PhotoAttach,
  type PhotoEdit,
} from "./management";

const MESSAGES = {
  INVALID_QUERY: "The catalog request contains invalid input.",
  INVALID_BOUNDS: "Supply all four map bounds with south at or below north.",
  NOT_FOUND: "The requested catalog record was not found.",
  UNAVAILABLE: "The places catalog is temporarily unavailable.",
  INTERNAL_AUTH_REQUIRED: "Catalog management requires service authentication.",
  RECORD_CONFLICT:
    "The record conflicts with an existing record or a geographic or category relationship.",
  PROVIDER_UNAVAILABLE:
    "The selected places provider is temporarily unavailable.",
  PROVIDER_LIMIT:
    "The selected places provider request limit has been reached.",
  PROVIDER_AUTH_REQUIRED: "Provider requests require service authentication.",
} as const;

const slug = {
  type: "string",
  minLength: 1,
  maxLength: 120,
  pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
};
const placeId = {
  type: "string",
  pattern: "^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$",
};
const userId = placeId;
const sessionId = {
  type: "string",
  pattern:
    "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[47][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$",
};
const latitude = { type: "number", minimum: -90, maximum: 90 };
const longitude = { type: "number", minimum: -180, maximum: 180 };
const paging = {
  limit: { type: "integer", minimum: 1, maximum: 100 },
  offset: { type: "integer", minimum: 0, maximum: 10_000 },
};
const text = { type: "string", minLength: 1, maxLength: 120, pattern: "\\S" };

interface ProviderGateway {
  provider: PlacesProvider;
  key: string;
}

interface ProviderSearchBody {
  query: string;
  sessionId: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  countryCodeIso2?: string;
  language?: string;
  maxResults?: number;
  includedTypes?: string[];
  pageToken?: string;
}

interface ProviderNearbyBody extends Omit<ProviderSearchBody, "query"> {
  includedTypes: string[];
}

interface ProviderDetailsBody {
  reference: { provider: string; providerId: string; providerType: string };
  sessionId: string;
}

function registerProviderRouting(
  app: FastifyInstance,
  gateways: readonly ProviderGateway[],
  routing: ProviderRoutingConfig,
) {
  if (!gateways.length) return;
  const router = new ProviderRouter(
    gateways.map(({ provider }) => provider),
    routing,
  );
  const key = gateways[0].key;
  const preHandler = async (
    request: { headers: Record<string, unknown> },
    reply: { code: (status: number) => { send: (body: object) => unknown } },
  ) => {
    const authorization = request.headers.authorization;
    const actor = request.headers["x-outscout-user"];
    if (
      typeof authorization !== "string" ||
      !authorization.startsWith("Bearer ") ||
      !verifyInternalKey(key, authorization.slice(7)) ||
      typeof actor !== "string" ||
      !new RegExp(userId.pattern).test(actor)
    ) {
      return reply.code(401).send({ message: MESSAGES.PROVIDER_AUTH_REQUIRED });
    }
    return undefined;
  };
  const bodySchema = objectSchema(
    {
      query: { type: "string", minLength: 1, maxLength: 200, pattern: "\\S" },
      sessionId,
      latitude,
      longitude,
      radiusMeters: { type: "integer", minimum: 1, maximum: 1_000_000 },
      countryCodeIso2: { type: "string", pattern: "^[A-Za-z]{2}$" },
      language: { type: "string", minLength: 2, maxLength: 80 },
      maxResults: { type: "integer", minimum: 1, maximum: 100 },
      includedTypes: {
        type: "array",
        minItems: 1,
        maxItems: 5,
        items: { type: "string", pattern: "^[a-z][a-z0-9_]{0,63}$" },
      },
      pageToken: { type: "string", minLength: 1, maxLength: 2048 },
    },
    ["query", "sessionId"],
  );
  const noStore = {
    onSend: (
      _request: unknown,
      reply: { header: (name: string, value: string) => unknown },
      payload: unknown,
      done: (error: Error | null, payload: unknown) => void,
    ) => {
      reply.header("Cache-Control", "no-store");
      done(null, payload);
    },
  };
  const options = (body: ProviderSearchBody): PlacesSearchOptions | undefined => {
    const { query: _query, sessionId: _session, ...rest } = body;
    return Object.keys(rest).length ? rest : undefined;
  };

  for (const operation of ["suggest", "discover"] as const) {
    app.post<{ Body: ProviderSearchBody }>(
      `/internal/provider-route/${operation}`,
      { schema: { body: bodySchema }, preHandler, ...noStore },
      ({ body, headers }, reply) => {
        const provider = router.providerFor(operation);
        const maxResults = body.maxResults;
        if (
          (body.latitude === undefined) !== (body.longitude === undefined) ||
          (body.radiusMeters !== undefined && body.latitude === undefined) ||
          (body.radiusMeters ?? 0) > 50_000 ||
          (maxResults !== undefined &&
            maxResults > (operation === "suggest" ? 10 : 20))
        ) {
          return reply.code(400).send({ message: MESSAGES.INVALID_QUERY });
        }
        return router[operation](
          body.query,
          body.sessionId,
          String(headers["x-outscout-user"]),
          options(body),
        );
      },
    );
  }

  app.post<{ Body: ProviderNearbyBody }>(
    "/internal/provider-route/nearby",
    {
      schema: {
        body: objectSchema(
          {
            sessionId,
            latitude,
            longitude,
            radiusMeters: { type: "integer", minimum: 1, maximum: 1_000_000 },
            countryCodeIso2: { type: "string", pattern: "^[A-Za-z]{2}$" },
            language: { type: "string", minLength: 2, maxLength: 80 },
            maxResults: { type: "integer", minimum: 1, maximum: 100 },
            includedTypes: {
              type: "array",
              minItems: 1,
              maxItems: 5,
              items: { type: "string", pattern: "^[a-z][a-z0-9_]{0,63}$" },
            },
          },
          ["sessionId", "latitude", "longitude", "radiusMeters", "includedTypes"],
        ),
      },
      preHandler,
      ...noStore,
    },
    ({ body, headers }, reply) => {
      const provider = router.providerFor("nearby");
      if ((body.radiusMeters ?? 0) > 50_000 || (body.maxResults ?? 0) > 20) {
        return reply.code(400).send({ message: MESSAGES.INVALID_QUERY });
      }
      return router.nearby(
        body.includedTypes,
        body.sessionId,
        String(headers["x-outscout-user"]),
        body,
      );
    },
  );

  app.post<{ Body: ProviderDetailsBody }>(
    "/internal/provider-route/details",
    {
      schema: {
        body: objectSchema(
          {
            reference: objectSchema({
              provider: { type: "string", pattern: "^[a-z][a-z0-9-]{0,30}$" },
              providerId: { type: "string", minLength: 1, maxLength: 128, pattern: "^[A-Za-z0-9_-]+$" },
              providerType: { type: "string", enum: ["poi", "address", "street", "intersection", "area", "place"] },
            }, ["provider", "providerId", "providerType"]),
            sessionId,
          },
          ["reference", "sessionId"],
        ),
      },
      preHandler,
      ...noStore,
    },
    ({ body, headers }) =>
      router.details(
        body.reference.provider,
        body.reference.providerType,
        body.reference.providerId,
        body.sessionId,
        String(headers["x-outscout-user"]),
      ),
  );

  app.get<{ Querystring: { name: string; w: number } }>(
    "/internal/provider-route/photo",
    {
      schema: {
        querystring: objectSchema(
          {
            name: {
              type: "string",
              minLength: 1,
              maxLength: 300,
              pattern: "^places/[A-Za-z0-9_-]+/photos/[A-Za-z0-9_-]+$",
            },
            w: { type: "integer", minimum: 64, maximum: 1600 },
          },
          ["name", "w"],
        ),
      },
      preHandler,
      ...noStore,
    },
    async ({ query }, reply) => {
      const photo = await router.photo(query.name, query.w);
      return reply.type(photo.contentType).send(photo.buffer);
    },
  );
}

function registerProviderGateway(
  app: FastifyInstance,
  gateway: ProviderGateway,
) {
  const providerId = gateway.provider.id;
  if (!/^[a-z][a-z0-9-]{0,30}$/.test(providerId)) {
    throw new Error("A places provider must use a safe route identifier.");
  }
  assertProviderCachePolicy(providerId);
  const gatewayAuth = async (
    request: { headers: Record<string, unknown> },
    reply: { code: (status: number) => { send: (body: object) => unknown } },
  ) => {
    const authorization = request.headers.authorization;
    const actor = request.headers["x-outscout-user"];
    if (
      typeof authorization !== "string" ||
      !authorization.startsWith("Bearer ") ||
      !verifyInternalKey(gateway.key, authorization.slice(7)) ||
      typeof actor !== "string" ||
      !new RegExp(userId.pattern).test(actor)
    ) {
      return reply.code(401).send({ message: MESSAGES.PROVIDER_AUTH_REQUIRED });
    }
    return undefined;
  };
  const searchBody = objectSchema(
    {
      query: { type: "string", minLength: 1, maxLength: 200, pattern: "\\S" },
      sessionId,
      latitude,
      longitude,
      radiusMeters: { type: "integer", minimum: 1, maximum: 1_000_000 },
      countryCodeIso2: { type: "string", pattern: "^[A-Za-z]{2}$" },
      language: { type: "string", minLength: 2, maxLength: 80 },
      maxResults: { type: "integer", minimum: 1, maximum: 100 },
      includedTypes: {
        type: "array",
        minItems: 1,
        maxItems: 5,
        items: { type: "string", pattern: "^[a-z][a-z0-9_]{0,63}$" },
      },
      pageToken: { type: "string", minLength: 1, maxLength: 2048 },
    },
    ["query", "sessionId"],
  );
  const nearbyBody = objectSchema(
    {
      sessionId,
      latitude,
      longitude,
      radiusMeters: { type: "integer", minimum: 1, maximum: 1_000_000 },
      countryCodeIso2: { type: "string", pattern: "^[A-Za-z]{2}$" },
      language: { type: "string", minLength: 2, maxLength: 80 },
      maxResults: { type: "integer", minimum: 1, maximum: 100 },
      includedTypes: {
        type: "array",
        minItems: 1,
        maxItems: 5,
        items: { type: "string", pattern: "^[a-z][a-z0-9_]{0,63}$" },
      },
    },
    ["sessionId", "latitude", "longitude", "radiusMeters", "includedTypes"],
  );
  const detailBody = objectSchema(
    {
      id: {
        type: "string",
        minLength: 1,
        maxLength: 128,
        pattern: "^[A-Za-z0-9_-]+$",
      },
      type: {
        type: "string",
        enum: ["poi", "address", "street", "intersection", "area", "place"],
      },
      sessionId,
    },
    ["id", "type", "sessionId"],
  );
  const cacheHeaders = {
    onSend: (
      _request: unknown,
      reply: { header: (name: string, value: string) => unknown },
      payload: unknown,
      done: (error: Error | null, payload: unknown) => void,
    ) => {
      reply.header("Cache-Control", "no-store");
      done(null, payload);
    },
  };
  const options = (
    body: ProviderSearchBody,
  ): PlacesSearchOptions | undefined => {
    const { query: _query, sessionId: _session, ...rest } = body;
    return Object.keys(rest).length ? rest : undefined;
  };
  const validSearchOptions = (
    body: ProviderSearchBody,
    operation: "suggest" | "discover",
  ) =>
    (body.latitude === undefined) === (body.longitude === undefined) &&
    (body.radiusMeters === undefined || body.latitude !== undefined) &&
    (body.radiusMeters ?? 0) <= 50_000 &&
    (body.maxResults === undefined ||
      body.maxResults <= (operation === "suggest" ? 10 : 20));

  for (const operation of ["suggest", "discover"] as const) {
    app.post<{ Body: ProviderSearchBody }>(
      `/internal/providers/${providerId}/${operation}`,
      {
        schema: { body: searchBody },
        preHandler: gatewayAuth,
        ...cacheHeaders,
      },
      async ({ body, headers }, reply) => {
        if (!validSearchOptions(body, operation)) {
          return reply.code(400).send({ message: MESSAGES.INVALID_QUERY });
        }
        return gateway.provider[operation](
          body.query,
          body.sessionId,
          String(headers["x-outscout-user"]),
          options(body),
        );
      },
    );
  }

  if (gateway.provider.nearby) {
    app.post<{ Body: ProviderNearbyBody }>(
      `/internal/providers/${providerId}/nearby`,
      {
        schema: { body: nearbyBody },
        preHandler: gatewayAuth,
        ...cacheHeaders,
      },
      async ({ body, headers }, reply) => {
        if (providerId === "google" && (body.radiusMeters ?? 0) > 50_000) {
          return reply.code(400).send({ message: MESSAGES.INVALID_QUERY });
        }
        return gateway.provider.nearby!(
          body.includedTypes ?? [],
          body.sessionId,
          String(headers["x-outscout-user"]),
          (() => {
            const { sessionId: _session, ...rest } = body;
            return rest;
          })(),
        );
      },
    );
  }

  app.post<{ Body: { id: string; type: string; sessionId: string } }>(
    `/internal/providers/${providerId}/details`,
    { schema: { body: detailBody }, preHandler: gatewayAuth, ...cacheHeaders },
    ({ body, headers }) =>
      gateway.provider.details(
        body.type,
        body.id,
        body.sessionId,
        String(headers["x-outscout-user"]),
      ),
  );
}
const filters = {
  ...paging,
  q: text,
  destination: text,
  country: text,
  region: slug,
  city: slug,
  category: slug,
  west: longitude,
  south: latitude,
  east: longitude,
  north: latitude,
};

function objectSchema(properties: object, required: string[] = []) {
  return { type: "object", properties, required, additionalProperties: false };
}

export function createApp(
  catalog: Catalog,
  logger = false,
  management?: { db: CatalogManagementDatabase; key: string },
  providerGateways?: ProviderGateway | ProviderGateway[],
  providerRouting: ProviderRoutingConfig = {},
) {
  const app = Fastify({
    logger,
    ajv: { customOptions: { removeAdditional: false } },
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ProviderQuotaExceededError) {
      return reply.code(429).send({ message: MESSAGES.PROVIDER_LIMIT });
    }
    if (error instanceof ProviderUnavailableError) {
      request.log.warn(
        { providerFailure: error.detail },
        "Places provider request unavailable",
      );
      return reply.code(503).send({ message: MESSAGES.PROVIDER_UNAVAILABLE });
    }
    if (error instanceof Error && "validation" in error) {
      return reply.code(400).send({ message: MESSAGES.INVALID_QUERY });
    }
    if (
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause &&
      ["23503", "23505", "23514"].includes(String(error.cause.code))
    ) {
      return reply.code(409).send({ message: MESSAGES.RECORD_CONFLICT });
    }
    request.log.error(
      { errorType: error instanceof Error ? error.name : "unknown" },
      "Places request failed",
    );
    return reply.code(503).send({ message: MESSAGES.UNAVAILABLE });
  });

  app.get("/health", () => ({ status: "ok" }));
  app.get("/ready", async (_request, reply) => {
    if (await catalog.ready()) return { status: "ready" };
    return reply.code(503).send({ message: MESSAGES.UNAVAILABLE });
  });

  const gateways = Array.isArray(providerGateways)
    ? providerGateways
    : providerGateways
      ? [providerGateways]
      : [];
  // Every provider read is decorated so results the provider had no photo for
  // carry a free Wikipedia image. Google stays primary; nothing is cached.
  const enrichedGateways = gateways.map((gateway) => ({
    ...gateway,
    provider: withWikipediaImages(gateway.provider, catalog.imageSource),
  }));
  for (const gateway of enrichedGateways) {
    registerProviderGateway(app, gateway);
  }
  registerProviderRouting(app, enrichedGateways, providerRouting);

  const routes = [
    { path: "/places", mode: "list", properties: filters, required: [] },
    {
      path: "/places/search",
      mode: "list",
      properties: filters,
      required: ["q"],
    },
    {
      path: "/places/autocomplete",
      mode: "autocomplete",
      properties: { ...filters, limit: { ...paging.limit, maximum: 20 } },
      required: ["q"],
    },
    {
      path: "/places/featured",
      mode: "featured",
      properties: filters,
      required: [],
    },
    {
      path: "/places/nearby",
      mode: "nearby",
      properties: {
        ...filters,
        lat: latitude,
        lng: longitude,
        radius: { type: "integer", minimum: 1, maximum: 100_000 },
      },
      required: ["lat", "lng"],
    },
  ] as const;

  for (const { path, mode, properties, required } of routes) {
    app.get<{ Querystring: PlaceQuery }>(
      path,
      {
        schema: { querystring: objectSchema(properties, [...required]) },
      },
      async ({ query }, reply) => {
        const bounds = [query.west, query.south, query.east, query.north];
        if (
          (bounds.some((value) => value !== undefined) &&
            bounds.some((value) => value === undefined)) ||
          (query.south !== undefined &&
            query.north !== undefined &&
            query.south > query.north)
        ) {
          return reply.code(400).send({ message: MESSAGES.INVALID_BOUNDS });
        }
        return catalog.list(query, mode);
      },
    );
  }

  const idSchema = { params: objectSchema({ id: placeId }, ["id"]) };
  app.get<{ Params: { id: string } }>(
    "/places/:id",
    { schema: idSchema },
    async ({ params }, reply) => {
      const { place } = await catalog.detail(params.id.toLowerCase());
      return place ?? reply.code(404).send({ message: MESSAGES.NOT_FOUND });
    },
  );
  app.get<{ Params: { id: string } }>(
    "/places/:id/photos",
    { schema: idSchema },
    async ({ params }, reply) => {
      const { photos } = await catalog.photos(params.id.toLowerCase());
      return photos ?? reply.code(404).send({ message: MESSAGES.NOT_FOUND });
    },
  );
  for (const kind of ["countries", "states", "cities", "categories"] as const) {
    app.get<{ Querystring: { offset?: number; limit?: number } }>(
      `/${kind}`,
      {
        schema: { querystring: objectSchema(paging) },
      },
      ({ query }) =>
        catalog.geography(kind, query.offset ?? 0, query.limit ?? 24),
    );
  }
  app.get<{ Params: { slug: string } }>(
    "/cities/:slug",
    {
      schema: { params: objectSchema({ slug }, ["slug"]) },
    },
    async ({ params }, reply) => {
      const { city } = await catalog.city(params.slug);
      return city ?? reply.code(404).send({ message: MESSAGES.NOT_FOUND });
    },
  );

  if (management) {
    void app.register(
      async (internal) => {
        internal.addHook("onRequest", async (request, reply) => {
          const authorization = request.headers.authorization;
          const actor = request.headers["x-catalog-actor"];
          if (
            !authorization?.startsWith("Bearer ") ||
            !verifyInternalKey(management.key, authorization.slice(7)) ||
            typeof actor !== "string" ||
            !new RegExp(managementId.pattern).test(actor)
          ) {
            return reply
              .code(401)
              .send({ message: MESSAGES.INTERNAL_AUTH_REQUIRED });
          }
        });

        internal.get("/health", async (_request, reply) => {
          if (await catalog.ready()) return { status: "ready" };
          return reply.code(503).send({ message: MESSAGES.UNAVAILABLE });
        });

        internal.get<{
          Params: { id: string };
          Querystring: { offset?: number; limit?: number };
        }>(
          "/places/:id/photos",
          {
            schema: {
              params: objectSchema({ id: managementId }, ["id"]),
              querystring: objectSchema(paging),
            },
          },
          async ({ params, query }) => {
            const offset = query.offset ?? 0;
            const limit = query.limit ?? 40;
            const rows = await listManagedPhotos(
              management.db,
              params.id,
              offset,
              limit,
            );
            return {
              items: rows.slice(0, limit),
              nextOffset: rows.length > limit ? offset + limit : null,
            };
          },
        );

        internal.post<{
          Params: { id: string };
          Body: PhotoAttach;
        }>(
          "/places/:id/photos",
          {
            schema: {
              params: objectSchema({ id: managementId }, ["id"]),
              body: objectSchema(photoAttachFields, [
                "publicUrl",
                "sourceUrl",
                "creator",
                "licenseId",
                "licenseUrl",
                "attribution",
                "width",
                "height",
                "sizeBytes",
              ]),
            },
          },
          async (request, reply) => {
            const row = await attachManagedPhoto(
              management.db,
              request.params.id,
              request.headers["x-catalog-actor"] as string,
              request.body,
            );
            if (!row)
              return reply.code(404).send({ message: MESSAGES.NOT_FOUND });
            catalog.invalidate();
            return reply.code(201).send(row);
          },
        );

        internal.delete<{ Params: { id: string; photoId: string } }>(
          "/places/:id/photos/:photoId",
          {
            schema: {
              params: objectSchema(
                { id: managementId, photoId: managementId },
                ["id", "photoId"],
              ),
            },
          },
          async (request, reply) => {
            const row = await removeManagedPhoto(
              management.db,
              request.params.id,
              request.params.photoId,
              request.headers["x-catalog-actor"] as string,
            );
            if (!row)
              return reply.code(404).send({ message: MESSAGES.NOT_FOUND });
            catalog.invalidate();
            return row;
          },
        );

        internal.patch<{
          Params: { id: string; photoId: string };
          Body: PhotoEdit;
        }>(
          "/places/:id/photos/:photoId",
          {
            schema: {
              params: objectSchema(
                { id: managementId, photoId: managementId },
                ["id", "photoId"],
              ),
              body: { ...objectSchema(photoEditFields), minProperties: 1 },
            },
          },
          async (request, reply) => {
            const row = await editManagedPhoto(
              management.db,
              request.params.id,
              request.params.photoId,
              request.headers["x-catalog-actor"] as string,
              request.body,
            );
            if (!row)
              return reply.code(404).send({ message: MESSAGES.NOT_FOUND });
            catalog.invalidate();
            return row;
          },
        );

        internal.get("/import-report", async () =>
          catalogImportReport(management.db),
        );

        internal.get<{ Querystring: { offset?: number; limit?: number } }>(
          "/audit",
          {
            schema: { querystring: objectSchema(paging) },
          },
          async ({ query }) => {
            const offset = query.offset ?? 0;
            const limit = query.limit ?? 40;
            const items = await management.db
              .select()
              .from(catalogActions)
              .orderBy(desc(catalogActions.createdAt), desc(catalogActions.id))
              .offset(offset)
              .limit(limit + 1);
            return {
              items: items.slice(0, limit),
              nextOffset: items.length > limit ? offset + limit : null,
            };
          },
        );

        for (const kind of Object.keys(catalogModels) as Array<
          keyof typeof catalogModels
        >) {
          const records = catalogManagement(catalogModels[kind], management.db);
          const fields = managementFields[kind];
          internal.get<{
            Querystring: { offset?: number; limit?: number; q?: string };
          }>(
            `/${kind}`,
            {
              schema: { querystring: objectSchema({ ...paging, q: text }) },
            },
            ({ query }) => records.list(query),
          );
          internal.post<{ Body: Parameters<typeof records.create>[0] }>(
            `/${kind}`,
            {
              schema: {
                body: objectSchema(fields.properties, [...fields.required]),
              },
            },
            async (request, reply) => {
              const row = await records.create(
                request.body,
                request.headers["x-catalog-actor"] as string,
              );
              catalog.invalidate();
              return reply.code(201).send(row);
            },
          );
          internal.patch<{
            Params: { id: string };
            Body: Parameters<typeof records.update>[1];
          }>(
            `/${kind}/:id`,
            {
              schema: {
                params: objectSchema({ id: managementId }, ["id"]),
                body: { ...objectSchema(fields.properties), minProperties: 1 },
              },
            },
            async (request, reply) => {
              const changes =
                kind === "places"
                  ? { ...request.body, updatedAt: new Date() }
                  : request.body;
              const row = await records.update(
                request.params.id,
                changes,
                request.headers["x-catalog-actor"] as string,
              );
              if (!row)
                return reply.code(404).send({ message: MESSAGES.NOT_FOUND });
              catalog.invalidate();
              return row;
            },
          );
        }
      },
      { prefix: "/internal/catalog" },
    );
  }

  return app;
}
