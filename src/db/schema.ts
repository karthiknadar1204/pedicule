import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  ConnectionId,
  JobId,
  ProjectId,
  UserId,
  WorkspaceId,
} from "@/lib/domain/ids";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull();

export const onboardingStep = pgEnum("onboarding_step", [
  "website",
  "connections",
  "questions",
  "review",
  "complete",
]);
export const projectStatus = pgEnum("project_status", [
  "draft",
  "active",
  "archived",
]);
export const connectionProvider = pgEnum("connection_provider", [
  "google_search_console",
  "google_analytics",
  "github",
]);
export const connectionStatus = pgEnum("connection_status", [
  "pending",
  "needs_selection",
  "ready",
  "needs_attention",
  "disconnected",
]);
export const jobKind = pgEnum("job_kind", [
  "monitoring",
  "google_sync",
  "seo_review",
  "repository_change",
  "publication_check",
]);
export const jobStatus = pgEnum("job_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
]);

export const users = pgTable(
  "users",
  {
    id: text("id").$type<UserId>().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text("image"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("users_id_format", sql`${table.id} ~ '^[A-Za-z0-9_-]{1,128}$'`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("accounts_user_idx").on(table.userId),
    unique("accounts_provider_identity_unique").on(
      table.providerId,
      table.accountId,
    ),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").$type<WorkspaceId>().defaultRandom().primaryKey(),
    ownerId: text("owner_id")
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    onboardingStep: onboardingStep("onboarding_step")
      .default("website")
      .notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("workspaces_owner_unique").on(table.ownerId),
    check("workspaces_name_nonempty", sql`length(trim(${table.name})) > 0`),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").$type<ProjectId>().defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .$type<WorkspaceId>()
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    websiteUrl: text("website_url").notNull(),
    countryCode: text("country_code").default("US").notNull(),
    languageCode: text("language_code").default("en").notNull(),
    status: projectStatus("status").default("draft").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("projects_id_workspace_unique").on(table.id, table.workspaceId),
    index("projects_workspace_idx").on(table.workspaceId),
    check("projects_name_nonempty", sql`length(trim(${table.name})) > 0`),
    check(
      "projects_website_http",
      sql`${table.websiteUrl} ~ '^https?://[^/[:space:]]+'`,
    ),
    check("projects_country_format", sql`${table.countryCode} ~ '^[A-Z]{2}$'`),
  ],
);

export const connections = pgTable(
  "connections",
  {
    id: uuid("id").$type<ConnectionId>().defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    provider: connectionProvider("provider").notNull(),
    status: connectionStatus("status").default("pending").notNull(),
    externalAccountId: text("external_account_id"),
    resourceId: text("resource_id"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({
      name: "connections_project_workspace_fk",
      columns: [table.projectId, table.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    unique("connections_project_provider_unique").on(
      table.projectId,
      table.provider,
    ),
    index("connections_workspace_idx").on(table.workspaceId),
    check(
      "connections_account_required",
      sql`${table.status} not in ('needs_selection', 'ready') or nullif(trim(${table.externalAccountId}), '') is not null`,
    ),
    check(
      "connections_ready_verified",
      sql`${table.status} <> 'ready' or (${table.verifiedAt} is not null and nullif(trim(${table.resourceId}), '') is not null)`,
    ),
  ],
);

export const backgroundJobs = pgTable(
  "background_jobs",
  {
    id: uuid("id").$type<JobId>().defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    kind: jobKind("kind").notNull(),
    status: jobStatus("status").default("queued").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    maxAttempts: integer("max_attempts").default(3).notNull(),
    lastError: text("last_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({
      name: "jobs_project_workspace_fk",
      columns: [table.projectId, table.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    unique("jobs_request_unique").on(
      table.projectId,
      table.kind,
      table.idempotencyKey,
    ),
    index("jobs_workspace_created_idx").on(table.workspaceId, table.createdAt),
    index("jobs_status_idx").on(table.status),
    check("jobs_key_nonempty", sql`length(trim(${table.idempotencyKey})) > 0`),
    check(
      "jobs_attempts_valid",
      sql`${table.maxAttempts} > 0 and ${table.attempts} >= 0 and ${table.attempts} <= ${table.maxAttempts}`,
    ),
    check(
      "jobs_running_started",
      sql`${table.status} <> 'running' or ${table.startedAt} is not null`,
    ),
    check(
      "jobs_terminal_finished",
      sql`(${table.status} in ('succeeded', 'failed', 'cancelled')) = (${table.finishedAt} is not null)`,
    ),
    check(
      "jobs_failed_error",
      sql`${table.status} <> 'failed' or nullif(trim(${table.lastError}), '') is not null`,
    ),
  ],
);
