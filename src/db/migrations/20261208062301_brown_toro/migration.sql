CREATE TABLE "seo_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"revision_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"digest" text NOT NULL,
	"decision" text NOT NULL,
	"sequence" integer NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_decisions_scope_unique" UNIQUE("id","revision_id","project_id","workspace_id"),
	CONSTRAINT "seo_decisions_revision_sequence_unique" UNIQUE("revision_id","sequence"),
	CONSTRAINT "seo_decisions_sequence" CHECK ("sequence" > 0),
	CONSTRAINT "seo_decisions_kind" CHECK ("decision" in ('approve','reject','request_changes')),
	CONSTRAINT "seo_decisions_digest" CHECK ("digest" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "seo_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"revision_id" uuid NOT NULL CONSTRAINT "seo_deliveries_revision_unique" UNIQUE,
	"review_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"approval_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"verification_request_id" uuid,
	"operation" text DEFAULT 'delivery' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"input" jsonb NOT NULL,
	"digest" text NOT NULL,
	"remote" jsonb NOT NULL,
	"pull_request_state" jsonb,
	"publication" jsonb,
	"generation" integer DEFAULT 0 NOT NULL,
	"error" text,
	"dispatch_error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_deliveries_request_unique" UNIQUE("project_id","request_id"),
	CONSTRAINT "seo_deliveries_verification_request_unique" UNIQUE("project_id","verification_request_id"),
	CONSTRAINT "seo_deliveries_status" CHECK ("status" in ('queued','running','draft_pr','failed','needs_review','merged','deployment_pending','live_verified')),
	CONSTRAINT "seo_deliveries_operation" CHECK ("operation" in ('delivery','verification')),
	CONSTRAINT "seo_deliveries_digest" CHECK ("digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "seo_deliveries_terminal_finished" CHECK (("status" not in ('queued','running')) = ("finished_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "seo_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"input" jsonb NOT NULL,
	"result" jsonb,
	"confirmed_facts" jsonb DEFAULT '[]' NOT NULL,
	"facts_version" integer DEFAULT 0 NOT NULL,
	"facts_confirmed_at" timestamp with time zone,
	"current_revision_number" integer DEFAULT 0 NOT NULL,
	"generation" integer DEFAULT 0 NOT NULL,
	"error" text,
	"dispatch_error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_reviews_scope_unique" UNIQUE("id","project_id","workspace_id"),
	CONSTRAINT "seo_reviews_request_unique" UNIQUE("project_id","request_id"),
	CONSTRAINT "seo_reviews_status" CHECK ("status" in ('queued','running','ready','failed')),
	CONSTRAINT "seo_reviews_result_ready" CHECK (("status" = 'ready') = ("result" is not null)),
	CONSTRAINT "seo_reviews_terminal_finished" CHECK (("status" in ('ready','failed')) = ("finished_at" is not null)),
	CONSTRAINT "seo_reviews_versions" CHECK ("facts_version" >= 0 and "current_revision_number" >= 0 and "generation" >= 0)
);
--> statement-breakpoint
CREATE TABLE "seo_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"review_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"facts_version" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"input" jsonb NOT NULL,
	"result" jsonb,
	"digest" text,
	"generation" integer DEFAULT 0 NOT NULL,
	"error" text,
	"dispatch_error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_revisions_scope_unique" UNIQUE("id","project_id","workspace_id"),
	CONSTRAINT "seo_revisions_review_number_unique" UNIQUE("review_id","number"),
	CONSTRAINT "seo_revisions_request_unique" UNIQUE("project_id","request_id"),
	CONSTRAINT "seo_revisions_status" CHECK ("status" in ('queued','running','ready','failed')),
	CONSTRAINT "seo_revisions_result_ready" CHECK (("status" = 'ready') = ("result" is not null and "digest" is not null)),
	CONSTRAINT "seo_revisions_digest" CHECK ("digest" is null or "digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "seo_revisions_terminal_finished" CHECK (("status" in ('ready','failed')) = ("finished_at" is not null)),
	CONSTRAINT "seo_revisions_versions" CHECK ("number" > 0 and "facts_version" > 0 and "generation" >= 0)
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_id_owner_unique" UNIQUE("id","owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_active_seo_project_unique" ON "background_jobs" ("project_id") WHERE "kind" in ('seo_review','repository_change','publication_check') and "status" in ('queued','running');--> statement-breakpoint
CREATE INDEX "seo_decisions_revision_created_idx" ON "seo_decisions" ("revision_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_deliveries_project_created_idx" ON "seo_deliveries" ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_deliveries_status_idx" ON "seo_deliveries" ("status");--> statement-breakpoint
CREATE INDEX "seo_reviews_project_created_idx" ON "seo_reviews" ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_reviews_status_idx" ON "seo_reviews" ("status");--> statement-breakpoint
CREATE INDEX "seo_revisions_project_created_idx" ON "seo_revisions" ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_revisions_review_idx" ON "seo_revisions" ("review_id");--> statement-breakpoint
CREATE INDEX "seo_revisions_status_idx" ON "seo_revisions" ("status");--> statement-breakpoint
ALTER TABLE "seo_decisions" ADD CONSTRAINT "seo_decisions_revision_scope_fk" FOREIGN KEY ("revision_id","project_id","workspace_id") REFERENCES "seo_revisions"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_decisions" ADD CONSTRAINT "seo_decisions_owner_scope_fk" FOREIGN KEY ("workspace_id","owner_id") REFERENCES "workspaces"("id","owner_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_deliveries" ADD CONSTRAINT "seo_deliveries_revision_scope_fk" FOREIGN KEY ("revision_id","project_id","workspace_id") REFERENCES "seo_revisions"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_deliveries" ADD CONSTRAINT "seo_deliveries_review_scope_fk" FOREIGN KEY ("review_id","project_id","workspace_id") REFERENCES "seo_reviews"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_deliveries" ADD CONSTRAINT "seo_deliveries_approval_scope_fk" FOREIGN KEY ("approval_id","revision_id","project_id","workspace_id") REFERENCES "seo_decisions"("id","revision_id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_deliveries" ADD CONSTRAINT "seo_deliveries_job_scope_fk" FOREIGN KEY ("job_id","project_id","workspace_id") REFERENCES "background_jobs"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_reviews" ADD CONSTRAINT "seo_reviews_project_scope_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_reviews" ADD CONSTRAINT "seo_reviews_connection_scope_fk" FOREIGN KEY ("connection_id","project_id","workspace_id") REFERENCES "connections"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_reviews" ADD CONSTRAINT "seo_reviews_job_scope_fk" FOREIGN KEY ("job_id","project_id","workspace_id") REFERENCES "background_jobs"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_revisions" ADD CONSTRAINT "seo_revisions_review_scope_fk" FOREIGN KEY ("review_id","project_id","workspace_id") REFERENCES "seo_reviews"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seo_revisions" ADD CONSTRAINT "seo_revisions_job_scope_fk" FOREIGN KEY ("job_id","project_id","workspace_id") REFERENCES "background_jobs"("id","project_id","workspace_id") ON DELETE CASCADE;