import { relations, sql } from 'drizzle-orm';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../../../shared/index';
import type { NotificationPreferences } from '../../../shared/index';
import type { ExpenseShare, TripBudget } from '../../../shared/trip-budget';
import type {
  ItineraryPlan,
  ItineraryPresentation,
  ItinerarySettings,
} from '../../../shared/trip-itinerary';
import type { VisitDetails } from '../../../shared/travel-workspace';
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ─────────────────────────────────────────────────────────────
// Enums
// ─────────────────────────────────────────────────────────────

/**
 * Item types: the original plan.md set plus the Wanderlog-style typed blocks
 * (`RESERVATION`, `EXPENSE`, `CHECKLIST`) that carry structured `metadata`
 * (EDITOR_V2_PLAN.md Phase 4.1).
 */
export const boardItemTypeEnum = pgEnum('board_item_type', [
  'PLACE',
  'IMAGE',
  'NOTE',
  'LINK',
  'RESTAURANT',
  'HOTEL',
  'ACTIVITY',
  'RESERVATION',
  'EXPENSE',
  'CHECKLIST',
]);

/** Boards are either day-based itineraries or freeform collections. */
export const boardTypeEnum = pgEnum('board_type', ['ITINERARY', 'FREEFORM']);

export const experienceTypeEnum = pgEnum('experience_type', [
  'TRIP',
  'HANGOUT',
  'DATE',
  'HIKING',
  'NIGHT_OUT',
  'CUSTOM',
]);

export const boardVisibilityEnum = pgEnum('board_visibility', [
  'PUBLIC',
  'PRIVATE',
]);

export const boardMemberRoleEnum = pgEnum('board_member_role', [
  'OWNER',
  'EDITOR',
  'VIEWER',
]);

export const boardReportReasonEnum = pgEnum('board_report_reason', [
  'SPAM',
  'PRIVACY',
  'INAPPROPRIATE',
  'OTHER',
]);

export const boardReportStatusEnum = pgEnum('board_report_status', [
  'OPEN',
  'RESOLVED',
  'DISMISSED',
]);

export const reportTargetTypeEnum = pgEnum('report_target_type', [
  'BOARD',
  'USER',
]);

/** Follows are polymorphic: a user can follow a user or a board. */
export const followTargetTypeEnum = pgEnum('follow_target_type', [
  'USER',
  'BOARD',
]);

/** Chat conversation types: direct 1:1, group, or per-board collaboration room. */
export const conversationTypeEnum = pgEnum('conversation_type', [
  'DIRECT',
  'GROUP',
  'BOARD',
]);

/**
 * Catalog snapshot kept with a saved place so the collection renders without
 * a live catalog request (and survives a place leaving the catalog). Provider
 * -gated transient results are never persisted here.
 */
export interface SavedPlaceSnapshot {
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  shortDescription: string | null;
  formattedAddress: string | null;
  primaryImageUrl: string | null;
  city: { name: string; slug: string };
  region: { name: string; slug: string };
  country: { name: string; slug: string; isoCode: string };
  category: { name: string; slug: string };
}

// ─────────────────────────────────────────────────────────────
// users
// ─────────────────────────────────────────────────────────────

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    /** Null for OAuth-only accounts (e.g. Google login). */
    passwordHash: text('password_hash'),
    /** Last time the password was created or reset via email. */
    passwordChangedAt: timestamp('password_changed_at', {
      withTimezone: true,
    }),
    /** Unique lowercase handle. Null until the post-registration setup finishes. */
    username: text('username').unique(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    bannerUrl: text('banner_url'),
    bio: text('bio'),
    homeBase: text('home_base'),
    privateProfile: boolean('private_profile').notNull().default(true),
    onboardingPlan: text('onboarding_plan'),
    onboardingInterests: text('onboarding_interests')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    onboardingCompletedAt: timestamp('onboarding_completed_at', {
      withTimezone: true,
    }),
    adminStaff: boolean('admin_staff').notNull().default(false),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    sessionVersion: integer('session_version').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Not auto-maintained by Drizzle — services must set it on update. */
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Trigram GIN index for ILIKE '%query%' search on name (H4).
    // Requires: CREATE EXTENSION IF NOT EXISTS pg_trgm; (scripts/seed.ts does
    // this — Drizzle cannot express extensions).
    // NOTE: no `.concurrently()` — drizzle-kit runs migrations inside a
    // transaction and Postgres forbids CONCURRENTLY there.
    index('users_name_trgm_idx').using('gin', sql`${table.name} gin_trgm_ops`),
  ],
);

export const placeReviews = pgTable(
  'place_reviews',
  {
    placeId: uuid('place_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    body: text('body'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.placeId, table.userId] }),
    index('place_reviews_recent_idx').on(
      table.placeId,
      table.updatedAt,
      table.userId,
    ),
    check('place_reviews_rating_range', sql`${table.rating} BETWEEN 1 AND 5`),
  ],
);

// ─────────────────────────────────────────────────────────────
// board_categories  (admin-curated board/trip taxonomy)
// ─────────────────────────────────────────────────────────────

/**
 * Trip themes shown as category chips on boards and the explore feed.
 * Operators manage the list from the admin workspace; boards reference a
 * category by ID so renaming a term updates every board (the taxonomy itself
 * is live data, unlike per-item place snapshots).
 */
export const boardCategories = pgTable(
  'board_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    /** Optional lucide icon name rendered by clients. */
    icon: text('icon'),
    /** Optional chip tint (#rrggbb). */
    color: text('color'),
    displayOrder: integer('display_order').notNull().default(0),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('board_categories_active_order_idx').on(
      table.active,
      table.displayOrder,
    ),
  ],
);

export type BoardCategory = typeof boardCategories.$inferSelect;
export type NewBoardCategory = typeof boardCategories.$inferInsert;

// ─────────────────────────────────────────────────────────────
// boards
// ─────────────────────────────────────────────────────────────

export const boards = pgTable(
  'boards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    coverImageUrl: text('cover_image_url'),
    coverCredit: jsonb('cover_credit').$type<{
      attribution: string;
      sourceUrl: string;
      licenseUrl: string;
    }>(),
    /** Free-form destination label, e.g. "Tokyo, Japan". */
    destination: text('destination'),
    boardType: boardTypeEnum('board_type').notNull().default('ITINERARY'),
    experienceType: experienceTypeEnum('experience_type')
      .notNull()
      .default('TRIP'),
    activityPreferences: jsonb('activity_preferences')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Admin-curated taxonomy term (trip theme / board category). */
    categoryId: uuid('category_id').references(() => boardCategories.id, {
      onDelete: 'set null',
    }),
    visibility: boardVisibilityEnum('visibility').notNull().default('PUBLIC'),
    startDate: date('start_date'),
    endDate: date('end_date'),
    startTime: text('start_time'),
    endTime: text('end_time'),
    currency: text('currency').notNull().default('INR'),
    reminderDays: integer('reminder_days'),
    reminderSentFor: date('reminder_sent_for'),
    /**
     * Set when the owner archives the trip. Archived boards keep all of their
     * data and stay in the owner's workspace, but disappear from discovery and
     * from public links (see `BoardsService.findOne`).
     */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('boards_owner_id_idx').on(table.ownerId),
    index('boards_category_id_idx').on(table.categoryId),
    index('boards_visibility_created_idx').on(
      table.visibility,
      table.createdAt,
    ),
    // Trigram GIN index for ILIKE '%query%' search on title (H4).
    // Requires: CREATE EXTENSION IF NOT EXISTS pg_trgm; (see scripts/seed.ts).
    // No `.concurrently()` — it cannot run inside a migration transaction.
    index('boards_title_trgm_idx').using(
      'gin',
      sql`${table.title} gin_trgm_ops`,
    ),
  ],
);

// ─────────────────────────────────────────────────────────────
// board_members  (owner / editor / viewer)
// ─────────────────────────────────────────────────────────────

export const boardMembers = pgTable(
  'board_members',
  {
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: boardMemberRoleEnum('role').notNull().default('VIEWER'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.boardId, table.userId] }),
    index('board_members_user_id_idx').on(table.userId),
  ],
);

/** Personal board delivery preferences, removed with the membership. */
export const boardNotificationSettings = pgTable(
  'board_notification_settings',
  {
    boardId: uuid('board_id').notNull(),
    userId: uuid('user_id').notNull(),
    muted: boolean('muted').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.boardId, table.userId] }),
    foreignKey({
      columns: [table.boardId, table.userId],
      foreignColumns: [boardMembers.boardId, boardMembers.userId],
    }).onDelete('cascade'),
  ],
);

export const boardNotificationSettingsRelations = relations(
  boardNotificationSettings,
  ({ one }) => ({
    member: one(boardMembers, {
      fields: [
        boardNotificationSettings.boardId,
        boardNotificationSettings.userId,
      ],
      references: [boardMembers.boardId, boardMembers.userId],
    }),
  }),
);
export type BoardNotificationSettingsRow =
  typeof boardNotificationSettings.$inferSelect;
export type NewBoardNotificationSettings =
  typeof boardNotificationSettings.$inferInsert;

/** Explicit per-member capability overrides; absent rows inherit role defaults. */
export const boardMemberPermissionOverrides = pgTable(
  'board_member_permission_overrides',
  {
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    permission: text('permission').notNull(),
    allowed: boolean('allowed').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.boardId, table.userId, table.permission] }),
    check(
      'board_member_permission_overrides_permission_check',
      sql`${table.permission} IN ('EDIT_BOARD_CONTENT')`,
    ),
    foreignKey({
      columns: [table.boardId, table.userId],
      foreignColumns: [boardMembers.boardId, boardMembers.userId],
      name: 'board_member_permission_overrides_member_fk',
    }).onDelete('cascade'),
    index('board_member_permission_overrides_updated_by_idx').on(
      table.updatedBy,
    ),
  ],
);

/** Shared or personal board task groups; private groups are visible to their creator only. */
export const boardChecklistGroups = pgTable(
  'board_checklist_groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    visibility: text('visibility').notNull().default('SHARED'),
    position: integer('position').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'board_checklist_groups_visibility_check',
      sql`${table.visibility} IN ('SHARED', 'PRIVATE')`,
    ),
    index('board_checklist_groups_board_position_idx').on(
      table.boardId,
      table.position,
    ),
    index('board_checklist_groups_creator_idx').on(
      table.boardId,
      table.createdBy,
    ),
  ],
);

/** Durable tasks for a board checklist; tasks are independent of canvas blocks. */
export const boardChecklistTasks = pgTable(
  'board_checklist_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => boardChecklistGroups.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    assignedTo: uuid('assigned_to').references(() => users.id, {
      onDelete: 'set null',
    }),
    dueAt: timestamp('due_at', { withTimezone: true }),
    priority: text('priority').notNull().default('NORMAL'),
    completed: boolean('completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    completedBy: uuid('completed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    position: integer('position').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'board_checklist_tasks_priority_check',
      sql`${table.priority} IN ('LOW', 'NORMAL', 'HIGH')`,
    ),
    index('board_checklist_tasks_group_position_idx').on(
      table.groupId,
      table.position,
    ),
    index('board_checklist_tasks_assigned_due_idx').on(
      table.assignedTo,
      table.dueAt,
    ),
  ],
);

/** Important board updates with a single pinned announcement per board. */
export const boardAnnouncements = pgTable(
  'board_announcements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    content: text('content').notNull(),
    pinned: boolean('pinned').notNull().default(false),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('board_announcements_board_created_idx').on(
      table.boardId,
      table.createdAt,
    ),
    uniqueIndex('board_announcements_single_pin_idx')
      .on(table.boardId)
      .where(sql`${table.pinned}`),
  ],
);

/** Per-member read receipts for announcements; receipts are not broadcast. */
export const boardAnnouncementReads = pgTable(
  'board_announcement_reads',
  {
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => boardAnnouncements.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.announcementId, table.userId] }),
    index('board_announcement_reads_user_idx').on(table.userId, table.readAt),
  ],
);

export type BoardAnnouncement = typeof boardAnnouncements.$inferSelect;
export type NewBoardAnnouncement = typeof boardAnnouncements.$inferInsert;
export type BoardAnnouncementRead = typeof boardAnnouncementReads.$inferSelect;

/** Board notes are member-readable when shared and creator-only when private. */
export const boardNotes = pgTable(
  'board_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    content: text('content').notNull(),
    visibility: text('visibility').notNull().default('SHARED'),
    relatedItemId: uuid('related_item_id').references(() => boardItems.id, {
      onDelete: 'set null',
    }),
    sectionId: uuid('section_id').references(() => boardSections.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'board_notes_visibility_check',
      sql`${table.visibility} IN ('SHARED', 'PRIVATE')`,
    ),
    index('board_notes_board_updated_idx').on(table.boardId, table.updatedAt),
    index('board_notes_creator_idx').on(table.boardId, table.createdBy),
    index('board_notes_related_item_idx').on(table.relatedItemId),
    index('board_notes_section_idx').on(table.sectionId),
  ],
);

export type BoardNote = typeof boardNotes.$inferSelect;
export type NewBoardNote = typeof boardNotes.$inferInsert;

export const boardInviteRoleEnum = pgEnum('board_invite_role', [
  'EDITOR',
  'VIEWER',
]);
export const boardInvitations = pgTable(
  'board_invitations',
  {
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: boardInviteRoleEnum('role').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.boardId, table.email] })],
);

export const boardInvitationsRelations = relations(
  boardInvitations,
  ({ one }) => ({
    board: one(boards, {
      fields: [boardInvitations.boardId],
      references: [boards.id],
    }),
  }),
);
export type BoardInvitation = typeof boardInvitations.$inferSelect;
export type NewBoardInvitation = typeof boardInvitations.$inferInsert;

// ─────────────────────────────────────────────────────────────
// board_sections  (e.g. "Day 1", or freeform groups)
// ─────────────────────────────────────────────────────────────

export const boardSections = pgTable(
  'board_sections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    /** 0-based ordering; reordering updates this column. Not unique so reorders don't collide. */
    position: integer('position').notNull().default(0),
    isUnscheduled: boolean('is_unscheduled').notNull().default(false),
    notes: text('notes'),
    accommodation: text('accommodation'),
    /** Optional day tint (hex) chosen from the section action sheet. */
    color: text('color'),
    /**
     * Day frame on the canvas (FREEFORM boards). Null until the frame is
     * placed, so the same section renders as a list header on ITINERARY boards
     * and as a titled frame on the canvas without a backfill.
     */
    canvasX: doublePrecision('canvas_x'),
    canvasY: doublePrecision('canvas_y'),
    canvasW: doublePrecision('canvas_w'),
    canvasH: doublePrecision('canvas_h'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('board_sections_board_position_idx').on(
      table.boardId,
      table.position,
    ),
    uniqueIndex('board_sections_unscheduled_idx')
      .on(table.boardId)
      .where(sql`${table.isUnscheduled}`),
  ],
);

// ─────────────────────────────────────────────────────────────
// board_items  (place, image, note, link, restaurant, hotel, activity)
// ─────────────────────────────────────────────────────────────

export const boardItems = pgTable(
  'board_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    /** Denormalized onto the item for cheap feed queries (matches plan.md fields). */
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => boardSections.id, { onDelete: 'cascade' }),
    type: boardItemTypeEnum('type').notNull(),
    /** Provider or catalog ID captured when the place is added. */
    placeId: text('place_id'),
    placeCategory: text('place_category'),
    title: text('title').notNull(),
    description: text('description'),
    imageUrl: text('image_url'),
    /** Used by LINK items. */
    url: text('url'),
    /** 0-based ordering within the section. */
    position: integer('position').notNull().default(0),
    /** Coordinates copied from the Places result — drives the board map view. */
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    /** Per-item date for ITINERARY boards (features.md §7). */
    date: date('date'),
    /**
     * Trip-local start time as 'HH:MM' (no zone): a 09:30 flight is 09:30 in
     * every viewer's calendar, which is what an itinerary means.
     */
    startTime: text('start_time'),
    visit: jsonb('visit').$type<VisitDetails>(),
    /** Structured payload for typed blocks — see `boards/item-metadata.ts`. */
    metadata: jsonb('metadata'),
    /**
     * Canvas (FREEFORM) position in world coordinates. Null until the stop is
     * placed, so a FREEFORM board can be opened in the itinerary editor and
     * later switched to the canvas without a backfill (EDITOR_V2_PLAN.md §3.1).
     */
    canvasX: doublePrecision('canvas_x'),
    canvasY: doublePrecision('canvas_y'),
    /** Node size; null = the client's default card size. */
    canvasW: doublePrecision('canvas_w'),
    canvasH: doublePrecision('canvas_h'),
    /** Clockwise degrees, 0–360. */
    rotation: doublePrecision('rotation').notNull().default(0),
    /** Paint order on the canvas (higher = on top). */
    zIndex: integer('z_index').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('board_items_section_position_idx').on(
      table.sectionId,
      table.position,
    ),
    index('board_items_board_id_idx').on(table.boardId),
  ],
);

// ─────────────────────────────────────────────────────────────
// board_saves  (users saving other boards into "my boards")
// ─────────────────────────────────────────────────────────────

export const boardItineraries = pgTable('board_itineraries', {
  boardId: uuid('board_id')
    .primaryKey()
    .references(() => boards.id, { onDelete: 'cascade' }),
  revision: integer('revision').notNull(),
  sourceRevision: text('source_revision').notNull(),
  settings: jsonb('settings').$type<ItinerarySettings>().notNull(),
  plan: jsonb('plan').$type<ItineraryPlan>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const boardItineraryShares = pgTable('board_itinerary_shares', {
  boardId: uuid('board_id')
    .primaryKey()
    .references(() => boards.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  presentation: jsonb('presentation').$type<ItineraryPresentation>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const boardBudgets = pgTable('board_budgets', {
  boardId: uuid('board_id')
    .primaryKey()
    .references(() => boards.id, { onDelete: 'cascade' }),
  currency: text('currency').notNull(),
  limitMinor: integer('limit_minor'),
  dailyLimitMinor: integer('daily_limit_minor'),
  categoryLimits: jsonb('category_limits')
    .$type<TripBudget['categoryLimits']>()
    .notNull(),
  travelerCount: integer('traveler_count'),
});

export const boardExpenses = pgTable(
  'board_expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull(),
    baseAmountMinor: integer('base_amount_minor').notNull(),
    exchangeRate: text('exchange_rate'),
    convertedAt: timestamp('converted_at', { withTimezone: true }),
    category: text('category').notNull(),
    date: date('date').notNull(),
    sectionId: uuid('section_id').references(() => boardSections.id, {
      onDelete: 'set null',
    }),
    itemId: uuid('item_id').references(() => boardItems.id, {
      onDelete: 'set null',
    }),
    paidBy: uuid('paid_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    shares: jsonb('shares').$type<ExpenseShare[]>().notNull(),
    status: text('status', { enum: ['planned', 'actual'] }).notNull(),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('board_expenses_board_date_idx').on(table.boardId, table.date),
    index('board_expenses_section_idx').on(table.sectionId),
    index('board_expenses_item_idx').on(table.itemId),
    check(
      'board_expenses_amount_check',
      sql`${table.amountMinor} > 0 and ${table.baseAmountMinor} > 0`,
    ),
    check(
      'board_expenses_status_check',
      sql`${table.status} in ('planned', 'actual')`,
    ),
  ],
);

export const boardSaves = pgTable(
  'board_saves',
  {
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.boardId] }),
    index('board_saves_board_id_idx').on(table.boardId),
  ],
);

/**
 * A user's private collection of catalog places. Separate from board saves:
 * this is a bookmark list, not a board copied into the workspace. The
 * catalog snapshot is stored so the list keeps rendering if a place is later
 * unpublished; only the owning user can read or change the rows.
 */
export const savedPlaces = pgTable(
  'saved_places',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    placeId: uuid('place_id').notNull(),
    snapshot: jsonb('snapshot').$type<SavedPlaceSnapshot>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.placeId] }),
    index('saved_places_user_created_idx').on(table.userId, table.createdAt),
  ],
);

export type SavedPlace = typeof savedPlaces.$inferSelect;
export type NewSavedPlace = typeof savedPlaces.$inferInsert;

// ─────────────────────────────────────────────────────────────
// refresh_tokens  (JWT refresh tokens for the auth module)
// ─────────────────────────────────────────────────────────────

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 hash of the raw refresh JWT — never store the token itself. */
    tokenHash: text('token_hash').notNull(),
    /** Human label shown in the active devices list (e.g. "Pixel 9 Pro"). */
    deviceName: text('device_name'),
    /** Client platform: ios, android or web. */
    platform: text('platform'),
    /** Updated whenever this session rotates its refresh token. */
    lastUsedAt: timestamp('last_used_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('refresh_tokens_user_id_idx').on(table.userId),
    index('refresh_tokens_token_hash_idx').on(table.tokenHash),
  ],
);

// ─────────────────────────────────────────────────────────────
// conversations  (1:1 DMs, group chats, and per-board chat rooms)
// ─────────────────────────────────────────────────────────────

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    type: conversationTypeEnum('type').notNull().default('DIRECT'),
    /** Set for BOARD conversations only. */
    boardId: uuid('board_id').references(() => boards.id, {
      onDelete: 'cascade',
    }),
    /** Group chat name; null for DIRECT / BOARD conversations. */
    name: text('name'),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Last activity (message sent) — used to sort the conversation list. */
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('conversations_updated_at_idx').on(table.updatedAt),
    uniqueIndex('conversations_board_room_idx')
      .on(table.boardId)
      .where(sql`${table.type} = 'BOARD'`),
  ],
);

// ─────────────────────────────────────────────────────────────
// conversation_members
// ─────────────────────────────────────────────────────────────

export const conversationMembers = pgTable(
  'conversation_members',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** messages.id the user has read up to (inclusive); null = nothing read. */
    lastReadMessageId: bigint('last_read_message_id', { mode: 'number' }),
    joinedAt: timestamp('joined_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.userId] }),
    index('conversation_members_user_id_idx').on(table.userId),
  ],
);

export const collaborationInvitations = pgTable(
  'collaboration_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    boardId: uuid('board_id').references(() => boards.id, {
      onDelete: 'cascade',
    }),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'cascade',
    }),
    inviterId: uuid('inviter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: boardInviteRoleEnum('role'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      'collaboration_invitation_target',
      sql`
      (${table.boardId} is not null and ${table.conversationId} is null and ${table.role} is not null)
      or (${table.conversationId} is not null and ${table.boardId} is null and ${table.role} is null)
    `,
    ),
    uniqueIndex('collaboration_board_recipient_idx').on(
      table.boardId,
      table.recipientId,
    ),
    uniqueIndex('collaboration_group_recipient_idx').on(
      table.conversationId,
      table.recipientId,
    ),
    index('collaboration_recipient_idx').on(table.recipientId, table.expiresAt),
    index('collaboration_inviter_idx').on(table.inviterId),
  ],
);

// ─────────────────────────────────────────────────────────────
// messages  (chat history — Postgres is the source of truth)
// ─────────────────────────────────────────────────────────────

export const messages = pgTable(
  'messages',
  {
    /** Sequential identity — used for cursor pagination and read-tracking. */
    id: bigint('id', { mode: 'number' })
      .generatedAlwaysAsIdentity()
      .primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    body: text('body').notNull(),
    pollOptions: jsonb('poll_options').$type<string[]>(),
    clientId: uuid('client_id'),
    image: jsonb('image').$type<{
      key: string;
      contentType: string;
      sha256: string;
    }>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('messages_conversation_id_idx').on(table.conversationId),
    uniqueIndex('messages_sender_client_id_idx').on(
      table.senderId,
      table.clientId,
    ),
  ],
);

export const chatPollVotes = pgTable(
  'chat_poll_votes',
  {
    messageId: bigint('message_id', { mode: 'number' })
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    optionIndex: integer('option_index').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.userId] }),
    index('chat_poll_votes_user_idx').on(table.userId),
    check('chat_poll_option_range', sql`${table.optionIndex} between 0 and 5`),
  ],
);

// ─────────────────────────────────────────────────────────────
// follows  (user → user / user → board, polymorphic target)
// ─────────────────────────────────────────────────────────────

export const follows = pgTable(
  'follows',
  {
    followerId: uuid('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetType: followTargetTypeEnum('target_type').notNull(),
    /** Polymorphic: users.id when targetType = USER, boards.id when targetType = BOARD. */
    targetId: uuid('target_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.followerId, table.targetType, table.targetId],
    }),
    index('follows_target_idx').on(table.targetType, table.targetId),
  ],
);

export const followRequests = pgTable(
  'follow_requests',
  {
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetId: uuid('target_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('PENDING'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.requesterId, table.targetId] }),
    check(
      'follow_requests_status_check',
      sql`${table.status} IN ('PENDING', 'ACCEPTED', 'REJECTED')`,
    ),
    check(
      'follow_requests_no_self_check',
      sql`${table.requesterId} <> ${table.targetId}`,
    ),
    index('follow_requests_target_pending_idx').on(
      table.targetId,
      table.status,
      table.createdAt,
    ),
  ],
);

// ─────────────────────────────────────────────────────────────
// likes
// ─────────────────────────────────────────────────────────────

export const likes = pgTable(
  'likes',
  {
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.boardId] }),
    index('likes_board_id_idx').on(table.boardId),
  ],
);

// ─────────────────────────────────────────────────────────────
// comments
// ─────────────────────────────────────────────────────────────

export const comments = pgTable(
  'comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('comments_board_created_idx').on(table.boardId, table.createdAt),
    index('comments_user_id_idx').on(table.userId),
  ],
);

// ─────────────────────────────────────────────────────────────
// Reactions (boards, stops, comments, messages)
// ─────────────────────────────────────────────────────────────

export const reactionTargetEnum = pgEnum('reaction_target', [
  'BOARD',
  'ITEM',
  'COMMENT',
  'MESSAGE',
]);

/**
 * Polymorphic emoji reactions. `targetId` is text because boards/stops/
 * comments are UUIDs while messages use a bigint identity.
 */
export const reactions = pgTable(
  'reactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetType: reactionTargetEnum('target_type').notNull(),
    targetId: text('target_id').notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('reactions_user_target_emoji_idx').on(
      table.userId,
      table.targetType,
      table.targetId,
      table.emoji,
    ),
    index('reactions_target_idx').on(table.targetType, table.targetId),
  ],
);

export type Reaction = typeof reactions.$inferSelect;
export type NewReaction = typeof reactions.$inferInsert;

// ─────────────────────────────────────────────────────────────
// Relations
// ─────────────────────────────────────────────────────────────
// Note: `follows.targetId` is polymorphic (users or boards) and has no FK,
// so only the follower side gets a typed relation.

export const boardReports = pgTable(
  'board_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reportType: reportTargetTypeEnum('report_type').notNull().default('BOARD'),
    boardId: uuid('board_id').references(() => boards.id, {
      onDelete: 'set null',
    }),
    targetUserId: uuid('target_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reporterId: uuid('reporter_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reason: boardReportReasonEnum('reason').notNull(),
    details: text('details').notNull(),
    status: boardReportStatusEnum('status').notNull().default('OPEN'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    reviewedBy: uuid('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
  },
  (table) => [
    check(
      'board_reports_user_target_check',
      sql`(${table.reportType} = 'BOARD' AND ${table.targetUserId} IS NULL) OR (${table.reportType} = 'USER' AND ${table.boardId} IS NULL)`,
    ),
    uniqueIndex('board_reports_open_reporter_board_idx')
      .on(table.boardId, table.reporterId)
      .where(sql`${table.reportType} = 'BOARD' AND ${table.status} = 'OPEN'`),
    uniqueIndex('board_reports_open_reporter_user_idx')
      .on(table.targetUserId, table.reporterId)
      .where(sql`${table.reportType} = 'USER' AND ${table.status} = 'OPEN'`),
    index('board_reports_status_created_idx').on(table.status, table.createdAt),
  ],
);

export const userBlocks = pgTable(
  'user_blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedUserId: uuid('blocked_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerId, table.blockedUserId] }),
    check(
      'user_blocks_no_self_check',
      sql`${table.blockerId} <> ${table.blockedUserId}`,
    ),
    index('user_blocks_blocked_user_idx').on(table.blockedUserId),
  ],
);

export const adminActions = pgTable(
  'admin_actions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id').notNull(),
    targetId: uuid('target_id').notNull(),
    action: text('action').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('admin_actions_created_idx').on(table.createdAt, table.id)],
);

export const discoveryBanners = pgTable('discovery_banners', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  imageUrl: text('image_url').notNull(),
  badge: text('badge').notNull(),
  icon: text('icon', {
    enum: ['winter', 'desert', 'coast', 'adventure'],
  }).notNull(),
  citySlug: text('city_slug').notNull(),
  position: integer('position').notNull().default(0),
  active: boolean('active').notNull().default(false),
});

export type DiscoveryBanner = typeof discoveryBanners.$inferSelect;
export type NewDiscoveryBanner = typeof discoveryBanners.$inferInsert;

export const boardReportsRelations = relations(boardReports, ({ one }) => ({
  board: one(boards, {
    fields: [boardReports.boardId],
    references: [boards.id],
  }),
  reporter: one(users, {
    fields: [boardReports.reporterId],
    references: [users.id],
  }),
  reviewer: one(users, {
    fields: [boardReports.reviewedBy],
    references: [users.id],
  }),
}));

export const usersRelations = relations(users, ({ many }) => ({
  boards: many(boards),
  memberships: many(boardMembers),
  saves: many(boardSaves),
  savedPlaces: many(savedPlaces),
  likes: many(likes),
  comments: many(comments),
  refreshTokens: many(refreshTokens),
  following: many(follows),
  conversationsCreated: many(conversations),
  chatMemberships: many(conversationMembers),
  sentMessages: many(messages),
}));

export const boardCategoriesRelations = relations(
  boardCategories,
  ({ many }) => ({
    boards: many(boards),
  }),
);

export const boardsRelations = relations(boards, ({ one, many }) => ({
  budget: one(boardBudgets),
  itinerary: one(boardItineraries),
  itineraryShare: one(boardItineraryShares),
  expenses: many(boardExpenses),
  owner: one(users, { fields: [boards.ownerId], references: [users.id] }),
  category: one(boardCategories, {
    fields: [boards.categoryId],
    references: [boardCategories.id],
  }),
  members: many(boardMembers),
  sections: many(boardSections),
  items: many(boardItems),
  checklists: many(boardChecklistGroups),
  announcements: many(boardAnnouncements),
  notes: many(boardNotes),
  saves: many(boardSaves),
  likes: many(likes),
  comments: many(comments),
}));

export const boardBudgetsRelations = relations(boardBudgets, ({ one }) => ({
  board: one(boards, {
    fields: [boardBudgets.boardId],
    references: [boards.id],
  }),
}));

export const boardItinerariesRelations = relations(
  boardItineraries,
  ({ one }) => ({
    board: one(boards, {
      fields: [boardItineraries.boardId],
      references: [boards.id],
    }),
  }),
);

export const boardItinerarySharesRelations = relations(
  boardItineraryShares,
  ({ one }) => ({
    board: one(boards, {
      fields: [boardItineraryShares.boardId],
      references: [boards.id],
    }),
  }),
);

export const boardExpensesRelations = relations(boardExpenses, ({ one }) => ({
  board: one(boards, {
    fields: [boardExpenses.boardId],
    references: [boards.id],
  }),
}));

export type BoardBudget = typeof boardBudgets.$inferSelect;
export type NewBoardBudget = typeof boardBudgets.$inferInsert;
export type BoardExpense = typeof boardExpenses.$inferSelect;
export type NewBoardExpense = typeof boardExpenses.$inferInsert;
export type BoardItinerary = typeof boardItineraries.$inferSelect;
export type NewBoardItinerary = typeof boardItineraries.$inferInsert;
export type BoardItineraryShare = typeof boardItineraryShares.$inferSelect;
export type NewBoardItineraryShare = typeof boardItineraryShares.$inferInsert;

export const boardMembersRelations = relations(boardMembers, ({ one }) => ({
  board: one(boards, {
    fields: [boardMembers.boardId],
    references: [boards.id],
  }),
  user: one(users, { fields: [boardMembers.userId], references: [users.id] }),
}));

export const boardSectionsRelations = relations(
  boardSections,
  ({ one, many }) => ({
    board: one(boards, {
      fields: [boardSections.boardId],
      references: [boards.id],
    }),
    items: many(boardItems),
  }),
);

export const boardItemsRelations = relations(boardItems, ({ one }) => ({
  board: one(boards, { fields: [boardItems.boardId], references: [boards.id] }),
  section: one(boardSections, {
    fields: [boardItems.sectionId],
    references: [boardSections.id],
  }),
}));

export const boardChecklistGroupsRelations = relations(
  boardChecklistGroups,
  ({ one, many }) => ({
    board: one(boards, {
      fields: [boardChecklistGroups.boardId],
      references: [boards.id],
    }),
    creator: one(users, {
      fields: [boardChecklistGroups.createdBy],
      references: [users.id],
    }),
    tasks: many(boardChecklistTasks),
  }),
);

export const boardChecklistTasksRelations = relations(
  boardChecklistTasks,
  ({ one }) => ({
    group: one(boardChecklistGroups, {
      fields: [boardChecklistTasks.groupId],
      references: [boardChecklistGroups.id],
    }),
    assignee: one(users, {
      fields: [boardChecklistTasks.assignedTo],
      references: [users.id],
      relationName: 'checklistAssignee',
    }),
    completer: one(users, {
      fields: [boardChecklistTasks.completedBy],
      references: [users.id],
      relationName: 'checklistCompleter',
    }),
    creator: one(users, {
      fields: [boardChecklistTasks.createdBy],
      references: [users.id],
    }),
  }),
);

export const boardAnnouncementsRelations = relations(
  boardAnnouncements,
  ({ one, many }) => ({
    board: one(boards, {
      fields: [boardAnnouncements.boardId],
      references: [boards.id],
    }),
    author: one(users, {
      fields: [boardAnnouncements.createdBy],
      references: [users.id],
    }),
    reads: many(boardAnnouncementReads),
  }),
);

export const boardNotesRelations = relations(boardNotes, ({ one }) => ({
  board: one(boards, {
    fields: [boardNotes.boardId],
    references: [boards.id],
  }),
  author: one(users, {
    fields: [boardNotes.createdBy],
    references: [users.id],
  }),
  relatedItem: one(boardItems, {
    fields: [boardNotes.relatedItemId],
    references: [boardItems.id],
  }),
  section: one(boardSections, {
    fields: [boardNotes.sectionId],
    references: [boardSections.id],
  }),
}));

export const boardAnnouncementReadsRelations = relations(
  boardAnnouncementReads,
  ({ one }) => ({
    announcement: one(boardAnnouncements, {
      fields: [boardAnnouncementReads.announcementId],
      references: [boardAnnouncements.id],
    }),
    user: one(users, {
      fields: [boardAnnouncementReads.userId],
      references: [users.id],
    }),
  }),
);

export const boardSavesRelations = relations(boardSaves, ({ one }) => ({
  board: one(boards, { fields: [boardSaves.boardId], references: [boards.id] }),
  user: one(users, { fields: [boardSaves.userId], references: [users.id] }),
}));

export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  user: one(users, { fields: [refreshTokens.userId], references: [users.id] }),
}));

// ─────────────────────────────────────────────────────────────
// password_reset_tokens  (for forgot / reset password flow)
// ─────────────────────────────────────────────────────────────

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 hash of the raw token — never store the token itself. */
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('password_reset_tokens_user_id_idx').on(table.userId),
    index('password_reset_tokens_token_hash_idx').on(table.tokenHash),
  ],
);

export const passwordResetTokensRelations = relations(
  passwordResetTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [passwordResetTokens.userId],
      references: [users.id],
    }),
  }),
);

export const followsRelations = relations(follows, ({ one }) => ({
  follower: one(users, {
    fields: [follows.followerId],
    references: [users.id],
  }),
}));

export const likesRelations = relations(likes, ({ one }) => ({
  board: one(boards, { fields: [likes.boardId], references: [boards.id] }),
  user: one(users, { fields: [likes.userId], references: [users.id] }),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
  board: one(boards, { fields: [comments.boardId], references: [boards.id] }),
  user: one(users, { fields: [comments.userId], references: [users.id] }),
}));

export const conversationsRelations = relations(
  conversations,
  ({ one, many }) => ({
    board: one(boards, {
      fields: [conversations.boardId],
      references: [boards.id],
    }),
    creator: one(users, {
      fields: [conversations.createdBy],
      references: [users.id],
    }),
    members: many(conversationMembers),
    messages: many(messages),
  }),
);

export const conversationMembersRelations = relations(
  conversationMembers,
  ({ one }) => ({
    conversation: one(conversations, {
      fields: [conversationMembers.conversationId],
      references: [conversations.id],
    }),
    user: one(users, {
      fields: [conversationMembers.userId],
      references: [users.id],
    }),
  }),
);

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  sender: one(users, { fields: [messages.senderId], references: [users.id] }),
}));

export const chatPollVotesRelations = relations(chatPollVotes, ({ one }) => ({
  message: one(messages, {
    fields: [chatPollVotes.messageId],
    references: [messages.id],
  }),
  user: one(users, { fields: [chatPollVotes.userId], references: [users.id] }),
}));

export const collaborationInvitationsRelations = relations(
  collaborationInvitations,
  ({ one }) => ({
    board: one(boards, {
      fields: [collaborationInvitations.boardId],
      references: [boards.id],
    }),
    conversation: one(conversations, {
      fields: [collaborationInvitations.conversationId],
      references: [conversations.id],
    }),
    inviter: one(users, {
      fields: [collaborationInvitations.inviterId],
      references: [users.id],
      relationName: 'sentInvitations',
    }),
    recipient: one(users, {
      fields: [collaborationInvitations.recipientId],
      references: [users.id],
      relationName: 'receivedInvitations',
    }),
  }),
);

// ─────────────────────────────────────────────────────────────
// user_settings
// ─────────────────────────────────────────────────────────────

export const themeModeEnum = pgEnum('theme_mode', ['SYSTEM', 'LIGHT', 'DARK']);

/** Per-user preferences (1:1 with users). Created on first read or signup. */
export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  themeMode: themeModeEnum('theme_mode').notNull().default('SYSTEM'),
  notificationsEnabled: boolean('notifications_enabled')
    .notNull()
    .default(true),
  notificationPreferences: jsonb('notification_preferences')
    .$type<NotificationPreferences>()
    .notNull()
    .default(DEFAULT_NOTIFICATION_PREFERENCES),
  emailUpdates: boolean('email_updates').notNull().default(false),
  /** ISO 4217 currency code used for budget display. */
  currency: text('currency').notNull().default('USD'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const userSettingsRelations = relations(userSettings, ({ one }) => ({
  user: one(users, {
    fields: [userSettings.userId],
    references: [users.id],
  }),
}));

// ─────────────────────────────────────────────────────────────
// push_tokens  (device push tokens for FCM / Expo push)
// ─────────────────────────────────────────────────────────────

export const pushTokens = pgTable(
  'push_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Device push token (Expo push token on mobile, FCM vapid subscription on web). */
    token: text('token').notNull().unique(),
    /** Platform: EXPO | FCM | WEB_PUSH */
    platform: text('platform').notNull().default('EXPO'),
    /** Last time this token was verified/used. */
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('push_tokens_user_id_idx').on(table.userId)],
);

export const pushTokensRelations = relations(pushTokens, ({ one }) => ({
  user: one(users, {
    fields: [pushTokens.userId],
    references: [users.id],
  }),
}));

// ─────────────────────────────────────────────────────────────
// notifications
// ─────────────────────────────────────────────────────────────

export const notificationTypes = pgEnum('notification_type', [
  'FOLLOW_REQUEST',
  'NEW_FOLLOWER',
  'NEW_BOARD_FOLLOWER',
  'NEW_COMMENT',
  'NEW_LIKE',
  'NEW_SAVE',
  'NEW_CHAT_MESSAGE',
  'MENTION',
  'TRIP_REMINDER',
  'BOARD_ANNOUNCEMENT',
]);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: notificationTypes('type').notNull(),
    /** Actor user id (who triggered the notification). */
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Target entity id (board id, comment id, conversation id, etc.) */
    targetId: uuid('target_id'),
    /** Target entity type (BOARD, COMMENT, CONVERSATION, USER). */
    targetType: text('target_type'),
    /** Optional metadata as JSON (e.g. comment excerpt, board title). */
    metadata: jsonb('metadata'),
    /** Whether the user has read this notification. */
    read: boolean('read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('notifications_user_id_idx').on(table.userId),
    index('notifications_user_read_idx').on(table.userId, table.read),
    index('notifications_created_idx').on(table.createdAt),
  ],
);

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
  actor: one(users, {
    fields: [notifications.actorId],
    references: [users.id],
  }),
}));

// ─────────────────────────────────────────────────────────────
// experiences (traveler place tips)
// ─────────────────────────────────────────────────────────────

export const experienceAudienceEnum = pgEnum('experience_audience', [
  'PUBLIC',
  'FOLLOWERS',
]);

export const experienceStatusEnum = pgEnum('experience_status', [
  'PUBLISHED',
  'HIDDEN',
  'REMOVED',
]);

/** Permitted catalog summary stored with a post; never a full provider payload. */
export interface ExperiencePlaceSnapshot {
  placeId: string;
  name: string;
  locality: string;
  imageUrl: string | null;
  category: string | null;
  attribution: string | null;
}

export const experiences = pgTable(
  'experiences',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    placeId: text('place_id').notNull(),
    placeSource: text('place_source').notNull().default('catalog'),
    place: jsonb('place').$type<ExperiencePlaceSnapshot>().notNull(),
    caption: text('caption').notNull().default(''),
    highlights: text('highlights')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    audience: experienceAudienceEnum('audience').notNull().default('PUBLIC'),
    status: experienceStatusEnum('status').notNull().default('PUBLISHED'),
    idempotencyKey: text('idempotency_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('experiences_author_idempotency_idx').on(
      table.authorId,
      table.idempotencyKey,
    ),
    index('experiences_feed_idx').on(table.createdAt, table.id),
    index('experiences_author_idx').on(table.authorId, table.createdAt),
    index('experiences_place_idx').on(table.placeId),
  ],
);

export const experienceMedia = pgTable(
  'experience_media',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    experienceId: uuid('experience_id').references(() => experiences.id, {
      onDelete: 'cascade',
    }),
    url: text('url').notNull(),
    storageKey: text('storage_key'),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('experience_media_experience_idx').on(
      table.experienceId,
      table.position,
    ),
    index('experience_media_owner_idx').on(table.ownerId, table.createdAt),
  ],
);

export const experiencesRelations = relations(experiences, ({ one, many }) => ({
  author: one(users, {
    fields: [experiences.authorId],
    references: [users.id],
  }),
  media: many(experienceMedia),
}));

export const experienceMediaRelations = relations(
  experienceMedia,
  ({ one }) => ({
    experience: one(experiences, {
      fields: [experienceMedia.experienceId],
      references: [experiences.id],
    }),
    owner: one(users, {
      fields: [experienceMedia.ownerId],
      references: [users.id],
    }),
  }),
);

// ─────────────────────────────────────────────────────────────
// Inferred types
// ─────────────────────────────────────────────────────────────

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type AdminAction = typeof adminActions.$inferSelect;
export type NewAdminAction = typeof adminActions.$inferInsert;
export type Board = typeof boards.$inferSelect;
export type NewBoard = typeof boards.$inferInsert;
export type BoardReport = typeof boardReports.$inferSelect;
export type NewBoardReport = typeof boardReports.$inferInsert;
export type UserBlock = typeof userBlocks.$inferSelect;
export type BoardMember = typeof boardMembers.$inferSelect;
export type BoardMemberPermissionOverride =
  typeof boardMemberPermissionOverrides.$inferSelect;
export type BoardSection = typeof boardSections.$inferSelect;
export type BoardItem = typeof boardItems.$inferSelect;
export type BoardChecklistGroup = typeof boardChecklistGroups.$inferSelect;
export type NewBoardChecklistGroup = typeof boardChecklistGroups.$inferInsert;
export type BoardChecklistTask = typeof boardChecklistTasks.$inferSelect;
export type NewBoardChecklistTask = typeof boardChecklistTasks.$inferInsert;
export type BoardSave = typeof boardSaves.$inferSelect;
export type Follow = typeof follows.$inferSelect;
export type Like = typeof likes.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type RefreshToken = typeof refreshTokens.$inferSelect;
export type NewRefreshToken = typeof refreshTokens.$inferInsert;
export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;
export type ConversationMember = typeof conversationMembers.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type ChatPollVote = typeof chatPollVotes.$inferSelect;
export type NewChatPollVote = typeof chatPollVotes.$inferInsert;
export type CollaborationInvitationRow =
  typeof collaborationInvitations.$inferSelect;
export type NewCollaborationInvitation =
  typeof collaborationInvitations.$inferInsert;
export type NewMessage = typeof messages.$inferInsert;
export type UserSettingsRow = typeof userSettings.$inferSelect;
export type NewUserSettings = typeof userSettings.$inferInsert;
export type PushToken = typeof pushTokens.$inferSelect;
export type NewPushToken = typeof pushTokens.$inferInsert;
export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type Experience = typeof experiences.$inferSelect;
export type NewExperience = typeof experiences.$inferInsert;
export type ExperienceMedia = typeof experienceMedia.$inferSelect;
export type NewExperienceMedia = typeof experienceMedia.$inferInsert;
