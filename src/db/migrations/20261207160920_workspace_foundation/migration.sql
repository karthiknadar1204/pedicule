CREATE TYPE "connection_provider" AS ENUM('google_search_console', 'google_analytics', 'github');--> statement-breakpoint
CREATE TYPE "connection_status" AS ENUM('pending', 'needs_selection', 'ready', 'needs_attention', 'disconnected');--> statement-breakpoint
CREATE TYPE "job_kind" AS ENUM('monitoring', 'google_sync', 'seo_review', 'repository_change', 'publication_check');--> statement-breakpoint
CREATE TYPE "job_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "onboarding_step" AS ENUM('website', 'connections', 'questions', 'review', 'complete');--> statement-breakpoint
CREATE TYPE "project_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TABLE "background_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "job_kind" NOT NULL,
	"status" "job_status" DEFAULT 'queued'::"job_status" NOT NULL,
	"idempotency_key" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"last_error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_request_unique" UNIQUE("project_id","kind","idempotency_key"),
	CONSTRAINT "jobs_key_nonempty" CHECK (length(trim("idempotency_key")) > 0),
	CONSTRAINT "jobs_attempts_valid" CHECK ("max_attempts" > 0 and "attempts" >= 0 and "attempts" <= "max_attempts"),
	CONSTRAINT "jobs_running_started" CHECK ("status" <> 'running' or "started_at" is not null),
	CONSTRAINT "jobs_terminal_finished" CHECK (("status" in ('succeeded', 'failed', 'cancelled')) = ("finished_at" is not null)),
	CONSTRAINT "jobs_failed_error" CHECK ("status" <> 'failed' or nullif(trim("last_error"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"provider" "connection_provider" NOT NULL,
	"status" "connection_status" DEFAULT 'pending'::"connection_status" NOT NULL,
	"external_account_id" text,
	"resource_id" text,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connections_project_provider_unique" UNIQUE("project_id","provider"),
	CONSTRAINT "connections_account_required" CHECK ("status" not in ('needs_selection', 'ready') or nullif(trim("external_account_id"), '') is not null),
	CONSTRAINT "connections_ready_verified" CHECK ("status" <> 'ready' or ("verified_at" is not null and nullif(trim("resource_id"), '') is not null))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"website_url" text NOT NULL,
	"country_code" text DEFAULT 'US' NOT NULL,
	"language_code" text DEFAULT 'en' NOT NULL,
	"status" "project_status" DEFAULT 'draft'::"project_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_id_workspace_unique" UNIQUE("id","workspace_id"),
	CONSTRAINT "projects_name_nonempty" CHECK (length(trim("name")) > 0),
	CONSTRAINT "projects_website_http" CHECK ("website_url" ~ '^https?://[^/[:space:]]+'),
	CONSTRAINT "projects_country_format" CHECK ("country_code" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_id_format" CHECK ("id" ~ '^[A-Za-z0-9_-]{1,128}$')
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" text NOT NULL CONSTRAINT "workspaces_owner_unique" UNIQUE,
	"name" text NOT NULL,
	"onboarding_step" "onboarding_step" DEFAULT 'website'::"onboarding_step" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_name_nonempty" CHECK (length(trim("name")) > 0)
);
--> statement-breakpoint
CREATE INDEX "jobs_workspace_created_idx" ON "background_jobs" ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "jobs_status_idx" ON "background_jobs" ("status");--> statement-breakpoint
CREATE INDEX "connections_workspace_idx" ON "connections" ("workspace_id");--> statement-breakpoint
CREATE INDEX "projects_workspace_idx" ON "projects" ("workspace_id");--> statement-breakpoint
ALTER TABLE "background_jobs" ADD CONSTRAINT "jobs_project_workspace_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_project_workspace_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE;