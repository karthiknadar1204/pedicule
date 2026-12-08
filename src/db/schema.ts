import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  RunSnapshot,
  Source,
  Mention,
  EngineSelection,
  CredentialProvider,
} from "@/lib/monitoring/types";
import type {
  SearchConsoleInput,
  SearchConsoleReport,
} from "@/lib/search-console/types";
import type { SeoAgentEvent } from "@/lib/seo/activity-types";
import type {
  SeoIntakeSource,
  SeoIntakeCheckpoint,
  SeoIntakeSnapshot,
} from "@/lib/seo/intake-types";
import type {
  SeoBaseline,
  SeoReviewInput,
  SeoReviewResult,
  SeoFact,
  SeoRevisionInput,
  SeoRevisionResult,
  SeoDecisionKind,
  SeoDeliveryStatus,
  SeoDeliverySnapshot,
  SeoDeliveryRemote,
  SeoPullRequestState,
  SeoPublicationResult,
} from "@/lib/seo/types";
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
  "seo_intake",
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
    unique("workspaces_id_owner_unique").on(table.id, table.ownerId),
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
    accountIdentity: jsonb("account_identity").$type<{
      email: string;
      name: string | null;
      subject: string;
    }>(),
    pendingAccountId: text("pending_account_id"),
    pendingIdentity: jsonb("pending_identity").$type<{
      email: string;
      name: string | null;
      subject: string;
    }>(),
    authorizationStateHash: text("authorization_state_hash"),
    authorizationExpiresAt: timestamp("authorization_expires_at", {
      withTimezone: true,
    }),
    authorizationReturnPath: text("authorization_return_path"),
    authorizationConsumedAt: timestamp("authorization_consumed_at", {
      withTimezone: true,
    }),
    authMode: text("auth_mode")
      .$type<"reporting" | "management">()
      .default("reporting")
      .notNull(),
    pendingAuthMode: text("pending_auth_mode").$type<
      "reporting" | "management"
    >(),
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
    unique("connections_scope_unique").on(
      table.id,
      table.projectId,
      table.workspaceId,
    ),
    unique("connections_project_provider_unique").on(
      table.projectId,
      table.provider,
    ),
    index("connections_workspace_idx").on(table.workspaceId),
    uniqueIndex("connections_authorization_state_unique").on(
      table.authorizationStateHash,
    ),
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
    unique("jobs_id_project_workspace_unique").on(
      table.id,
      table.projectId,
      table.workspaceId,
    ),
    unique("jobs_request_unique").on(
      table.projectId,
      table.kind,
      table.idempotencyKey,
    ),
    index("jobs_workspace_created_idx").on(table.workspaceId, table.createdAt),
    index("jobs_status_idx").on(table.status),
    uniqueIndex("jobs_active_seo_project_unique")
      .on(table.projectId)
      .where(
        sql`${table.kind} in ('seo_review','repository_change','publication_check') and ${table.status} in ('queued','running')`,
      ),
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

export const monitoringProfiles = pgTable(
  "monitoring_profiles",
  {
    projectId: uuid("project_id").$type<ProjectId>().primaryKey(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    brandName: text("brand_name").notNull(),
    aliases: jsonb("aliases").$type<string[]>().default([]).notNull(),
    description: text("description").default("").notNull(),
    engines: jsonb("engines").$type<EngineSelection[]>().notNull(),
    replicates: integer("replicates").default(1).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "monitoring_profiles_scope_fk",
    }).onDelete("cascade"),
    check(
      "monitoring_profiles_replicates",
      sql`${t.replicates} between 1 and 10`,
    ),
    check(
      "monitoring_profiles_brand",
      sql`length(trim(${t.brandName})) between 1 and 120`,
    ),
  ],
);

export const monitoringTopics = pgTable(
  "monitoring_topics",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    name: text("name").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "monitoring_topics_scope_fk",
    }).onDelete("cascade"),
    unique("monitoring_topics_scope_unique").on(
      t.id,
      t.projectId,
      t.workspaceId,
    ),
    check(
      "monitoring_topics_name",
      sql`length(trim(${t.name})) between 1 and 160`,
    ),
  ],
);

export const monitoringQuestions = pgTable(
  "monitoring_questions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    topicId: uuid("topic_id").notNull(),
    text: text("text").notNull(),
    active: boolean("active").default(true).notNull(),
    source: text("source").$type<"manual" | "ai">().default("manual").notNull(),
    specificity: text("specificity")
      .$type<"general" | "mid" | "niche">()
      .default("general")
      .notNull(),
    kind: text("kind")
      .$type<"neutral" | "branded">()
      .default("neutral")
      .notNull(),
    targetUrl: text("target_url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.topicId, t.projectId, t.workspaceId],
      foreignColumns: [
        monitoringTopics.id,
        monitoringTopics.projectId,
        monitoringTopics.workspaceId,
      ],
      name: "monitoring_questions_topic_scope_fk",
    }).onDelete("cascade"),
    check(
      "monitoring_questions_text",
      sql`length(trim(${t.text})) between 1 and 2000`,
    ),
    check(
      "monitoring_questions_variants",
      sql`${t.source} in ('manual','ai') and ${t.kind} in ('neutral','branded') and ${t.specificity} in ('general','mid','niche')`,
    ),
    index("monitoring_questions_project_idx").on(t.projectId),
  ],
);

export const monitoringCompetitors = pgTable(
  "monitoring_competitors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    name: text("name").notNull(),
    aliases: jsonb("aliases").$type<string[]>().default([]).notNull(),
    domain: text("domain"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "monitoring_competitors_scope_fk",
    }).onDelete("cascade"),
    check(
      "monitoring_competitors_name",
      sql`length(trim(${t.name})) between 1 and 120`,
    ),
  ],
);

export const monitoringCredentials = pgTable(
  "monitoring_credentials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    provider: text("provider").$type<CredentialProvider>().notNull(),
    ciphertext: text("ciphertext").notNull(),
    hint: text("hint").notNull(),
    searchVerified: jsonb("search_verified")
      .$type<string[]>()
      .default([])
      .notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "monitoring_credentials_scope_fk",
    }).onDelete("cascade"),
    unique("monitoring_credentials_provider_unique").on(
      t.projectId,
      t.provider,
    ),
    check(
      "monitoring_credentials_provider",
      sql`${t.provider} in ('openai','anthropic','google','perplexity','concentrate')`,
    ),
  ],
);

export const monitoringRuns = pgTable(
  "monitoring_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    jobId: uuid("job_id").$type<JobId>().notNull(),
    requestId: uuid("request_id").notNull(),
    status: text("status")
      .$type<"queued" | "running" | "completed" | "partial" | "failed">()
      .default("queued")
      .notNull(),
    snapshot: jsonb("snapshot").$type<RunSnapshot>().notNull(),
    generation: integer("generation").default(0).notNull(),
    dispatchError: text("dispatch_error"),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.jobId, t.projectId, t.workspaceId],
      foreignColumns: [
        backgroundJobs.id,
        backgroundJobs.projectId,
        backgroundJobs.workspaceId,
      ],
      name: "monitoring_runs_job_scope_fk",
    }).onDelete("cascade"),
    unique("monitoring_runs_scope_unique").on(t.id, t.projectId, t.workspaceId),
    unique("monitoring_runs_request_unique").on(t.projectId, t.requestId),
    uniqueIndex("monitoring_runs_active_unique")
      .on(t.projectId)
      .where(sql`${t.status} in ('queued','running')`),
    check(
      "monitoring_runs_status",
      sql`${t.status} in ('queued','running','completed','partial','failed')`,
    ),
    index("monitoring_runs_status_idx").on(t.status),
  ],
);

export const monitoringAnswers = pgTable(
  "monitoring_answers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id").notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    questionId: uuid("question_id").notNull(),
    engineKey: text("engine_key").notNull(),
    replicate: integer("replicate").notNull(),
    attempt: integer("attempt").default(0).notNull(),
    status: text("status")
      .$type<"pending" | "running" | "succeeded" | "failed">()
      .default("pending")
      .notNull(),
    text: text("text"),
    sources: jsonb("sources").$type<Source[]>().default([]).notNull(),
    mentions: jsonb("mentions").$type<Mention[]>().default([]).notNull(),
    actualModel: text("actual_model"),
    grounding: text("grounding").$type<
      "confirmed" | "unconfirmed" | "disabled"
    >(),
    analysisStatus: text("analysis_status")
      .$type<"pending" | "complete" | "failed" | "not_needed">()
      .default("pending")
      .notNull(),
    analysisError: text("analysis_error"),
    error: text("error"),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.runId, t.projectId, t.workspaceId],
      foreignColumns: [
        monitoringRuns.id,
        monitoringRuns.projectId,
        monitoringRuns.workspaceId,
      ],
      name: "monitoring_answers_run_scope_fk",
    }).onDelete("cascade"),
    unique("monitoring_answers_slot_unique").on(
      t.runId,
      t.questionId,
      t.engineKey,
      t.replicate,
    ),
    check(
      "monitoring_answers_replicate",
      sql`${t.replicate} between 1 and 10 and ${t.attempt} >= 0`,
    ),
    check(
      "monitoring_answers_status",
      sql`${t.status} in ('pending','running','succeeded','failed') and ${t.analysisStatus} in ('pending','complete','failed','not_needed')`,
    ),
    check(
      "monitoring_answers_success",
      sql`${t.status} <> 'succeeded' or (${t.text} is not null and ${t.actualModel} is not null and ${t.grounding} is not null)`,
    ),
    index("monitoring_answers_run_idx").on(t.runId),
  ],
);

export const monitoringUsage = pgTable(
  "monitoring_usage",
  {
    ownerId: text("owner_id")
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    kind: text("kind").$type<"trial" | "analysis">().notNull(),
    used: integer("used").default(0).notNull(),
    limit: integer("limit").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("monitoring_usage_owner_period_kind_unique").on(
      t.ownerId,
      t.period,
      t.kind,
    ),
    check(
      "monitoring_usage_quota",
      sql`${t.used} >= 0 and ${t.used} <= ${t.limit} and ${t.limit} > 0`,
    ),
    check("monitoring_usage_kind", sql`${t.kind} in ('trial','analysis')`),
  ],
);

export const searchConsoleSyncs = pgTable(
  "search_console_syncs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    connectionId: uuid("connection_id").$type<ConnectionId>().notNull(),
    jobId: uuid("job_id").$type<JobId>().notNull(),
    requestId: uuid("request_id").notNull(),
    status: text("status")
      .$type<"queued" | "running" | "completed" | "failed">()
      .default("queued")
      .notNull(),
    input: jsonb("input").$type<SearchConsoleInput>().notNull(),
    report: jsonb("report").$type<SearchConsoleReport>(),
    generation: integer("generation").default(0).notNull(),
    error: text("error"),
    dispatchError: text("dispatch_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "search_console_syncs_project_scope_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.connectionId, t.projectId, t.workspaceId],
      foreignColumns: [
        connections.id,
        connections.projectId,
        connections.workspaceId,
      ],
      name: "search_console_syncs_connection_scope_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.jobId, t.projectId, t.workspaceId],
      foreignColumns: [
        backgroundJobs.id,
        backgroundJobs.projectId,
        backgroundJobs.workspaceId,
      ],
      name: "search_console_syncs_job_scope_fk",
    }).onDelete("cascade"),
    unique("search_console_syncs_request_unique").on(t.projectId, t.requestId),
    uniqueIndex("search_console_syncs_active_unique")
      .on(t.projectId)
      .where(sql`${t.status} in ('queued','running')`),
    index("search_console_syncs_project_created_idx").on(
      t.projectId,
      t.createdAt,
    ),
    index("search_console_syncs_status_idx").on(t.status),
    check(
      "search_console_syncs_status",
      sql`${t.status} in ('queued','running','completed','failed')`,
    ),
    check(
      "search_console_syncs_report_complete",
      sql`(${t.status} = 'completed') = (${t.report} is not null)`,
    ),
    check(
      "search_console_syncs_terminal_finished",
      sql`(${t.status} in ('completed','failed')) = (${t.finishedAt} is not null)`,
    ),
  ],
);

export const seoAgentEvents = pgTable(
  "seo_agent_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id").$type<JobId>().notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    generation: integer("generation").notNull(),
    sequence: integer("sequence").notNull(),
    event: jsonb("event").$type<SeoAgentEvent>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "seo_agent_events_job_scope_fk",
      columns: [t.jobId, t.projectId, t.workspaceId],
      foreignColumns: [
        backgroundJobs.id,
        backgroundJobs.projectId,
        backgroundJobs.workspaceId,
      ],
    }).onDelete("cascade"),
    unique("seo_agent_events_sequence_unique").on(
      t.jobId,
      t.generation,
      t.sequence,
    ),
    index("seo_agent_events_job_idx").on(t.jobId, t.generation, t.sequence),
    check(
      "seo_agent_events_order",
      sql`${t.generation} > 0 and ${t.sequence} > 0`,
    ),
    check(
      "seo_agent_events_size",
      sql`octet_length(${t.event}::text) <= 160000`,
    ),
    check(
      "seo_agent_events_kind",
      sql`${t.event}->>'kind' in ('agent_started','model_started','model_completed','model_failed','tool_started','tool_completed','tool_failed','decision','agent_finished','agent_stopped')`,
    ),
  ],
);

export const seoReviews = pgTable(
  "seo_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    connectionId: uuid("connection_id").$type<ConnectionId>().notNull(),
    jobId: uuid("job_id").$type<JobId>().notNull(),
    requestId: uuid("request_id").notNull(),
    startRequests: jsonb("start_requests")
      .$type<string[]>()
      .default([])
      .notNull(),
    status: text("status")
      .$type<"queued" | "running" | "ready" | "failed">()
      .default("queued")
      .notNull(),
    input: jsonb("input").$type<SeoReviewInput>().notNull(),
    result: jsonb("result").$type<SeoReviewResult>(),
    confirmedFacts: jsonb("confirmed_facts")
      .$type<SeoFact[]>()
      .default([])
      .notNull(),
    factsVersion: integer("facts_version").default(0).notNull(),
    factsConfirmedAt: timestamp("facts_confirmed_at", { withTimezone: true }),
    currentRevisionNumber: integer("current_revision_number")
      .default(0)
      .notNull(),
    generation: integer("generation").default(0).notNull(),
    error: text("error"),
    dispatchError: text("dispatch_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "seo_reviews_project_scope_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_reviews_connection_scope_fk",
      columns: [t.connectionId, t.projectId, t.workspaceId],
      foreignColumns: [
        connections.id,
        connections.projectId,
        connections.workspaceId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_reviews_job_scope_fk",
      columns: [t.jobId, t.projectId, t.workspaceId],
      foreignColumns: [
        backgroundJobs.id,
        backgroundJobs.projectId,
        backgroundJobs.workspaceId,
      ],
    }).onDelete("cascade"),
    unique("seo_reviews_scope_unique").on(t.id, t.projectId, t.workspaceId),
    unique("seo_reviews_request_unique").on(t.projectId, t.requestId),
    index("seo_reviews_project_created_idx").on(t.projectId, t.createdAt),
    index("seo_reviews_status_idx").on(t.status),
    check(
      "seo_reviews_status",
      sql`${t.status} in ('queued','running','ready','failed')`,
    ),
    check(
      "seo_reviews_result_ready",
      sql`(${t.status} = 'ready') = (${t.result} is not null)`,
    ),
    check(
      "seo_reviews_terminal_finished",
      sql`(${t.status} in ('ready','failed')) = (${t.finishedAt} is not null)`,
    ),
    check(
      "seo_reviews_versions",
      sql`${t.factsVersion} >= 0 and ${t.currentRevisionNumber} >= 0 and ${t.generation} >= 0`,
    ),
  ],
);

export const seoRevisions = pgTable(
  "seo_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reviewId: uuid("review_id").notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    jobId: uuid("job_id").$type<JobId>().notNull(),
    requestId: uuid("request_id").notNull(),
    number: integer("number").notNull(),
    factsVersion: integer("facts_version").notNull(),
    status: text("status")
      .$type<"queued" | "running" | "ready" | "failed">()
      .default("queued")
      .notNull(),
    input: jsonb("input").$type<SeoRevisionInput>().notNull(),
    result: jsonb("result").$type<SeoRevisionResult>(),
    digest: text("digest"),
    generation: integer("generation").default(0).notNull(),
    error: text("error"),
    dispatchError: text("dispatch_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "seo_revisions_review_scope_fk",
      columns: [t.reviewId, t.projectId, t.workspaceId],
      foreignColumns: [
        seoReviews.id,
        seoReviews.projectId,
        seoReviews.workspaceId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_revisions_job_scope_fk",
      columns: [t.jobId, t.projectId, t.workspaceId],
      foreignColumns: [
        backgroundJobs.id,
        backgroundJobs.projectId,
        backgroundJobs.workspaceId,
      ],
    }).onDelete("cascade"),
    unique("seo_revisions_scope_unique").on(t.id, t.projectId, t.workspaceId),
    unique("seo_revisions_review_number_unique").on(t.reviewId, t.number),
    unique("seo_revisions_request_unique").on(t.projectId, t.requestId),
    index("seo_revisions_project_created_idx").on(t.projectId, t.createdAt),
    index("seo_revisions_review_idx").on(t.reviewId),
    index("seo_revisions_status_idx").on(t.status),
    check(
      "seo_revisions_status",
      sql`${t.status} in ('queued','running','ready','failed')`,
    ),
    check(
      "seo_revisions_result_ready",
      sql`(${t.status} = 'ready') = (${t.result} is not null and ${t.digest} is not null)`,
    ),
    check(
      "seo_revisions_digest",
      sql`${t.digest} is null or ${t.digest} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "seo_revisions_terminal_finished",
      sql`(${t.status} in ('ready','failed')) = (${t.finishedAt} is not null)`,
    ),
    check(
      "seo_revisions_versions",
      sql`${t.number} > 0 and ${t.factsVersion} > 0 and ${t.generation} >= 0`,
    ),
  ],
);

export const seoDecisions = pgTable(
  "seo_decisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    revisionId: uuid("revision_id").notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    ownerId: text("owner_id").$type<UserId>().notNull(),
    digest: text("digest").notNull(),
    decision: text("decision").$type<SeoDecisionKind>().notNull(),
    sequence: integer("sequence").notNull(),
    notes: text("notes").default("").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "seo_decisions_revision_scope_fk",
      columns: [t.revisionId, t.projectId, t.workspaceId],
      foreignColumns: [
        seoRevisions.id,
        seoRevisions.projectId,
        seoRevisions.workspaceId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_decisions_owner_scope_fk",
      columns: [t.workspaceId, t.ownerId],
      foreignColumns: [workspaces.id, workspaces.ownerId],
    }).onDelete("cascade"),
    unique("seo_decisions_scope_unique").on(
      t.id,
      t.revisionId,
      t.projectId,
      t.workspaceId,
    ),
    unique("seo_decisions_revision_sequence_unique").on(
      t.revisionId,
      t.sequence,
    ),
    index("seo_decisions_revision_created_idx").on(t.revisionId, t.createdAt),
    check("seo_decisions_sequence", sql`${t.sequence} > 0`),
    check(
      "seo_decisions_kind",
      sql`${t.decision} in ('approve','reject','request_changes')`,
    ),
    check("seo_decisions_digest", sql`${t.digest} ~ '^[a-f0-9]{64}$'`),
  ],
);

export const seoDeliveries = pgTable(
  "seo_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    revisionId: uuid("revision_id").notNull(),
    reviewId: uuid("review_id").notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    approvalId: uuid("approval_id").notNull(),
    jobId: uuid("job_id").$type<JobId>().notNull(),
    requestId: uuid("request_id").notNull(),
    verificationRequestId: uuid("verification_request_id"),
    operation: text("operation")
      .$type<"delivery" | "verification">()
      .default("delivery")
      .notNull(),
    status: text("status")
      .$type<SeoDeliveryStatus>()
      .default("queued")
      .notNull(),
    input: jsonb("input").$type<SeoDeliverySnapshot>().notNull(),
    digest: text("digest").notNull(),
    remote: jsonb("remote").$type<SeoDeliveryRemote>().notNull(),
    outcomeUnknown: boolean("outcome_unknown").default(false).notNull(),
    pullRequestState: jsonb("pull_request_state").$type<SeoPullRequestState>(),
    publication: jsonb("publication").$type<SeoPublicationResult>(),
    generation: integer("generation").default(0).notNull(),
    error: text("error"),
    dispatchError: text("dispatch_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "seo_deliveries_revision_scope_fk",
      columns: [t.revisionId, t.projectId, t.workspaceId],
      foreignColumns: [
        seoRevisions.id,
        seoRevisions.projectId,
        seoRevisions.workspaceId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_deliveries_review_scope_fk",
      columns: [t.reviewId, t.projectId, t.workspaceId],
      foreignColumns: [
        seoReviews.id,
        seoReviews.projectId,
        seoReviews.workspaceId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_deliveries_approval_scope_fk",
      columns: [t.approvalId, t.revisionId, t.projectId, t.workspaceId],
      foreignColumns: [
        seoDecisions.id,
        seoDecisions.revisionId,
        seoDecisions.projectId,
        seoDecisions.workspaceId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_deliveries_job_scope_fk",
      columns: [t.jobId, t.projectId, t.workspaceId],
      foreignColumns: [
        backgroundJobs.id,
        backgroundJobs.projectId,
        backgroundJobs.workspaceId,
      ],
    }).onDelete("cascade"),
    unique("seo_deliveries_revision_unique").on(t.revisionId),
    unique("seo_deliveries_id_project_workspace_unique").on(
      t.id,
      t.projectId,
      t.workspaceId,
    ),
    unique("seo_deliveries_request_unique").on(t.projectId, t.requestId),
    unique("seo_deliveries_verification_request_unique").on(
      t.projectId,
      t.verificationRequestId,
    ),
    index("seo_deliveries_project_created_idx").on(t.projectId, t.createdAt),
    index("seo_deliveries_status_idx").on(t.status),
    check(
      "seo_deliveries_status",
      sql`${t.status} in ('queued','running','draft_pr','failed','needs_review','merged','deployment_pending','live_verified')`,
    ),
    check(
      "seo_deliveries_operation",
      sql`${t.operation} in ('delivery','verification')`,
    ),
    check("seo_deliveries_digest", sql`${t.digest} ~ '^[a-f0-9]{64}$'`),
    check(
      "seo_deliveries_terminal_finished",
      sql`(${t.status} not in ('queued','running')) = (${t.finishedAt} is not null)`,
    ),
  ],
);

export const seoIntakes = pgTable(
  "seo_intakes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    jobId: uuid("job_id").$type<JobId>().notNull(),
    requestId: uuid("request_id").notNull(),
    startRequests: jsonb("start_requests")
      .$type<string[]>()
      .default([])
      .notNull(),
    source: jsonb("source").$type<SeoIntakeSource>().notNull(),
    checkpoint: jsonb("checkpoint").$type<SeoIntakeCheckpoint>(),
    snapshot: jsonb("snapshot").$type<SeoIntakeSnapshot>(),
    digest: text("digest"),
    status: text("status")
      .$type<"queued" | "running" | "paused" | "ready" | "failed">()
      .default("queued")
      .notNull(),
    generation: integer("generation").default(0).notNull(),
    revision: integer("revision").default(0).notNull(),
    resumeRequests: jsonb("resume_requests")
      .$type<string[]>()
      .default([])
      .notNull(),
    error: text("error"),
    dispatchError: text("dispatch_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "seo_intakes_project_scope_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "seo_intakes_job_scope_fk",
      columns: [t.jobId, t.projectId, t.workspaceId],
      foreignColumns: [
        backgroundJobs.id,
        backgroundJobs.projectId,
        backgroundJobs.workspaceId,
      ],
    }).onDelete("cascade"),
    unique("seo_intakes_request_unique").on(t.projectId, t.requestId),
    unique("seo_intakes_scope_unique").on(t.id, t.projectId, t.workspaceId),
    uniqueIndex("seo_intakes_one_active")
      .on(t.projectId)
      .where(sql`${t.status} in ('queued','running')`),
    index("seo_intakes_project_created_idx").on(t.projectId, t.createdAt),
    check(
      "seo_intakes_status",
      sql`${t.status} in ('queued','running','paused','ready','failed')`,
    ),
    check(
      "seo_intakes_snapshot_ready",
      sql`(${t.status}='ready') = (${t.snapshot} is not null and ${t.digest} is not null)`,
    ),
    check("seo_intakes_versions", sql`${t.generation}>=0 and ${t.revision}>=0`),
  ],
);

export const seoSitemapSubmissions = pgTable(
  "seo_sitemap_submissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deliveryId: uuid("delivery_id").notNull(),
    projectId: uuid("project_id").$type<ProjectId>().notNull(),
    workspaceId: uuid("workspace_id").$type<WorkspaceId>().notNull(),
    requestId: uuid("request_id").notNull(),
    source: jsonb("source")
      .$type<NonNullable<NonNullable<SeoBaseline["searchConsole"]>["source"]>>()
      .notNull(),
    digest: text("digest").notNull(),
    sitemapUrl: text("sitemap_url").notNull(),
    status: text("status")
      .$type<"intent" | "submitted" | "unknown" | "failed" | "closed_unknown">()
      .default("intent")
      .notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    error: text("error"),
    receipt: jsonb("receipt").$type<{ path: string; lastSubmitted?: string }>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "seo_sitemap_submission_delivery_scope_fk",
      columns: [t.deliveryId, t.projectId, t.workspaceId],
      foreignColumns: [
        seoDeliveries.id,
        seoDeliveries.projectId,
        seoDeliveries.workspaceId,
      ],
    }).onDelete("cascade"),
    unique("seo_sitemap_submission_delivery_unique").on(t.deliveryId),
    unique("seo_sitemap_submission_request_unique").on(
      t.projectId,
      t.requestId,
    ),
    check(
      "seo_sitemap_submission_status",
      sql`${t.status} in ('intent','submitted','unknown','failed','closed_unknown')`,
    ),
    check("seo_sitemap_submission_digest", sql`${t.digest} ~ '^[a-f0-9]{64}$'`),
    check(
      "seo_sitemap_submission_completed",
      sql`(${t.status} in ('submitted','failed','closed_unknown')) = (${t.completedAt} is not null)`,
    ),
  ],
);
