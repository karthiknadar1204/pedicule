CREATE TABLE "search_console_syncs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"input" jsonb NOT NULL,
	"report" jsonb,
	"generation" integer DEFAULT 0 NOT NULL,
	"error" text,
	"dispatch_error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "search_console_syncs_request_unique" UNIQUE("project_id","request_id"),
	CONSTRAINT "search_console_syncs_status" CHECK ("status" in ('queued','running','completed','failed')),
	CONSTRAINT "search_console_syncs_report_complete" CHECK (("status" = 'completed') = ("report" is not null)),
	CONSTRAINT "search_console_syncs_terminal_finished" CHECK (("status" in ('completed','failed')) = ("finished_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_scope_unique" UNIQUE("id","project_id","workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "search_console_syncs_active_unique" ON "search_console_syncs" ("project_id") WHERE "status" in ('queued','running');--> statement-breakpoint
CREATE INDEX "search_console_syncs_project_created_idx" ON "search_console_syncs" ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "search_console_syncs_status_idx" ON "search_console_syncs" ("status");--> statement-breakpoint
ALTER TABLE "search_console_syncs" ADD CONSTRAINT "search_console_syncs_project_scope_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "projects"("id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "search_console_syncs" ADD CONSTRAINT "search_console_syncs_connection_scope_fk" FOREIGN KEY ("connection_id","project_id","workspace_id") REFERENCES "connections"("id","project_id","workspace_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "search_console_syncs" ADD CONSTRAINT "search_console_syncs_job_scope_fk" FOREIGN KEY ("job_id","project_id","workspace_id") REFERENCES "background_jobs"("id","project_id","workspace_id") ON DELETE CASCADE;