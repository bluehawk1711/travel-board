import Fastify from "fastify";
import { desc } from "drizzle-orm";
import type { Catalog, PlaceQuery } from "./catalog";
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
const latitude = { type: "number", minimum: -90, maximum: 90 };
const longitude = { type: "number", minimum: -180, maximum: 180 };
const paging = {
  limit: { type: "integer", minimum: 1, maximum: 100 },
  offset: { type: "integer", minimum: 0, maximum: 10_000 },
};
const text = { type: "string", minLength: 1, maxLength: 120, pattern: "\\S" };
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
) {
  const app = Fastify({
    logger,
    ajv: { customOptions: { removeAdditional: false } },
  });

  app.setErrorHandler((error, request, reply) => {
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
