CREATE TABLE "seo_agent_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"job_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"sequence" integer NOT NULL,
	"event" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_agent_events_sequence_unique" UNIQUE("job_id","generation","sequence"),
	CONSTRAINT "seo_agent_events_order" CHECK ("generation" > 0 and "sequence" > 0),
	CONSTRAINT "seo_agent_events_size" CHECK (octet_length("event"::text) <= 160000),
	CONSTRAINT "seo_agent_events_kind" CHECK ("event"->>'kind' in ('agent_started','model_started','model_completed','model_failed','tool_started','tool_completed','tool_failed','decision','agent_finished','agent_stopped'))
);
--> statement-breakpoint
CREATE INDEX "seo_agent_events_job_idx" ON "seo_agent_events" ("job_id","generation","sequence");--> statement-breakpoint
ALTER TABLE "seo_agent_events" ADD CONSTRAINT "seo_agent_events_job_scope_fk" FOREIGN KEY ("job_id","project_id","workspace_id") REFERENCES "background_jobs"("id","project_id","workspace_id") ON DELETE CASCADE;