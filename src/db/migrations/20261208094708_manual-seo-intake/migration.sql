ALTER TYPE "job_kind" ADD VALUE 'seo_intake' BEFORE 'monitoring';--> statement-breakpoint
CREATE TABLE "seo_intakes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"source" jsonb NOT NULL,
	"checkpoint" jsonb,
	"snapshot" jsonb,
	"digest" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"generation" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"resume_requests" jsonb DEFAULT '[]' NOT NULL,
	"error" text,
	"dispatch_error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_intakes_request_unique" UNIQUE("project_id","request_id"),
	CONSTRAINT "seo_intakes_scope_unique" UNIQUE("id","project_id","workspace_id"),
	CONSTRAINT "seo_intakes_status" CHECK ("status" in ('queued','running','paused','ready','failed')),
	CONSTRAINT "seo_intakes_snapshot_ready" CHECK (("status"='ready') = ("snapshot" is not null and "digest" is not null)),
	CONSTRAINT "seo_intakes_versions" CHECK ("generation">=0 and "revision">=0)
);
--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "account_identity" jsonb;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "pending_account_id" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "pending_identity" jsonb;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "authorization_state_hash" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "authorization_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "authorization_return_path" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "authorization_consumed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "auth_mode" text DEFAULT 'reporting' NOT NULL;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "pending_auth_mode" text;--> statement-breakpoint
CREATE UNIQUE INDEX "connections_authorization_state_unique" ON "connections" ("authorization_state_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "seo_intakes_one_active" ON "seo_intakes" ("project_id") WHERE "status" in ('queued','running');--> statement-breakpoint
CREATE INDEX "seo_intakes_project_created_idx" ON "seo_intakes" ("project_id","created_at");--> statement-breakpoint
ALTER TABLE "seo_intakes" ADD CONSTRAINT "seo_intakes_project_scope_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_intakes" ADD CONSTRAINT "seo_intakes_job_scope_fk" FOREIGN KEY ("job_id","project_id","workspace_id") REFERENCES "background_jobs"("id","project_id","workspace_id") ON DELETE CASCADE;