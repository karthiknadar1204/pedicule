CREATE TABLE "monitoring_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"run_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"engine_key" text NOT NULL,
	"replicate" integer NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"text" text,
	"sources" jsonb DEFAULT '[]' NOT NULL,
	"mentions" jsonb DEFAULT '[]' NOT NULL,
	"actual_model" text,
	"grounding" text,
	"analysis_status" text DEFAULT 'pending' NOT NULL,
	"analysis_error" text,
	"error" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_answers_slot_unique" UNIQUE("run_id","question_id","engine_key","replicate"),
	CONSTRAINT "monitoring_answers_replicate" CHECK ("replicate" between 1 and 10 and "attempt" >= 0),
	CONSTRAINT "monitoring_answers_status" CHECK ("status" in ('pending','running','succeeded','failed') and "analysis_status" in ('pending','complete','failed','not_needed')),
	CONSTRAINT "monitoring_answers_success" CHECK ("status" <> 'succeeded' or ("text" is not null and "actual_model" is not null and "grounding" is not null))
);
--> statement-breakpoint
CREATE TABLE "monitoring_competitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"aliases" jsonb DEFAULT '[]' NOT NULL,
	"domain" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_competitors_name" CHECK (length(trim("name")) between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "monitoring_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"ciphertext" text NOT NULL,
	"hint" text NOT NULL,
	"search_verified" jsonb DEFAULT '[]' NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_credentials_provider_unique" UNIQUE("project_id","provider"),
	CONSTRAINT "monitoring_credentials_provider" CHECK ("provider" in ('openai','anthropic','google','perplexity','concentrate'))
);
--> statement-breakpoint
CREATE TABLE "monitoring_profiles" (
	"project_id" uuid PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"brand_name" text NOT NULL,
	"aliases" jsonb DEFAULT '[]' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"engines" jsonb NOT NULL,
	"replicates" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_profiles_replicates" CHECK ("replicates" between 1 and 10),
	CONSTRAINT "monitoring_profiles_brand" CHECK (length(trim("brand_name")) between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "monitoring_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"text" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"specificity" text DEFAULT 'general' NOT NULL,
	"kind" text DEFAULT 'neutral' NOT NULL,
	"target_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_questions_text" CHECK (length(trim("text")) between 1 and 2000),
	CONSTRAINT "monitoring_questions_variants" CHECK ("source" in ('manual','ai') and "kind" in ('neutral','branded') and "specificity" in ('general','mid','niche'))
);
--> statement-breakpoint
CREATE TABLE "monitoring_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"snapshot" jsonb NOT NULL,
	"generation" integer DEFAULT 0 NOT NULL,
	"dispatch_error" text,
	"error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_runs_scope_unique" UNIQUE("id","project_id","workspace_id"),
	CONSTRAINT "monitoring_runs_request_unique" UNIQUE("project_id","request_id"),
	CONSTRAINT "monitoring_runs_status" CHECK ("status" in ('queued','running','completed','partial','failed'))
);
--> statement-breakpoint
CREATE TABLE "monitoring_topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_topics_scope_unique" UNIQUE("id","project_id","workspace_id"),
	CONSTRAINT "monitoring_topics_name" CHECK (length(trim("name")) between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "monitoring_usage" (
	"owner_id" text NOT NULL,
	"period" text NOT NULL,
	"kind" text NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"limit" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monitoring_usage_owner_period_kind_unique" UNIQUE("owner_id","period","kind"),
	CONSTRAINT "monitoring_usage_quota" CHECK ("used" >= 0 and "used" <= "limit" and "limit" > 0),
	CONSTRAINT "monitoring_usage_kind" CHECK ("kind" in ('trial','analysis'))
);
--> statement-breakpoint
ALTER TABLE "background_jobs" ADD CONSTRAINT "jobs_id_project_workspace_unique" UNIQUE("id","project_id","workspace_id");--> statement-breakpoint
CREATE INDEX "monitoring_answers_run_idx" ON "monitoring_answers" ("run_id");--> statement-breakpoint
CREATE INDEX "monitoring_questions_project_idx" ON "monitoring_questions" ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "monitoring_runs_active_unique" ON "monitoring_runs" ("project_id") WHERE "status" in ('queued','running');--> statement-breakpoint
CREATE INDEX "monitoring_runs_status_idx" ON "monitoring_runs" ("status");--> statement-breakpoint
ALTER TABLE "monitoring_answers" ADD CONSTRAINT "monitoring_answers_run_scope_fk" FOREIGN KEY ("run_id","project_id","workspace_id") REFERENCES "monitoring_runs"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monitoring_competitors" ADD CONSTRAINT "monitoring_competitors_scope_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monitoring_credentials" ADD CONSTRAINT "monitoring_credentials_scope_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monitoring_profiles" ADD CONSTRAINT "monitoring_profiles_scope_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monitoring_questions" ADD CONSTRAINT "monitoring_questions_topic_scope_fk" FOREIGN KEY ("topic_id","project_id","workspace_id") REFERENCES "monitoring_topics"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monitoring_runs" ADD CONSTRAINT "monitoring_runs_job_scope_fk" FOREIGN KEY ("job_id","project_id","workspace_id") REFERENCES "background_jobs"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monitoring_topics" ADD CONSTRAINT "monitoring_topics_scope_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monitoring_usage" ADD CONSTRAINT "monitoring_usage_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE;