CREATE TABLE "seo_sitemap_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"delivery_id" uuid NOT NULL CONSTRAINT "seo_sitemap_submission_delivery_unique" UNIQUE,
	"project_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"source" jsonb NOT NULL,
	"digest" text NOT NULL,
	"sitemap_url" text NOT NULL,
	"status" text DEFAULT 'intent' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"error" text,
	"receipt" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_sitemap_submission_request_unique" UNIQUE("project_id","request_id"),
	CONSTRAINT "seo_sitemap_submission_status" CHECK ("status" in ('intent','submitted','unknown','failed')),
	CONSTRAINT "seo_sitemap_submission_digest" CHECK ("digest" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "seo_sitemap_submission_completed" CHECK (("status" in ('submitted','failed')) = ("completed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "seo_deliveries" ADD CONSTRAINT "seo_deliveries_id_project_workspace_unique" UNIQUE("id","project_id","workspace_id");--> statement-breakpoint
ALTER TABLE "seo_sitemap_submissions" ADD CONSTRAINT "seo_sitemap_submission_delivery_scope_fk" FOREIGN KEY ("delivery_id","project_id","workspace_id") REFERENCES "seo_deliveries"("id","project_id","workspace_id") ON DELETE CASCADE;